# Murya inference history and evidence

17 December 2026 · PR 102 · Unreleased · Production reference [23bba01](https://github.com/adab-tech/hausa-ai/commit/23bba01)

## What changed

| Evidence | What it establishes |
|---|---|
| [49a2089](https://github.com/adab-tech/hausa-ai/commit/49a2089), [2526c16](https://github.com/adab-tech/hausa-ai/commit/2526c16), [87be834](https://github.com/adab-tech/hausa-ai/commit/87be834) | Gemini gave way to self-hosted inference. Cerebras started behind Ollama, then moved first. |
| [Fly configuration](https://github.com/adab-tech/hausa-ai/blob/abd13325397e0441c141a47881bded6857997b1d/fly.toml), [chat implementation](https://github.com/adab-tech/hausa-ai/blob/abd13325397e0441c141a47881bded6857997b1d/backend/routers/chat.py) | Fly hosted the application. The chat route tried Cerebras Gemma 4 31B, Ollama Aya Expanse 8B with a 4096-token context setting, Gemini and a static fallback. These are defaults. No request log identifies the founder’s preferred output. |
| [abd1332](https://github.com/adab-tech/hausa-ai/commit/abd1332), [aadd57f](https://github.com/adab-tech/hausa-ai/commit/aadd57f) | A volume mount obscured dictionary files until corrected. The older chat stack could use tools, recent turns, memory and approved corrections. Time-sensitive questions used Tavily with You.com Answer as backup. |
| [August changelog](CHANGELOG.md#2026-08-22), [9313f32](https://github.com/adab-tech/hausa-ai/commit/9313f32), [7b21b4d](https://github.com/adab-tech/hausa-ai/commit/7b21b4d), [9eacc5a](https://github.com/adab-tech/hausa-ai/commit/9eacc5a) | Hosting moved from Fly to Azure. Cerebras returned 402 on document requests. The team reported Ollama failures under memory pressure. Groq was added and its model corrected to openai/gpt-oss-120b. Azure hosting is separate from Azure Translator. |
| [PR 94](https://github.com/adab-tech/hausa-ai/pull/94), [97](https://github.com/adab-tech/hausa-ai/pull/97), [98](https://github.com/adab-tech/hausa-ai/pull/98), [101](https://github.com/adab-tech/hausa-ai/pull/101) | Free OpenRouter relay, capacity fallback, address rules and local translation. The text relay omits the older dictionary tools and web retrieval. Explicit translation excludes private history. The prior quality regression remains unattributed. |

## Current decision

Azure student credits are exhausted and Gemini is retired by founder decision. No subscriptions or automatic paid overflow. The [GitHub Models API](https://docs.github.com/en/enterprise-cloud@latest/github-models) retired July 30, 2026. Compare [llama.cpp](https://github.com/ggml-org/llama.cpp) and [Ollama](https://github.com/ollama/ollama) locally first. [WebLLM](https://github.com/mlc-ai/web-llm) is a browser candidate subject to device testing. For hosted evaluation, verify [Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) plan and current allowance or [Groq](https://console.groq.com/docs/rate-limits) free access before any request. No paid path is necessary for local rules.

RC2 isolates [translation policy](../lib/translationPolicy.js). Only explicit translations use named free Gemma attempts, still through OpenRouter when configured. No wildcard for those requests. Ordinary chat is unchanged. Named models can still change upstream. No provider credentials were added to staging. The historical Tavily and You.com paths remain separate from translation. No private memories, raw correction logs or web calls were restored.

The [local comparison](../evaluation/hausa/README.md) returned 1/20 local matches per direction. Both are the known school example. The other 38 need another route. The HTTP adapters passed 40 fixture calls each. No model was listening locally. No neural quality score follows from these tests.

## WAXAL data and voice

The [Hausa subset](https://huggingface.co/datasets/adab-tech/WaxalNLP/tree/main/data/TTS/hau) pairs text with speech in the same language. [Preprocessing](../utils/prepare_training_data.py) records raw, normalized and heuristic prosodic text. [Piper training](../finetune_piper_hausa_modal.py) reads the normalized second column, not the third prosodic one. The [segmenter](../segment_waxal_modal.py) uses Whisper timestamps to align existing transcripts. The recorded 970 original clips plus 1,723 recovered segments produced 2,693 training utterances, 6.03 hours. Separate [instruction data](../data/processed/hausa_instruction/manifest.json) contains 44,936 examples derived from Robinson and Wiktionary. A completed native translation model fine-tune was not located.

Inspected all 1,971 hau_tts metadata records via the HF dataset viewer. Train 1,572, validation 202, test 197. All IDs distinct. Each row had text and an audio reference. No audio decoding in this pass. Compared NFC lowercase strings with whitespace collapsed, retaining punctuation and hooks. The viewer shortened 514 text cells. Re-read the long matching pair in full. The following are confirmed minimum overlaps.

| Training ID | Validation ID | Test ID |
|---|---|---|
| hau_78 | hau_77 | — |
| hau_1536 | hau_544 | hau_1288 |
| hau_1282 | hau_538 | — |
| hau_1043 | — | hau_1285 |
| hau_1539 | — | hau_1291 |

Exclude repeated text from claims of unseen-text performance. Keep original files. Group by parent recording before cutting and verify decoded audio hashes and the actual training manifests before any finding of recording leakage. The raw dataset splits and processed training filelists are different populations.

[Training report](waxal_piper_technical_report.md) records the founder’s strong 32-render audition at epoch 2249 and concern about final /r/ in Abubakar. Compare that checkpoint with v2 final and v1-final at matched levels, using new sentences and the same speakers. The [published configuration](https://huggingface.co/adab-tech/murya-piper-hausa-tts/blob/main/model.onnx.json) uses 22,050 Hz. Malama Asabe maps from UI 6 to F3 to model 7. Malam Garba maps from UI 0 to M1 to model 6. Resolve IDs per checkpoint. Confirm checkpoint hashes, final epoch and [blind ratings](mos_listening_test.md) before ranking them.

## Handoff

For each change, append date, PR and commit, affected path, model and prompt revision, evidence, known limits, costs, approval and rollback target. Distinguish code availability, staging and deployment. For a future Murya API, keep developer authentication and quotas separate from provider credentials. Keep retrieval optional. Never issue a client an upstream key. A public API is not enabled by this revision.

## 17 December 2026 · RC3 · Staging only

### Dictionary integration

The relay and the [local API](../lib/muryaLocal.js) share one translation policy. Explicit translations use the complete source for grammar lookup first. Standalone selected words return alternative glosses with source keys and line numbers. Longer passages get up to five distinct headword hints. The text remains intact. Hints are provisional and can be misleading. No automatic reverse dictionary lookup or folding of hooked letters. No Newman entries, personal corrections, raw OCR contexts or web queries in this selection.

The source snapshot has 20,628 Robinson rows and 2,580 Wiktionary rows. Direct use of OCR output was rejected after finding English fragments and corrupted spelling, including litdfi under book. The [staging selection](../data/processed/murya_glosses/ATTRIBUTION.md) contains 25 Robinson senses and 49 Wiktionary senses for 51 directional headwords. A source match verifies provenance only. The founder has not signed off on these senses. New phrases and idioms still require native review.

On the existing 40 development prompts, two known school sentences were covered, nine further requests received lexical hints (two EN→HA, seven HA→EN) and 29 received neither a local answer nor a new dictionary hint. The earlier 20-term prompt glossary is measured separately. No neural accuracy gain was measured. The 60 gari round trips are generated development examples.

### External comparison

On 17 December the public [GradioTranslate Space](https://huggingface.co/spaces/samaritan-ai/GradioTranslate) returned the following for two synthetic Hausa sentences. Model names are demo labels. No API credentials or private text supplied.

| Input | facebook/m2m100_418M | google/madlad400-3b-mt | Murya local rule |
|---|---|---|---|
| Ta sayi gari a kasuwa. | We have a lot of time in the world. | She bought a town in the market. | She bought flour at the market. |
| Mun isa gari da dare. | We have a lot of time and time. | We arrived at night. | We arrived in town at night. |

The Murya outputs are hand-authored. These probes cannot establish a model ranking. Retain both as regression cases only. No change to the production inference provider.

### Historical adapter lead

[finetune_llm_modal.py](../finetune_llm_modal.py) defines a Robinson LoRA job using Qwen2.5-7B-Instruct by default and the hausa-ai-llm-checkpoints volume. The configured output is /checkpoints/hausa-robinson-lora. Verify artifact existence, base revision and independent evaluation before considering this a usable translation model. No training job was started.

### Staging packaging correction

Commit 515d25f passed CI but its deployed chat function returned HTTP 500. Vercel reported ERR_MODULE_NOT_FOUND for the glossary under data/. The deployment intentionally excludes data/. Keep only the compact selected entries under lib/ and re-export them for the data provenance checks. Leave source corpora excluded. Check the deployed endpoint after each packaging change. A GET should return 405 POST required on a relay-enabled build. That probe checks loading only.
