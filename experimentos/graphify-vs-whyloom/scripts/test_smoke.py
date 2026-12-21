#!/usr/bin/env python3
"""Testes do smoke isolado; não executam instalação, login ou modelo."""

from __future__ import annotations

import copy
import unittest

from smoke import PILOT, smoke_dry_run, validate_smoke
from plano import load_json


class SmokePlanTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.smoke = load_json(PILOT / "smoke-test.json")
        cls.tasks = load_json(PILOT / "tarefas.json")
        cls.raw = (PILOT / "smoke-test.json").read_bytes()

    def result(self, **kwargs):
        return smoke_dry_run(self.smoke, self.tasks, self.raw, compact=True, **kwargs)

    def test_smoke_valid_and_covers_nine_cases(self) -> None:
        self.assertEqual(validate_smoke(self.smoke, self.tasks), [])
        self.assertEqual(len(self.smoke["gates"]), 7)
        self.assertEqual(len(self.smoke["cases"]), 9)
        combinations = {(case["harness"], case["condition"]) for case in self.smoke["cases"]}
        self.assertEqual(len(combinations), 9)

    def test_smoke_unapproved_blocks(self) -> None:
        tasks = copy.deepcopy(self.tasks)
        tasks["gabarito_status"] = "verified-not-approved"
        result = smoke_dry_run(self.smoke, tasks, self.raw, compact=True)
        self.assertTrue(all(gate["status"] == "blocked" for gate in result["gates"]))

    def test_smoke_dependencies(self) -> None:
        result = self.result(simulated_passed=["G00"])
        gates = {gate["id"]: gate for gate in result["gates"]}
        self.assertEqual(gates["G00"]["status"], "passed-simulated")
        self.assertEqual(gates["G01"]["status"], "ready")
        self.assertEqual(gates["G02"]["status"], "blocked")

    def test_smoke_model_gate(self) -> None:
        completed = [f"G{index:02d}" for index in range(5)]
        blocked = self.result(simulated_passed=completed)
        gate = next(item for item in blocked["gates"] if item["id"] == "G05")
        self.assertEqual(gate["status"], "blocked")
        self.assertIn("smoke-model-access", gate["reason"])
        authorized = self.result(simulated_passed=completed, smoke_authorized=True)
        gate = next(item for item in authorized["gates"] if item["id"] == "G05")
        self.assertEqual(gate["status"], "ready")
        self.assertEqual(authorized["smoke_runs_executed"], 0)

    def test_smoke_has_no_real_actions(self) -> None:
        before = sorted(path.relative_to(PILOT) for path in PILOT.rglob("*") if path.is_file())
        result = self.result(simulated_passed=["G00"], smoke_authorized=True)
        after = sorted(path.relative_to(PILOT) for path in PILOT.rglob("*") if path.is_file())
        self.assertEqual(before, after)
        self.assertFalse(result["real_execution"])
        self.assertFalse(result["real_execution_ready"])
        self.assertEqual(result["actions_executed"], 0)
        self.assertEqual(result["smoke_runs_executed"], 0)

    def test_smoke_rejects_duplicate_case(self) -> None:
        smoke = copy.deepcopy(self.smoke)
        smoke["cases"][1]["harness"] = smoke["cases"][0]["harness"]
        smoke["cases"][1]["condition"] = smoke["cases"][0]["condition"]
        errors = validate_smoke(smoke, self.tasks)
        self.assertTrue(any("únicas e completas" in error for error in errors))

    def test_smoke_candidate_permissions(self) -> None:
        smoke = copy.deepcopy(self.smoke)
        smoke["cases"][1]["local_environment"]["GRAPHIFY_BACKEND"] = "claude"
        errors = validate_smoke(smoke, self.tasks)
        self.assertTrue(any("backend Graphify" in error for error in errors))
        smoke = copy.deepcopy(self.smoke)
        smoke["cases"][2]["required_permissions"].remove("whyloom-read-only-cli")
        errors = validate_smoke(smoke, self.tasks)
        self.assertTrue(any("CLI candidato" in error for error in errors))

    def test_smoke_cleanup_mandatory(self) -> None:
        smoke = copy.deepcopy(self.smoke)
        smoke["cases"][0]["output"].remove("cleanup_proof")
        errors = validate_smoke(smoke, self.tasks)
        self.assertTrue(any("prova de limpeza" in error for error in errors))

    def test_smoke_has_no_raw_prompts(self) -> None:
        smoke = copy.deepcopy(self.smoke)
        smoke["cases"][0]["raw_prompt"] = "conteúdo proibido"
        errors = validate_smoke(smoke, self.tasks)
        self.assertTrue(any("conteúdo bruto proibido" in error for error in errors))

    def test_smoke_results_are_not_campaign_results(self) -> None:
        result = self.result(simulated_passed=["G00", "G01", "G02", "G03", "G04", "G05", "G06"])
        self.assertFalse(result["campaign_results_allowed"])
        self.assertEqual(result["campaign_runs_executed"], 0)
        self.assertEqual(result["smoke_runs_executed"], 0)
        self.assertTrue(all(case["status"] == "planned-not-executed" for case in result["cases"]))


if __name__ == "__main__":
    unittest.main()
