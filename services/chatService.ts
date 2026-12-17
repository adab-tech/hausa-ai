/**
 * chatService.ts — the core AI interaction surface: text chat (streaming),
 * image/video generation, live voice (bidirectional WebSocket), and
 * document translate/summarize.
 */

import { Message, Attachment, Role, SovereignVibe, AddresseeGender } from "../types.ts";
import { learning } from "./learningService.ts";
import { BACKEND_URL, withContributor, getContributorId } from "./apiConfig.ts";

// ─── Types returned by unifiedExchange ────────────────────────────────────
interface ExchangeChunk {
  text: string;
  attachments: Attachment[];
  groundingSources: any[];
  isDone: boolean;
  tier: string;
  verified: boolean;
  normalized?: string;
  toneMapped?: string;
}

// ── Text generation ──────────────────────────────────────────────────────
export async function* unifiedExchange(
  text: string,
  history: Message[],
  userAttachments?: Attachment[],
  vibe: SovereignVibe = "Classic",
  addresseeGender: AddresseeGender = "unspecified",
  mode: "assistant" | "tutor" = "assistant"
): AsyncGenerator<ExchangeChunk> {
  const finalAttachments: Attachment[] = [];
  let accumulatedText = "";

  if (!userAttachments?.length && mode === 'assistant') {
    const q = text.trim().toLowerCase().replace(/[.?!]+$/, '').trim();
    const greetings = new Map([
      ['sannu', 'Sannu da zuwa! Ta yaya zan taimaka?'],
      ['ina kwana', 'Lafiya lau, mun gode. Yaya gida?'],
      ['ina wuni', 'Lafiya lau. Yaya aiki?'],
      ['assalamu alaikum', 'Wa alaikumus salam. Barka da zuwa Murya!'],
      ['sannu da aiki', 'Yauwa, sannu da zuwa!'],
      ['na gode', 'Babu komai!'],
    ]);
    let answer = greetings.get(q);
    const sum = q.match(/^(-?\d{1,7})\s*([+×*-])\s*(-?\d{1,7})$/);
    if (sum) {
      const a = Number(sum[1]), b = Number(sum[3]);
      answer = String(sum[2] === '+' ? a+b : sum[2] === '-' ? a-b : a*b);
    }
    if (answer) {
      yield { text: answer, attachments: [], groundingSources: [], isDone: true, tier: 'Local', verified: false };
      return;
    }
  }

  const env = (import.meta as ImportMeta & { env?: { VITE_MURYA_CHAT_RELAY?: string } }).env;
  const relayEnabled = env?.VITE_MURYA_CHAT_RELAY === "1";
  const body = {
    text,
    history: history.slice(-6).map((m) => ({
      role: m.role === Role.user ? "user" : "assistant",
      text: m.text,
    })),
    vibe,
    addresseeGender,
    mode,
    memoryPrompt: relayEnabled && !userAttachments?.length ? undefined : learning.getMemoryPrompt(),
    attachments: (userAttachments ?? [])
      .filter((a) => a.data)
      .map((a) => ({ mimeType: a.mimeType, data: a.data! })),
  };

  const chatUrl = relayEnabled && body.attachments.length === 0
    ? "/api/murya-chat-full"
    : `${BACKEND_URL}/api/chat`;

  let status = 0;
  try {
    const response = await fetch(chatUrl, {
      method: "POST",
      headers: withContributor({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    });

    status = response.status;
    if (!response.ok) {
      throw new Error(`Sovereign server returned status ${response.status}`);
    }

    if (!response.body) throw new Error("No response body");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const payload = JSON.parse(line.slice(6));
        accumulatedText = payload.text ?? accumulatedText;

        if (payload.isDone) {
          // Handle MANIFEST signal — request image/video from backend
          if (payload.manifest) {
            const { type, prompt } = payload.manifest;
            if (type === "VIDEO") {
              const uri = await generateVideo(prompt);
              if (uri)
                finalAttachments.push({
                  name: "Sovereign Motion",
                  mimeType: "video/mp4",
                  uri,
                  type: "video",
                });
            } else {
              const img = await generateImage(prompt, vibe);
              if (img)
                finalAttachments.push({
                  name: "Sovereign Vision",
                  mimeType: "image/png",
                  data: img,
                  type: "image",
                });
            }
          }
          yield {
            text: accumulatedText,
            attachments: finalAttachments,
            groundingSources: [],
            isDone: true,
            tier: chatUrl === "/api/murya-chat-full" ? "Free" : "Pro",
            verified: payload.verified ?? false,
            normalized: payload.normalized,
            toneMapped: payload.tone_mapped,
          };
        } else {
          yield {
            text: accumulatedText,
            attachments: finalAttachments,
            groundingSources: [],
            isDone: false,
            tier: chatUrl === "/api/murya-chat-full" ? "Free" : "Pro",
            verified: false,
          };
        }
      }
    }
  } catch (err) {
    console.error("Sovereign Protocol Failure:", err);
    const errorText = status === 429
      ? "An kai iyakar saƙonnin da za a iya aikawa a yanzu. A sake gwadawa daga baya."
      : status === 400 || status === 413
      ? "A taƙaita saƙon zuwa haruffa dubu huɗu ko ƙasa da haka."
      : "Ba a samu amsar tambayar ba. A sake gwadawa daga baya. Har yanzu ana iya amfani da Saurara.";
    yield {
      text: errorText,
      attachments: [],
      groundingSources: [],
      isDone: true,
      tier: chatUrl === "/api/murya-chat-full" ? "Free" : "Pro",
      verified: false,
    };
  }
}

// ── Image generation ─────────────────────────────────────────────────────
export async function generateImage(
  prompt: string,
  vibe: SovereignVibe
): Promise<string | null> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/generate-image`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt, vibe }),
    });
    const json = await res.json();
    return json.data ?? null;
  } catch {
    return null;
  }
}

// ── Video generation ─────────────────────────────────────────────────────
export async function generateVideo(prompt: string): Promise<string | null> {
  try {
    const res = await fetch(`${BACKEND_URL}/api/generate-video`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
    });
    const json = await res.json();
    return json.uri ?? null;
  } catch {
    return null;
  }
}

// ── Live audio (bidirectional WebSocket) ─────────────────────────────────
/**
 * Mirrors the original gemini.connectLive() API.
 * Returns an object with a .close() method.
 *
 * The backend WebSocket sends:
 *   { type: "audio", data: "<base64 pcm24k>" }  — spoken reply
 *   { type: "text",  data: "<transcript>" }       — debug transcript
 *   { type: "error", data: "<message>" }
 *
 * The frontend sends raw PCM-16 binary frames (16 kHz, mono) — same as before.
 */
export async function connectLive(
  speakerId: number | null,
  callbacks: {
    onopen?: () => void;
    onmessage?: (msg: any) => void;
    onclose?: () => void;
    onerror?: (err: Event) => void;
  },
  addresseeGender: AddresseeGender = "unspecified"
): Promise<{
  sendRealtimeInput: (p: { media: { data: string; mimeType: string } }) => void;
  setAssistantSpeaking: (speaking: boolean) => void;
  close: () => void;
}> {
  const params = new URLSearchParams();
  if (speakerId !== null) params.set("speaker_id", String(speakerId));
  params.set("addressee_gender", addresseeGender);
  // Browser WebSocket can't set custom headers, so the contributor id rides
  // as a query param (backend reads it from either place, see contributor.py).
  params.set("contributor_id", getContributorId());

  // Private deployments must protect this same-origin endpoint with user authentication.
  // Only a single-use ticket may leave the server.
  if (import.meta.env.VITE_MURYA_PRIVATE_LIVE === '1') {
    const ticketRes = await fetch('/api/live/ticket', { method: 'POST', redirect: 'error' });
    if (!ticketRes.ok) throw new Error("Live ticket unavailable");
    const { ticket } = await ticketRes.json();
    if (typeof ticket !== 'string' || !ticket) throw new Error("Invalid live ticket");
    params.set("ticket", ticket);
  }

  const wsUrl = BACKEND_URL.replace(/^http/, "ws") + `/api/live?${params.toString()}`;
  const ws = new WebSocket(wsUrl);
  ws.binaryType = "arraybuffer";

  ws.onopen = () => callbacks.onopen?.();
  ws.onclose = () => callbacks.onclose?.();
  ws.onerror = (e) => callbacks.onerror?.(e);

  ws.onmessage = (event) => {
    if (typeof event.data === "string") {
      const msg = JSON.parse(event.data);
      if (msg.type === "audio") {
        // Repackage as the shape the original onmessage handler expects
        callbacks.onmessage?.({
          serverContent: {
            modelTurn: {
              parts: [{ inlineData: { data: msg.data } }],
            },
          },
        });
      } else if (msg.type === "user_transcript") {
        callbacks.onmessage?.({
          text: msg.data,
          isUser: true,
        });
      } else if (msg.type === "text") {
        callbacks.onmessage?.({
          text: msg.data,
          isUser: false,
          normalized: msg.normalized,
          toneMapped: msg.tone_mapped,
        });
      }
    }
  };

  const session = {
    sendRealtimeInput: (payload: { media: { data: string; mimeType: string } }) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      // Decode base64 PCM and send as binary
      const binary = atob(payload.media.data);
      const buf = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) buf[i] = binary.charCodeAt(i);
      ws.send(buf.buffer);
    },
    // Server-side backstop against the "assistant hears itself" self-echo
    // loop: tells the backend, via a small JSON control frame, when this
    // reply's TTS is scheduled to be audible so it can drop any leaked
    // mic audio itself -- independent of whatever the client's own
    // half-duplex mute window did or didn't catch (see the matching
    // comment in backend/routers/audio.py's live_endpoint).
    setAssistantSpeaking: (speaking: boolean) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ type: "assistant_speaking", value: speaking }));
    },
    close: () => ws.close(),
  };

  return session;
}

export function getTtsUrl(text: string, speakerId: number | null): string {
  const spkQuery = speakerId !== null ? `&speaker_id=${speakerId}` : "";
  // <audio src> can't set headers, so the contributor id rides as a query
  // param — the backend reads it from either place (see contributor.py).
  const cidQuery = `&contributor_id=${encodeURIComponent(getContributorId())}`;
  return `${BACKEND_URL}/api/tts?text=${encodeURIComponent(text)}${spkQuery}${cidQuery}`;
}

// ── Document translate / summarize (one-shot; streams the result) ─────────
export async function* streamDocument(
  text: string,
  action: "translate" | "summarize",
  target: "ha" | "en"
): AsyncGenerator<{ text: string; isDone: boolean; error?: string }> {
  try {
    const env = (import.meta as ImportMeta & {env?: {VITE_MURYA_CHAT_RELAY?: string}}).env;
    const relay = action === 'translate' && env?.VITE_MURYA_CHAT_RELAY === '1';
    const res = await fetch(relay ? '/api/murya-chat-full' : `${BACKEND_URL}/api/document`, {
      method: "POST",
      headers: withContributor({ "Content-Type": "application/json" }),
      body: JSON.stringify(relay ? { text: 'Translate into '+(target === 'ha' ? 'Hausa' : 'English')+': '+text } : { text, action, target }),
    });
    if (!res.ok || !res.body) {
      yield { text: "", isDone: true, error: "An samu kuskure. A sake gwadawa." };
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        yield JSON.parse(line.slice(6));
      }
    }
  } catch (err) {
    console.error("Document task failed:", err);
    yield { text: "", isDone: true, error: "An samu kuskure wajen haɗawa da uwar garke." };
  }
}
