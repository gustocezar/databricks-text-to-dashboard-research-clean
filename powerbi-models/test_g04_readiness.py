#!/usr/bin/env python3
"""Testes sintéticos do preflight G04; nenhum login ou modelo é chamado."""

from __future__ import annotations

import copy
import importlib.util
import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

MODULE_PATH = Path(__file__).with_name("validate-g04-readiness.py")
SPEC = importlib.util.spec_from_file_location("g04_readiness", MODULE_PATH)
assert SPEC is not None and SPEC.loader is not None
G04 = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(G04)


class G04ReadinessTests(unittest.TestCase):
    def setUp(self) -> None:
        self.template = json.loads(G04.READINESS.read_text(encoding="utf-8"))
        self.g03 = json.loads(G04.G03.read_text(encoding="utf-8"))

    def ready_manifest(self) -> dict:
        readiness = copy.deepcopy(self.template)
        readiness["authorization"].update({
            "smoke_model_access_authorized": True,
            "authorization_text": "smoke-model-access",
            "processing_scope_approved": True,
        })
        for harness in readiness["harnesses"]:
            harness.update({
                "fixed_model": "synthetic-approved-model",
                "max_budget_usd_per_run": 1.0,
                "token_limit": 4000,
                "timeout_seconds": 60,
            })
            for field in G04.BOOLEAN_CONTROLS:
                harness[field] = True
        return readiness

    def test_public_template_remains_blocked(self) -> None:
        evaluated, blockers = G04.evaluate(self.template, self.g03)
        self.assertFalse(evaluated["ready_for_execution"])
        self.assertIn("smoke-model-access não autorizado", blockers)
        self.assertEqual(self.template["execution_counters"]["model_calls_executed"], 0)

    def test_synthetic_complete_manifest_is_ready_without_execution(self) -> None:
        evaluated, blockers = G04.evaluate(self.ready_manifest(), self.g03)
        self.assertTrue(evaluated["ready_for_execution"])
        self.assertEqual(blockers, [])
        self.assertEqual(evaluated["status"], "ready-for-authorized-G04-execution")
        self.assertEqual(evaluated["execution_counters"]["model_calls_executed"], 0)

    def test_evaluate_does_not_mutate_input(self) -> None:
        readiness = self.ready_manifest()
        before = copy.deepcopy(readiness)
        G04.evaluate(readiness, self.g03)
        self.assertEqual(readiness, before)

    def test_wrong_authorization_text_is_blocked(self) -> None:
        readiness = self.ready_manifest()
        readiness["authorization"]["authorization_text"] = "autorizo tudo"
        evaluated, blockers = G04.evaluate(readiness, self.g03)
        self.assertFalse(evaluated["ready_for_execution"])
        self.assertTrue(any("exatamente smoke-model-access" in item for item in blockers))

    def test_execution_counter_is_blocked(self) -> None:
        readiness = self.ready_manifest()
        readiness["execution_counters"]["model_calls_executed"] = 1
        evaluated, blockers = G04.evaluate(readiness, self.g03)
        self.assertFalse(evaluated["ready_for_execution"])
        self.assertTrue(any("model_calls_executed" in item for item in blockers))

    def test_operational_values_are_rejected_in_versioned_template(self) -> None:
        with self.assertRaisesRegex(ValueError, "template versionado"):
            G04.ensure_private_destination(G04.READINESS, self.ready_manifest())

    def test_unignored_repository_manifest_is_rejected(self) -> None:
        path = G04.ANALYSIS / "g04-readiness.not-ignored.local.json"
        with self.assertRaisesRegex(ValueError, "gitignore"):
            G04.ensure_private_destination(path, self.template)
        self.assertFalse(path.exists())

    def test_external_no_write_does_not_modify_manifest_or_template(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "g04-readiness.local.json"
            original = json.dumps(self.ready_manifest(), ensure_ascii=False, indent=2) + "\n"
            path.write_text(original, encoding="utf-8")
            template_before = G04.READINESS.read_bytes()
            output = io.StringIO()
            with redirect_stdout(output):
                result = G04.main(["--manifest", str(path), "--no-write"])
            self.assertEqual(result, 0)
            self.assertTrue(json.loads(output.getvalue())["ready_for_execution"])
            self.assertEqual(path.read_text(encoding="utf-8"), original)
            self.assertEqual(G04.READINESS.read_bytes(), template_before)
            self.assertNotIn(str(path), output.getvalue())

    def test_external_write_updates_only_local_manifest(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "g04-readiness.local.json"
            path.write_text(json.dumps(self.ready_manifest()), encoding="utf-8")
            template_before = G04.READINESS.read_bytes()
            output = io.StringIO()
            with redirect_stdout(output):
                result = G04.main(["--manifest", str(path)])
            self.assertEqual(result, 0)
            self.assertTrue(json.loads(path.read_text(encoding="utf-8"))["ready_for_execution"])
            self.assertEqual(G04.READINESS.read_bytes(), template_before)
            self.assertEqual(json.loads(output.getvalue())["manifest_scope"], "external-local")


if __name__ == "__main__":
    unittest.main()
