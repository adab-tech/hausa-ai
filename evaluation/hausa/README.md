# Murya Hausa release evaluation

The 200 original cases are draft review material. Reference translations illustrate one possible rendering. Native reviewers should accept equivalent Hausa and record dialect and register. Keep these items out of training and prompt examples. The school sentence is a known incident, so report that result separately.

Run each case in a fresh session. Send only text, mode, vibe and addresseeGender. Keep references hidden. Record case ID, revision, promptVersion, returned model, status and reply privately. Compare the same items across releases. Separate local answers and unknown models. Report failed requests separately. Do not retry throttled calls or switch to a paid route.

Shuffle blinded pairs for two native reviewers. Score meaning, grammatical agreement, spelling and contextual naturalness independently from 0 (incorrect) to 2 (acceptable), with 1 for minor errors. Adjudicate disagreements. Report paired differences per category and model with the number of completed pairs. Hold releases with new meaning reversals, gender errors or number corruption. Passing software tests alone cannot establish fluency.

To score collected JSONL events offline, add id to each final event and run `node evaluation/hausa/review.mjs events.jsonl`. Review the generated stdout locally. It contains responses. Do not commit transcripts.

## Corrections

MURYA_APPROVED_QA is an optional server-only JSON array. Export only public, context-independent approved entries with status, originalText and correction. Exclude personal data and conversation history. Exact matches only. Never place this snapshot in VITE variables or in Git. Changes require a redeployment. An absent snapshot leaves cardinal spelling available.

## Candidate checks

Run `node evaluation/hausa/check-language.mjs` at repository root with Node 22 or newer. It uses mocked responses, no API token and no real requests. It checks the filters against 40 existing references, which are now development material. Do not use the pass count as a model score. Reserve fresh cases for blind review. Treat a local-abstention event as withheld, even when isDone is true.

For level matching, run `python evaluation/hausa/saurara_bench.py --out fresh-results path/to/clip.wav` with mono PCM16, NumPy, SciPy and FFmpeg installed. Provide more files as separate arguments with unique stems. The output directory must be new. A failed check exits nonzero. Listen to trimmed boundaries before using any copy.

The purchase regression covers 160 combinations of five subjects, two polarities, definite and indefinite books, counts two through five and optional yesterday. Round trips measure rule consistency only. A separate out-of-pattern prompt exercises mocked provider retry. Include independent tests for ba as a verb, subject agreement, plural counts, and empty output. Heuristics cannot disambiguate all uses of ba.

### Matched local comparisons

Run from the repo root under Node 22+. Run `node evaluation/hausa/replay-local.mjs rules` first. This measures local coverage only. With network egress disabled and a local model already installed, use `node evaluation/hausa/replay-local.mjs ollama MODEL_ID` or `node evaluation/hausa/replay-local.mjs llama MODEL_ID` with the exact ID advertised by your local server. Use an offline server without a proxy, cloud fallback or tools. No downloads or API keys are required by the runner.

The two endpoints use loopback ports 11434 and 8080 respectively. The runner sends the 40 development sources without references or history, bypasses local grammar in model mode and stops at the first unavailable, incomplete or mismatched response. Save JSONL stdout privately. Check stderr counts and archive model digest, quantization, runtime and Git revision with the results. Model IDs alone cannot pin the weights. Human review needs a separate held-out set. Measure time per full response separately from audio startup.

### RC3 local API

From the repository root run `node evaluation/hausa/check-lexicon.mjs`. CI checks the one-based source references and the meaning contrasts. Call the module from a local ES module with no network or provider credentials.

```js
import { translateLocalV1 } from './lib/muryaLocal.js';
const result = translateLocalV1({source:'gari',target:'en'});
```

Supported targets are en and ha. Supply plain source text, 1–3900 characters. Status translation is a complete grammar match, glosses are candidate senses, and uncovered has null text and needs separate handling. Evidence contains source identifiers and lines, never a provider token. See [source keys and attribution](../../data/processed/murya_glosses/ATTRIBUTION.md). This interface is in-process only. Do not expose it as a public HTTP route without developer authentication, per-key limits and an approved data policy.
