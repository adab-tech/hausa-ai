"""Build a draft, or a training bundle from an explicitly reviewed selection."""
import argparse
import hashlib
import json
import random
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/processed/robinson"
SYSTEM = "Translate the English word into natural Hausa. Return only the translation."


def clean(value):
    if not isinstance(value, str) or any(c in value for c in ("<|", "|>", "\n", "\r")):
        raise ValueError("Invalid dictionary field")
    result = " ".join(unicodedata.normalize("NFC", value).split())
    if not result or len(result) > 120:
        raise ValueError("Empty or oversized field")
    return result


def split_pairs(pairs):
    groups = {}
    for en, ha, *alternatives in pairs:
        answers = tuple(map(clean, [ha, *alternatives]))
        if len(set(map(str.casefold, answers))) != len(answers):
            raise ValueError("Duplicate reference")
        groups.setdefault(clean(en).casefold(), set()).add(answers)
    if len(groups) < 2:
        raise ValueError("Need at least two distinct headwords")
    # Only a single reviewed set of equivalents is allowed per prompt.
    if any(len(values) != 1 for values in groups.values()):
        raise ValueError("Resolve multiple senses with a reviewer before training")
    answers = {key: next(iter(values)) for key, values in groups.items()}
    keys = sorted(groups, key=lambda k: hashlib.sha256(k.encode()).digest())
    cut = max(1, len(keys) // 10)
    def examples(words):
        return [{"accepted_answers": list(answers[word]), "messages": [
            {"role": "system", "content": SYSTEM},
            {"role": "user", "content": word},
            {"role": "assistant", "content": answers[word][0]},
        ]} for word in words]
    return examples(keys[cut:]), examples(keys[:cut])


def reviewed_pairs(rows, selection):
    if not isinstance(selection, list):
        raise ValueError("Expected a list of reviewed records")
    pairs = []
    for r in selection:
        n = r["line"]
        if type(n) is not int or not 1 <= n <= len(rows) or r.get("approved") is not True:
            raise ValueError("Invalid or unapproved source line")
        original = rows[n - 1]
        if (r["en"], r["ha"]) != (original["source_en"], original["target_ha"]):
            raise ValueError(f"Source drift at line {n}")
        alternatives = r.get("alternatives", [])
        if not isinstance(alternatives, list) or (alternatives and r.get("alternative_source") != "native-review"):
            raise ValueError("Expected native-reviewed alternatives")
        pairs.append((r["en"], r["ha"], *map(clean, alternatives)))
    return pairs


def accepts_answer(example, prediction):
    """Exact single-word evaluation, preserving Hausa letter distinctions."""
    if not isinstance(prediction, str):
        return False
    candidate = unicodedata.normalize("NFC", prediction).strip().casefold().removesuffix(".")
    return any(candidate == ref.casefold() for ref in example["accepted_answers"])


def legacy_audit(rows):
    # Reconstruct the previous builder, including its default 4096-row trainer cap.
    pairs = []
    exposed = 0
    for row in rows:
        en, ha = row["source_en"].strip(), row["target_ha"].strip()
        if min(len(en), len(ha)) < 2:
            continue
        context = row.get("context", "")
        if context and context != en and ha.lower() in context[:200].lower():
            exposed += 1
        pairs.append(en)
    random.Random(42).shuffle(pairs)
    split = int(0.95 * len(pairs))
    train, held = pairs[:split], pairs[split:]
    full, capped = set(train), set(train[:4096])
    return dict(rows=len(pairs), target_substrings=exposed, evaluation=len(held),
                overlap=sum(word in full for word in held),
                overlap_first_4096=sum(word in capped for word in held))


def main():
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--audit", action="store_true")
    group.add_argument("--reviewed", type=Path, help="Native-reviewed JSON selection")
    parser.add_argument("--output", type=Path, default=DATA / "qwen_sft")
    opt = parser.parse_args()
    rows = [json.loads(line) for line in (DATA / "en_ha_pairs.jsonl").read_text(encoding="utf8").splitlines()]
    if opt.audit:
        print(json.dumps(legacy_audit(rows)))
        return
    if not opt.reviewed:
        # Only the staging glossary is nominated. Never silently approve raw OCR.
        source = (ROOT / "lib/glossaryEntries.js").read_text(encoding="utf8")
        draft = []
        for line in source.splitlines():
            if line.strip().startswith('["R",'):
                _, n, en, ha = json.loads(line.strip().rstrip(","))
                if (rows[n-1]["source_en"], rows[n-1]["target_ha"]) != (en, ha):
                    raise ValueError(f"Draft source drift at line {n}")
                draft.append(dict(line=n, en=en, ha=ha, approved=False))
        if not draft:
            raise ValueError("No draft entries")
        with (DATA / "qwen_review.json").open("x", encoding="utf8") as out:
            json.dump(draft, out, ensure_ascii=False, indent=2)
        print(f"Draft only. {len(draft)} entries pending native review. No training data written.")
        return
    selection = json.loads(opt.reviewed.read_text(encoding="utf-8-sig"))
    train, evaluation = split_pairs(reviewed_pairs(rows, selection))
    opt.output.mkdir(parents=True, exist_ok=False)
    manifest = {"source": "robinson_1914_vol2", "review_sha256": hashlib.sha256(opt.reviewed.read_bytes()).hexdigest()}
    for name, items in [("train", train), ("eval", evaluation)]:
        data = "".join(json.dumps(item, ensure_ascii=False)+"\n" for item in items).encode()
        (opt.output / f"sft_{name}.jsonl").write_bytes(data)
        manifest[name] = {"rows": len(items), "sha256": hashlib.sha256(data).hexdigest()}
    (opt.output / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf8")
    print(f"{len(train)} training, {len(evaluation)} evaluation headwords")


if __name__ == "__main__":
    main()
