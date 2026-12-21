#!/usr/bin/env python3
"""Testes sintéticos do plano; nenhum teste executa harness, modelo ou instalação."""

from __future__ import annotations

import copy
import unittest
from pathlib import Path

from plano import PILOT, dry_run, load_context, load_json, topological_phases, validate_plan


class ExecutablePlanTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.plan, cls.tasks, cls.policy, cls.raw = load_context()

    def result(self, **kwargs):
        return dry_run(self.plan, self.tasks, self.policy, self.raw, compact=True, **kwargs)

    def test_valid_plan_and_campaign_size(self) -> None:
        self.assertEqual(validate_plan(self.plan, self.tasks, self.policy), [])
        campaign = self.plan["campaign"]
        self.assertEqual(campaign["mandatory_runs"], 108)
        self.assertEqual(campaign["stability_runs"], 36)
        self.assertEqual(campaign["total_runs"], 144)
        self.assertEqual(campaign["runs_per_harness"], 48)
        self.assertEqual([stage["runs"] for stage in campaign["stages"]], [96, 48])

    def test_unapproved_gabaritos_blocks_first_phase(self) -> None:
        tasks = copy.deepcopy(self.tasks)
        tasks["gabarito_status"] = "verified-not-approved"
        result = dry_run(self.plan, tasks, self.policy, self.raw, compact=True)
        self.assertTrue(all(phase["status"] == "blocked" for phase in result["phases"]))
        self.assertIsNone(result["next_action"])

    def test_harness_contract(self) -> None:
        harnesses = {item["id"]: item for item in self.plan["harnesses"]}
        self.assertEqual(harnesses["copilot-cli"]["execution_mode"], "headless")
        self.assertEqual(harnesses["claude-code"]["execution_mode"], "headless")
        self.assertEqual(harnesses["vscode-copilot"]["execution_mode"], "interactive-assisted")
        self.assertIn("--usage-output-file", harnesses["copilot-cli"]["required_capabilities"])
        self.assertIn("--no-session-persistence", harnesses["claude-code"]["required_capabilities"])

    def test_metric_gap_contract(self) -> None:
        schema = load_json(PILOT / "contratos/execucao.schema.json")
        metrics = schema["properties"]["metrics"]["properties"]
        for name in ["files_read", "graph_queries", "input_tokens", "output_tokens", "cost_usd"]:
            self.assertIn("null", metrics[name]["type"])
        self.assertIn("execution_mode", schema["required"])
        self.assertIn("metric_gaps", schema["required"])

    def test_dependencies_unlock_next_phase(self) -> None:
        result = self.result(simulated_passed=["P00"])
        phases = {phase["id"]: phase for phase in result["phases"]}
        self.assertEqual(phases["P00"]["status"], "passed-simulated")
        self.assertEqual(phases["P01"]["status"], "ready")
        self.assertEqual(phases["P02"]["status"], "blocked")

    def test_transient_retry_limit(self) -> None:
        plan = copy.deepcopy(self.plan)
        plan["phases"][2]["attempts"]["transient"] = 2
        errors = validate_plan(plan, self.tasks, self.policy)
        self.assertTrue(any("retry temporário" in error for error in errors))

    def test_candidate_tools_remain_uninstalled_by_dry_run(self) -> None:
        before = sorted(path.relative_to(PILOT) for path in PILOT.rglob("*") if path.is_file())
        result = self.result()
        after = sorted(path.relative_to(PILOT) for path in PILOT.rglob("*") if path.is_file())
        self.assertEqual(before, after)
        self.assertEqual(result["actions_executed"], 0)
        self.assertFalse(result["real_execution"])

    def test_missing_proof_rejected(self) -> None:
        plan = copy.deepcopy(self.plan)
        plan["phases"][3]["proof"] = []
        errors = validate_plan(plan, self.tasks, self.policy)
        self.assertTrue(any("proof não pode ser vazio" in error for error in errors))

    def test_memory_records_remain_grounded(self) -> None:
        expected = {record for task in self.tasks["tasks"] for record in task["memory_records"]}
        self.assertEqual(expected, {"PBI-003", "PBI-005", "SETUP-001"})
        records = load_json(PILOT.parents[1] / "melhoria-continua/registros.json")
        existing = {record["id"] for record in records}
        self.assertTrue(expected.issubset(existing))

    def test_quality_retry_is_forbidden(self) -> None:
        plan = copy.deepcopy(self.plan)
        plan["phases"][7]["attempts"]["quality"] = 1
        errors = validate_plan(plan, self.tasks, self.policy)
        self.assertTrue(any("retry por qualidade proibido" in error for error in errors))

    def test_smoke_is_not_campaign_result(self) -> None:
        result = self.result(simulated_passed=["P05"])
        self.assertEqual(result["campaign_runs_executed"], 0)
        self.assertEqual(result["quality_retries_executed"], 0)

    def test_security_stop_is_terminal(self) -> None:
        self.assertEqual(self.plan["retry_policy"]["security"], 0)
        self.assertIn("security_violation", self.plan["global_stop"])
        self.assertIn("auth_bypass_attempt", self.plan["global_stop"])

    def test_campaign_size_mismatch_rejected(self) -> None:
        plan = copy.deepcopy(self.plan)
        plan["campaign"]["total_runs"] = 72
        errors = validate_plan(plan, self.tasks, self.policy)
        self.assertTrue(any("total_runs deve ser 144" in error for error in errors))

    def test_execution_gate(self) -> None:
        completed = [f"P{index:02d}" for index in range(7)]
        blocked = self.result(simulated_passed=completed)
        phase = next(item for item in blocked["phases"] if item["id"] == "P07")
        self.assertEqual(phase["status"], "blocked")
        self.assertIn("pilot-execution", phase["reason"])
        authorized = self.result(simulated_passed=completed, execution_authorized=True)
        phase = next(item for item in authorized["phases"] if item["id"] == "P07")
        self.assertEqual(phase["status"], "ready")
        self.assertEqual(authorized["campaign_runs_executed"], 0)

    def test_no_real_actions_in_dry_run(self) -> None:
        result = self.result(simulated_passed=["P00", "P01"], execution_authorized=True)
        self.assertFalse(result["real_execution"])
        self.assertEqual(result["actions_executed"], 0)
        self.assertEqual(result["campaign_runs_executed"], 0)
        self.assertEqual(result["quality_retries_executed"], 0)

    def test_plan_has_no_dependency_cycles(self) -> None:
        self.assertEqual(len(topological_phases(self.plan["phases"])), 10)
        plan = copy.deepcopy(self.plan)
        plan["phases"][0]["depends_on"] = ["P09"]
        self.assertTrue(validate_plan(plan, self.tasks, self.policy))

    def test_all_plan_ci_tests_exist(self) -> None:
        for phase in self.plan["phases"]:
            for test_name in phase["ci"]:
                self.assertTrue(callable(getattr(self, test_name, None)), f"Teste CI ausente: {test_name}")


if __name__ == "__main__":
    unittest.main()
