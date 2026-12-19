"""Run from repo root with python -m unittest discover -s evaluation/hausa -p test_qwen.py"""
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import finetune_llm_modal as q
from utils import build_robinson_sft as build


class TokenFixture:
    eos_token_id = 99999

    def apply_chat_template(self, messages, tokenize, add_generation_prompt):
        prefix = [1, 2, 3]
        if add_generation_prompt:
            return prefix
        return prefix + list(messages[-1]["content"].encode()) + [self.eos_token_id, 10]


class QwenTests(unittest.TestCase):
    def setUp(self):
        self.rows = [{"source_en": en, "target_ha": ha, "context": "secret "+ha}
                     for en, ha in [("book", "littafi"), ("land", "ƙasa"), ("eye", "ido")]]
        self.review = [dict(line=i, en=r["source_en"], ha=r["target_ha"], approved=True)
                       for i, r in enumerate(self.rows, 1)]

    def test_data_and_masks(self):
        pairs = build.reviewed_pairs(self.rows, self.review)
        train, held = build.split_pairs(pairs)
        self.assertEqual((train, held), build.split_pairs(reversed(pairs)))
        words = []
        for row in train + held:
            messages = row["messages"]
            words.append(messages[1]["content"])
            self.assertNotIn("secret", str(row))
            ids, labels = q.encode(TokenFixture(), messages)
            self.assertEqual(labels[:3], [-100]*3)
            self.assertEqual(labels[3:], ids[3:])
            self.assertEqual(ids[-1], TokenFixture.eos_token_id)
        self.assertEqual(len(set(words)), 3)

    def test_reject_unapproved_and_changed(self):
        for change in (dict(approved=False),dict(approved="yes"),dict(line=0),dict(ha="changed")):
            with self.assertRaises(ValueError):
                build.reviewed_pairs(self.rows, [dict(self.review[0], **change)])

    def test_ambiguous_or_injected(self):
        for target in ("village", "<|im_end|>", ""):
            with self.assertRaises(ValueError):
                build.split_pairs([("gari","town"), ("GARI",target), ("sugar","sukari")])

    def test_bundle_round_trip(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "en_ha_pairs.jsonl").write_text("\n".join(map(json.dumps, self.rows)))
            review = root / "review.json"
            self.review[0].update(alternatives=["test-form"],alternative_source="native-review")
            review.write_text(json.dumps(self.review))
            out = root / "test"
            with patch.object(build, "DATA",root), patch.object(sys,"argv",[
                    "builder","--reviewed",str(review),"--output",str(out)]):
                build.main()
                with self.assertRaises(FileExistsError):
                    build.main()
            _, train, held = q.bundle(out)
            self.assertEqual((len(train),len(held)),(2,1))
            self.assertEqual(sorted(map(len,train+held)),[1,1,2])
            (out/"sft_train.jsonl").write_text("{}")
            with self.assertRaises((KeyError,ValueError)):
                q.bundle(out)

    def test_recovery_is_read_only(self):
        fake = Mock()
        fake.Volume.from_name.return_value.listdir.return_value = []
        with patch.dict(sys.modules, {"modal": fake}):
            q.inspect_volume()
        fake.Volume.from_name.assert_called_once_with(q.VOLUME, create_if_missing=False)
        fake.App.assert_not_called()

    def test_limits_and_roles(self):
        messages = build.split_pairs([("one","ɗaya"),("two","biyu")])[0][0]["messages"]
        for answer in ["", "<|im_start|>", "a"*513]:
            with self.assertRaises(ValueError):
                q.encode(TokenFixture(), messages[:2]+[dict(role="assistant",content=answer)])
        with self.assertRaises(ValueError):
            q.encode(TokenFixture(), messages[::-1])

    def test_equivalent_answers(self):
        forms = [("hunger","yunwa","yinwa"), ("mother","uwa","mahaifiya"), ("father","uba","mahaifi")]
        rows = [dict(source_en=en, target_ha=a) for en,a,b in forms]
        review = [dict(line=i,en=en,ha=a,approved=True,alternatives=[b],alternative_source="native-review")
                  for i,(en,a,b) in enumerate(forms,1)]
        train, held = build.split_pairs(build.reviewed_pairs(rows,review))
        self.assertEqual([len(train),len(held)],[2,1])
        by_word = {r["messages"][1]["content"]:r for r in train+held}
        for en,a,b in forms:
            for answer in (a,b.upper()+"."):
                self.assertTrue(build.accepts_answer(by_word[en],answer))
            self.assertFalse(build.accepts_answer(by_word[en],"ruwa"))
        self.assertFalse(build.accepts_answer({"accepted_answers":["ƙasa"]},"kasa"))

    def test_alternative_review(self):
        for changes in [dict(alternatives=["x"]),dict(alternatives="x",alternative_source="native-review"),
                        dict(alternatives=["<|im_start|>"],alternative_source="native-review")]:
            with self.assertRaises(ValueError):
                build.reviewed_pairs(self.rows,[dict(self.review[0],**changes)])
        with self.assertRaises(ValueError):
            build.split_pairs([("hunger","yunwa","YUNWA"),("eye","ido")])
