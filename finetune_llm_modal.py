"""Qwen adapter recovery and bounded smoke training. No Modal work on import."""
import argparse
import hashlib
import json
from pathlib import Path
from uuid import uuid4

MODEL = "Qwen/Qwen2.5-7B-Instruct"
REVISION = "a09a35458c702b33eeacc393d103063234e8bc28"
VOLUME = "hausa-ai-llm-checkpoints"
DATA = Path(__file__).resolve().parent / "data/processed/robinson/qwen_sft"


def encode(tokenizer, messages):
    if [m["role"] for m in messages] != ["system", "user", "assistant"]:
        raise ValueError("Expected system, user, assistant")
    if any(not m["content"].strip() or "<|" in m["content"] for m in messages):
        raise ValueError("Empty message or embedded control token")
    prefix = tokenizer.apply_chat_template(messages[:-1], tokenize=True, add_generation_prompt=True)
    ids = tokenizer.apply_chat_template(messages, tokenize=True, add_generation_prompt=False)
    if ids[:len(prefix)] != prefix or len(ids) > 512:
        raise ValueError("Invalid template prefix or excessive length")
    end = ids.index(tokenizer.eos_token_id, len(prefix))
    if end <= len(prefix):
        raise ValueError("Missing assistant content")
    ids = ids[:end + 1]
    return ids, [-100] * len(prefix) + ids[len(prefix):]


def bundle(path):
    manifest = json.loads((path / "manifest.json").read_bytes())
    if manifest.get("source") != "robinson_1914_vol2" or len(manifest.get("review_sha256", "")) != 64:
        raise ValueError("Missing review provenance")
    sets = []
    seen = set()
    for name in ("train", "eval"):
        data = (path / f"sft_{name}.jsonl").read_bytes()
        rows = [json.loads(line) for line in data.splitlines()]
        if not rows or manifest[name] != {"rows": len(rows), "sha256": hashlib.sha256(data).hexdigest()}:
            raise ValueError("Missing or modified "+name+" data")
        groups = []
        for row in rows:
            messages = row["messages"]
            answers = row["accepted_answers"]
            if not isinstance(answers, list) or not answers or answers[0] != messages[2]["content"]:
                raise ValueError("Invalid answer group")
            groups.append([messages[:2] + [dict(role="assistant", content=a)] for a in answers])
            word = messages[1]["content"].casefold().strip()
            if word in seen:
                raise ValueError("Repeated headword across training or evaluation")
            seen.add(word)
        sets.append(groups)
    return manifest, sets[0][:32], sets[1][:8]


def inspect_volume():
    import modal
    volume = modal.Volume.from_name(VOLUME, create_if_missing=False)
    for item in volume.listdir("/", recursive=True):
        if item.path.endswith(("adapter_config.json", "adapter_model.safetensors", "trainer_state.json")):
            print(item.path, item.size)


def smoke(manifest, train, evaluation):
    import modal
    app = modal.App("hausa-ai-llm-finetune")
    volume = modal.Volume.from_name(VOLUME, create_if_missing=True)
    image = modal.Image.debian_slim(python_version="3.11").pip_install(
        "torch==2.5.1", "transformers==4.46.3", "peft==0.13.2",
        "accelerate==1.2.1", "bitsandbytes==0.44.1", "numpy<2",
    )

    @app.function(image=image, serialized=True, gpu="A10", timeout=900, retries=0, volumes={"/checkpoints": volume})
    def run():
        import torch
        from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
        from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

        torch.manual_seed(42)
        tok = AutoTokenizer.from_pretrained(MODEL, revision=REVISION)
        if tok.eos_token != "<|im_end|>" or tok.pad_token_id == tok.eos_token_id:
            raise ValueError("Unexpected Qwen special tokens")
        def batch(messages):
            ids, labels = encode(tok, messages)
            return {"input_ids": torch.tensor([ids], device="cuda"),
                    "labels": torch.tensor([labels], device="cuda")}
        def batches(groups):
            return [[batch(m) for m in group] for group in groups]
        inputs, held = batches(train), batches(evaluation)
        dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
        quant = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4",
                                   bnb_4bit_compute_dtype=dtype)
        base = AutoModelForCausalLM.from_pretrained(
            MODEL, revision=REVISION, quantization_config=quant, device_map={"": 0},
            torch_dtype=dtype, use_safetensors=True)
        base.config.use_cache = False
        model = get_peft_model(prepare_model_for_kbit_training(base), LoraConfig(
            r=16, lora_alpha=32, lora_dropout=0.05, task_type="CAUSAL_LM",
            target_modules=["q_proj", "k_proj", "v_proj", "o_proj"]))
        params = [p for p in model.parameters() if p.requires_grad]
        optimizer = torch.optim.AdamW(params, lr=2e-4)

        def loss(batch_data):
            result = model(**batch_data).loss
            if not torch.isfinite(result):
                raise ValueError("Non-finite loss")
            return result

        @torch.no_grad()
        def score():
            model.eval()
            return sum(min(loss(x).item() for x in refs) for refs in held) / len(held)

        before = score()
        model.train()
        for i in range(0, len(inputs), 4):
            group = inputs[i:i+4]
            optimizer.zero_grad(set_to_none=True)
            # Give every headword equal weight, shared across its approved answers.
            for refs in group:
                for item in refs:
                    (loss(item)/(len(group)*len(refs))).backward()
            torch.nn.utils.clip_grad_norm_(params, 1.0, error_if_nonfinite=True)
            optimizer.step()
        after = score()
        output = Path("/checkpoints/qwen-smoke") / uuid4().hex
        output.mkdir(parents=True, exist_ok=False)
        model.save_pretrained(output, safe_serialization=True)
        tok.save_pretrained(output)
        report = dict(model=MODEL, revision=REVISION, source=manifest, train_rows=len(inputs),
                      eval_rows=len(held), mean_best_loss_before=before, mean_best_loss_after=after,
                      path=str(output), sha256=hashlib.sha256((output/"adapter_model.safetensors").read_bytes()).hexdigest())
        (output/"run.json").write_text(json.dumps(report, indent=2))
        volume.commit()
        return report

    with app.run():
        print(run.remote())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, default=DATA)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--inspect", action="store_true")
    mode.add_argument("--train-smoke", action="store_true")
    args = parser.parse_args()
    if args.inspect:
        inspect_volume()
    else:
        metadata, training, validation = bundle(args.data)
        if args.train_smoke:
            smoke(metadata, training, validation)
        else:
            print("Local validation only", len(training), len(validation))
