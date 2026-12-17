/// <reference types="vite/client" />

import { prepareForSpeech } from '../lib/gyara/speech.js';
import { useRef, useState } from 'react';
import { gemini } from '../services/localService.ts';
import { chunkTextForTts } from '../utils/textChunking.ts';

// Comfortably under the backend's /api/tts max_length=2000 (see
// backend/routers/audio.py's tts_endpoint) -- leaves margin rather than
// chunking right up against the server's own limit.
const MAX_CHUNK_CHARS = 1800;
const RELAY_CHUNK_CHARS = 300;
const BUSY_RETRY_DELAYS_MS = [1000, 2000, 4000, 4000];

function waitToRetry(delay: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, delay);
    signal.addEventListener('abort', finish, { once: true });
  });
}

// One worker per page. Keep the model warm across chunks and speaker changes.
let engine: Worker | undefined;
let sequence = 0;
let retryAt = 0;

function localAudio(text: string, speaker: number, signal: AbortSignal): Promise<Blob | null> {
  if (signal.aborted || Date.now() < retryAt || /\p{N}/u.test(text)) return Promise.resolve(null);
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = engine ??= new Worker('/murya-voice-v1.js', { type: 'module' });
    } catch {
      resolve(null);
      return;
    }
    const id = ++sequence;
    const done = (value: Blob | null) => {
      clearTimeout(timer);
      worker.removeEventListener('message', receive);
      worker.removeEventListener('error', failed);
      signal.removeEventListener('abort', cancel);
      resolve(value);
    };
    const cancel = () => done(null);
    const failed = () => {
      worker.terminate();
      if (worker === engine) engine = undefined;
      retryAt = Date.now() + 60000;
      done(null);
    };
    const receive = (event: MessageEvent) => {
      if (event.data.id !== id) return;
      if (event.data.blob?.size) done(event.data.blob);
      else failed();
    };
    const timer = setTimeout(failed, 90000);
    signal.addEventListener('abort', cancel, { once: true });
    worker.addEventListener('message', receive);
    worker.addEventListener('error', failed);
    try { worker.postMessage({ id, text, speaker }); } catch { failed(); }
  });
}

async function loadVoiceChunk(text: string, speakerId: number, signal: AbortSignal, local: boolean, relay: boolean): Promise<Blob | null> {
  if (local) {
    const audio = await localAudio(text, speakerId, signal);
    if (audio || signal.aborted || !relay) return audio;
  }
  try {
    for (let attempt = 0; !signal.aborted; attempt++) {
      const response = await fetch('/api/voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, speaker_id: speakerId }),
        signal,
      });
      if (response.ok) return await response.blob();
      const delay = BUSY_RETRY_DELAYS_MS[attempt];
      if (response.status !== 503 || delay === undefined) return null;
      const retryAfter = Number(response.headers.get('Retry-After') ?? 0) * 1000;
      if (retryAfter > 4000) return null;
      await waitToRetry(Math.max(delay, retryAfter || 0), signal);
    }
  } catch {
    // Fetch may reject after a user stops playback. The caller checks its signal.
  }
  return null;
}

/** Plays a message's text as speech via the TTS endpoint, tracking which
 * message (if any) is currently playing so the UI can show the right
 * play/pause state per bubble.
 *
 * A reply longer than the server's per-request text cap (routine for a
 * detailed explanation) is split into several requests and played
 * back-to-back through the same <audio> element, rather than sent as one
 * request the server now rejects outright -- see chunkTextForTts's own
 * comment for why that cap exists. */
export function useTtsPlayback(speakerId: number | null, showToast: (message: string) => void) {
  const [playingSpeechId, setPlayingSpeechId] = useState<string | null>(null);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const playbackRequestRef = useRef<AbortController | null>(null);
  const nextChunkRef = useRef<Promise<Blob | null> | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const useVoiceRelay = import.meta.env.VITE_MURYA_VOICE_RELAY === "1"
    && (speakerId === null || speakerId === 0 || speakerId === 6);
  const local = typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined'
    && typeof window !== 'undefined' && window.isSecureContext
    && import.meta.env.VITE_MURYA_LOCAL_VOICE !== '0' && (import.meta.env.PROD || import.meta.env.VITE_MURYA_LOCAL_VOICE === '1');
  // The chunk queue for whichever message is currently playing. Cleared on
  // every stop/pause/switch so a stale onended from a just-superseded
  // <audio> element can never advance a queue that no longer belongs to
  // the active playback.
  const ttsQueueRef = useRef<string[]>([]);
  // Mirrors playingSpeechId but updates SYNCHRONOUSLY (a ref, not React
  // state, which batches). Two click events landing before a re-render
  // both see the SAME pre-update playingSpeechId if the gate below reads
  // that state value directly -- both then take the "start fresh" branch,
  // each independently resetting the queue and restarting chunk 0, so the
  // user hears the opening of a long reply loop back to its own start and
  // never reaches the rest of it. Found live: a single real click on
  // murya.ng produced two separate chunk-0 Audio instances back-to-back.
  // handlePlaySpeech reads this ref instead, so the second call in the
  // same tick correctly sees "already active" and stops instead of
  // restarting.
  const requestedAt = useRef(0);
  const activeMessageIdRef = useRef<string | null>(null);

  const stopCurrent = () => {
    playbackRequestRef.current?.abort();
    playbackRequestRef.current = null;
    nextChunkRef.current = null;
    if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    blobUrlRef.current = null;
    if (ttsAudioRef.current) {
      ttsAudioRef.current.onended = null;
      ttsAudioRef.current.onerror = null;
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    ttsQueueRef.current = [];
  };

  const finish = () => {
    activeMessageIdRef.current = null;
    setPlayingSpeechId(null);
  };

  const playChunkAt = async (index: number) => {
    const chunks = ttsQueueRef.current;
    if (index >= chunks.length) {
      stopCurrent();
      finish();
      return;
    }

    const request = playbackRequestRef.current;
    let url: string;
    if (request) {
      const pending = nextChunkRef.current ?? loadVoiceChunk(chunks[index], speakerId ?? 6, request.signal, local, useVoiceRelay && activeMessageIdRef.current !== "draft:local");
      nextChunkRef.current = null;
      const blob = await pending;
      if (request.signal.aborted) return;
      if (!blob?.size) {
        stopCurrent();
        finish();
        showToast("Gafara dai, an samu kuskure wajen sauti.");
        return;
      }
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      url = URL.createObjectURL(blob);
      blobUrlRef.current = url;
    } else {
      url = gemini.getTtsUrl(chunks[index], speakerId);
    }
    const audio = new Audio(url);
    ttsAudioRef.current = audio;
    if (index === 0) {
      audio.addEventListener?.('playing', () => {
        if (ttsAudioRef.current !== audio) return;
        // In-page only. No text, voice ID, audio or network telemetry.
        window.dispatchEvent(new CustomEvent('murya:first-playing', {
          detail: { elapsedMs: Math.round(performance.now() - requestedAt.current) },
        }));
      }, { once: true });
    }

    const failPlayback = (error: unknown) => {
      if (ttsAudioRef.current !== audio) return;
      console.error("TTS playback failed", error);
      stopCurrent();
      finish();
      showToast("Gafara dai, an samu kuskure wajen sauti.");
    };
    audio.onended = () => {
      if (ttsAudioRef.current !== audio) return;
      audio.onended = null;
      audio.onerror = null;
      ttsAudioRef.current = null;
      void playChunkAt(index + 1);
    };
    audio.onerror = failPlayback;
    audio.play().then(() => {
      // Synthesize one chunk ahead while the current audio plays.
      if (request && !request.signal.aborted && ttsAudioRef.current === audio && index + 1 < chunks.length) {
        nextChunkRef.current = loadVoiceChunk(chunks[index + 1], speakerId ?? 6, request.signal, local, useVoiceRelay && activeMessageIdRef.current !== "draft:local");
      }
    }).catch(failPlayback);
  };

  const handlePlaySpeech = (text: string, messageId: string, normalized?: string) => {
    // Prefer the orthography-normalized text (ɓɗƙƴ instead of b'/d'/k'/y'
    // apostrophe fallbacks) so playback doesn't mispronounce hooked
    // consonants as their plain counterparts. The backend also normalizes
    // internally now, but doing it here too means this still helps even if
    // some future caller bypasses that.
    text = normalized || text;
    if (local) text = prepareForSpeech(text.replace(/^([−-])(?=\d)/u, 'debe '), { stripGlosses: false });
    if (activeMessageIdRef.current === messageId) {
      stopCurrent();
      finish();
      return;
    }

    stopCurrent();
    requestedAt.current = performance.now();
    activeMessageIdRef.current = messageId;
    if (!text.trim() || (messageId === 'draft:local' && (!local || /\p{N}/u.test(text)))) {
      finish();
      showToast(local ? "A rubuta lambobi da kalmomi." : "Ba a iya kunna murya a wannan na’urar.");
      return;
    }
    if (local || useVoiceRelay) playbackRequestRef.current = new AbortController();
    ttsQueueRef.current = chunkTextForTts(text, local ? 160 : useVoiceRelay ? RELAY_CHUNK_CHARS : MAX_CHUNK_CHARS);
    setPlayingSpeechId(messageId);
    void playChunkAt(0);
  };

  return { playingSpeechId, handlePlaySpeech, localVoiceAvailable: local };
}
