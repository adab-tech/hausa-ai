# Murya Qwen recovery · 18 December 2026

## Evidence and scope

At [569877f](https://github.com/adab-tech/hausa-ai/tree/569877f4a065b5619dfa672b6bf58028092f16e9), the original script configured Qwen2.5-7B-Instruct with LoRA on Robinson word pairs. The visible Modal adab-tech/main workspace listed only hausa-ai-checkpoints with speech directories. The separate hausa-ai-llm-checkpoints volume and the historical hausa-robinson-lora adapter were not visible. That leaves earlier training status unresolved. No archived weights were changed. No evidence ties this script to a specific production response.

Run `python finetune_llm_modal.py --inspect` in an authenticated Modal environment to list adapter files without creating a volume or requesting a GPU. Check the original workspace and environment before concluding an artifact is lost. Preserve any recovered adapter, config, tokenizer and trainer metadata together and compare the recorded base revision with the proposed baseline.

## Reproducing the leakage audit

Run `python build_robinson_sft.py --audit` against the complete repository checkout. All 20,628 eligible rows included the target as a case-insensitive substring of the first 200 context characters supplied to the old prompt. A substring match can be incidental. The builder now drops that context entirely. Under the old seed 42 shuffle, 976 of 1,032 evaluation rows shared the exact stripped English headword with the full training split. With the trainer's default first 4,096 rows, 410 overlapped. These are split diagnostics, not observed training or model scores.

The replacement builder deduplicates normalized English headwords, rejects contradictory targets for the same prompt, and reserves roughly 10% of distinct words. Keep ambiguous senses for a separate sentence-based corpus. Preserve hooked letters and never invent dialect labels. Do not use this word-level smoke test to choose a conversational provider.

## Offline checks

1. From the project root run `python -m unittest discover -s evaluation/hausa -p test_qwen.py`.
2. Run `python build_robinson_sft.py` once. It creates a private qwen_review.json in data/processed/robinson with 25 proposed pairs, all pending. It refuses to overwrite an existing review. A native reviewer may remove unsuitable entries and set approved to true only for accepted rows. Keep source lines and spellings unchanged.
3. Run `python build_robinson_sft.py --reviewed data/processed/robinson/qwen_review.json`. Choose a fresh directory with --output for a later revision. The original data stays intact.
4. Run `python finetune_llm_modal.py` for local bundle validation. Use --data for a non-default directory. An unchanged 25-item selection would split into 23 training and two evaluation words. This is a dry-run count only.

## Optional GPU experiment

Only after funding approval and review, `python finetune_llm_modal.py --train-smoke` requests one Modal A10 function with a 900-second timeout and no configured retries. This can consume credits. A timeout does not cap total billing. The Windows --finetune-llm option now launches this same limited experiment. The previous full training script remains in Git history. There is no automatic deployment.

The script uses the [pinned Qwen tokenizer](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct/blob/a09a35458c702b33eeacc393d103063234e8bc28/tokenizer_config.json), masks system and user tokens, retains the assistant end token and rejects oversized examples. It sends up to 32 training and eight evaluation rows and records before/after mean per-example loss. It writes to a new qwen-smoke run directory, separate from the historical adapter. Save the run report and actual package versions. Stop before broader use until independently held-out sentence translations have been reviewed for semantic fidelity, tone, register and cultural fit.

Local tests used fixtures. A separate check rendered the pinned Jinja template for 25 draft entries with a byte-level token stand-in. Actual BPE tokenization, PowerShell execution, GPU training, checkpoint loading and neural performance remain unverified.
