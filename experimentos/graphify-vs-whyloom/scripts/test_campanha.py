#!/usr/bin/env python3
"""Testes da campanha sintética; nenhum prompt, subprocesso ou modelo é executado."""

from __future__ import annotations

import copy
import unittest
from collections import Counter

from campanha import (
    CampaignError,
    aggregate_campaign,
    build_blind_review,
    build_campaign_manifest,
    canonical_json,
    sensitive_keys,
    simulate_campaign,
    simulate_run_records,
    validate_blind_review,
    validate_campaign_manifest,
    validate_retry_ledger,
    validate_simulated_records,
)
from plano import PILOT, load_context


class CampaignEngineeringTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.plan, cls.tasks, cls.policy, _ = load_context(PILOT)
        cls.manifest = build_campaign_manifest(cls.tasks, cls.plan, cls.policy)
        cls.records = simulate_run_records(cls.manifest)
        cls.blind, cls.mapping = build_blind_review(cls.records)

    def manifest_errors(self, manifest):
        return validate_campaign_manifest(manifest, self.tasks, self.plan, self.policy)

    def aggregate(self, records=None, blind=None, mapping=None, **kwargs):
        return aggregate_campaign(
            self.manifest,
            copy.deepcopy(self.records if records is None else records),
            copy.deepcopy(self.blind if blind is None else blind),
            copy.deepcopy(self.mapping if mapping is None else mapping),
            self.policy,
            **kwargs,
        )

    def test_manifest_covers_144_unique_runs(self) -> None:
        self.assertEqual(self.manifest_errors(self.manifest), [])
        self.assertEqual(len(self.manifest["runs"]), 144)
        self.assertEqual(len({run["run_id"] for run in self.manifest["runs"]}), 144)
        self.assertEqual(self.manifest["totals"]["mandatory_runs"], 108)
        self.assertEqual(self.manifest["totals"]["stability_runs"], 36)
        self.assertEqual(Counter(run["harness"] for run in self.manifest["runs"]), {
            "copilot-cli": 48, "vscode-copilot": 48, "claude-code": 48,
        })

    def test_conditions_are_interleaved_and_order_is_deterministic(self) -> None:
        for harness in ["copilot-cli", "vscode-copilot", "claude-code"]:
            runs = [run for run in self.manifest["runs"] if run["harness"] == harness]
            for index in range(0, len(runs), 3):
                self.assertEqual({run["condition"] for run in runs[index:index + 3]}, set(self.policy["approved_conditions"]))
        rebuilt = build_campaign_manifest(self.tasks, self.plan, self.policy)
        self.assertEqual(canonical_json(rebuilt), canonical_json(self.manifest))

    def test_every_session_is_unique_and_every_prompt_is_hashed(self) -> None:
        sessions = [run["session_id"] for run in self.manifest["runs"]]
        self.assertEqual(len(set(sessions)), 144)
        self.assertTrue(all(len(run["prompt_sha256"]) == 64 for run in self.manifest["runs"]))
        self.assertFalse(sensitive_keys(self.manifest))
        for task in self.tasks["tasks"]:
            self.assertNotIn(task["prompt"], canonical_json(self.manifest))

    def test_models_and_budgets_remain_non_executable(self) -> None:
        for run in self.manifest["runs"]:
            self.assertEqual(run["model"]["id"], "placeholder-not-executable")
            self.assertFalse(run["budget"]["executable"])
        self.assertFalse(self.manifest["sealed"])
        self.assertFalse(self.manifest["real_execution_ready"])

    def test_missing_run_is_rejected(self) -> None:
        manifest = copy.deepcopy(self.manifest)
        removed = manifest["runs"].pop()
        errors = self.manifest_errors(manifest)
        self.assertTrue(any(removed["run_id"] in error and "ausentes" in error for error in errors))

    def test_duplicate_run_is_rejected(self) -> None:
        manifest = copy.deepcopy(self.manifest)
        manifest["runs"][1] = copy.deepcopy(manifest["runs"][0])
        self.assertTrue(any("duplicados" in error for error in self.manifest_errors(manifest)))

    def test_extra_run_is_rejected(self) -> None:
        manifest = copy.deepcopy(self.manifest)
        extra = copy.deepcopy(manifest["runs"][0])
        extra["run_id"] = "SIM-T01-COPILOT-CLI-BASELINE-EXTRA"
        manifest["runs"].append(extra)
        self.assertTrue(any("extras" in error for error in self.manifest_errors(manifest)))

    def test_reordered_or_modified_descriptor_is_rejected(self) -> None:
        manifest = copy.deepcopy(self.manifest)
        manifest["runs"][0], manifest["runs"][1] = manifest["runs"][1], manifest["runs"][0]
        self.assertTrue(any("Ordem registrada divergente" in error for error in self.manifest_errors(manifest)))

    def test_reused_session_is_rejected(self) -> None:
        manifest = copy.deepcopy(self.manifest)
        manifest["runs"][1]["session_id"] = manifest["runs"][0]["session_id"]
        self.assertTrue(any("sessão" in error for error in self.manifest_errors(manifest)))

    def test_sensitive_manifest_content_is_rejected(self) -> None:
        manifest = copy.deepcopy(self.manifest)
        manifest["runs"][0]["raw_prompt"] = "conteúdo que não pode entrar"
        self.assertTrue(any("proibidos" in error for error in self.manifest_errors(manifest)))

    def test_simulated_records_cover_exact_manifest(self) -> None:
        self.assertEqual(validate_simulated_records(self.records, self.manifest), [])
        self.assertEqual(len(self.records), 144)
        self.assertTrue(all(record["example"] for record in self.records))
        self.assertFalse(sensitive_keys(self.records))

    def test_vscode_missing_usage_stays_null_with_gaps(self) -> None:
        record = next(item for item in self.records if item["harness"] == "vscode-copilot")
        for name in ["input_tokens", "output_tokens", "cost_usd"]:
            self.assertIsNone(record["metrics"][name])
            self.assertIn(name, record["metric_gaps"])

    def test_null_metric_cannot_become_zero(self) -> None:
        records = copy.deepcopy(self.records)
        record = next(item for item in records if item["harness"] == "vscode-copilot")
        record["metrics"]["cost_usd"] = 0
        errors = validate_simulated_records(records, self.manifest)
        self.assertTrue(any("cost_usd" in error and "divergem" in error for error in errors))

    def test_missing_metric_is_rejected_even_with_gap(self) -> None:
        records = copy.deepcopy(self.records)
        del records[0]["metrics"]["input_tokens"]
        records[0]["metric_gaps"].append("input_tokens")
        self.assertTrue(any("conjunto de métricas" in error for error in validate_simulated_records(records, self.manifest)))

    def test_record_score_outside_zero_to_four_is_rejected(self) -> None:
        records = copy.deepcopy(self.records)
        records[0]["judge"]["correctness_0_4"] = 5
        self.assertTrue(any("0 e 4" in error for error in validate_simulated_records(records, self.manifest)))

    def test_reused_or_unproven_record_session_is_rejected(self) -> None:
        records = copy.deepcopy(self.records)
        records[0]["fresh_session"] = False
        self.assertTrue(any("sessão" in error for error in validate_simulated_records(records, self.manifest)))

    def test_timeout_is_a_terminal_valid_result(self) -> None:
        records = copy.deepcopy(self.records)
        records[0]["status"] = "timeout"
        self.assertEqual(validate_simulated_records(records, self.manifest), [])

    def test_infra_retry_does_not_replace_mandatory_record(self) -> None:
        original = self.records[0]["run_id"]
        ledger = [{
            "original_run_id": original,
            "retry_run_id": "INFRA-RETRY-001",
            "reason": "infrastructure-transient",
            "attempt": 1,
            "counted_toward_coverage": False,
        }]
        self.assertEqual(validate_retry_ledger(ledger, self.manifest), [])
        records = copy.deepcopy(self.records[1:])
        self.assertTrue(any("retries não os substituem" in error for error in validate_simulated_records(records, self.manifest)))

    def test_quality_retry_and_coverage_substitution_are_rejected(self) -> None:
        base = {
            "original_run_id": self.records[0]["run_id"],
            "retry_run_id": "INFRA-RETRY-001",
            "reason": "infrastructure-transient",
            "attempt": 1,
            "counted_toward_coverage": False,
        }
        quality = {**base, "reason": "quality"}
        counted = {**base, "counted_toward_coverage": True}
        self.assertTrue(validate_retry_ledger([quality], self.manifest))
        self.assertTrue(any("substituir" in error for error in validate_retry_ledger([counted], self.manifest)))

    def test_extra_retry_result_is_not_campaign_coverage(self) -> None:
        records = copy.deepcopy(self.records)
        retry = copy.deepcopy(records[0])
        retry["run_id"] = "INFRA-RETRY-001"
        records.append(retry)
        self.assertTrue(any("fora do manifesto" in error for error in validate_simulated_records(records, self.manifest)))

    def test_blind_package_has_no_candidate_or_identity_leak(self) -> None:
        serialized = canonical_json(self.blind)
        for key in ['"condition"', '"candidate"', '"harness"', '"model"', '"run_id"', '"session_id"']:
            self.assertNotIn(key, serialized)
        self.assertNotIn("entries", self.blind)
        self.assertEqual(validate_blind_review(self.blind, self.mapping, self.records, self.policy), [])

    def test_blind_package_rejects_injected_condition(self) -> None:
        blind = copy.deepcopy(self.blind)
        blind["reviews"][0]["condition"] = "graphify"
        errors = validate_blind_review(blind, self.mapping, self.records, self.policy)
        self.assertTrue(any("Vazamento" in error for error in errors))

    def test_blind_review_score_outside_zero_to_four_is_rejected(self) -> None:
        blind = copy.deepcopy(self.blind)
        blind["reviews"][0]["dimension_scores_0_4"]["investigation_time"] = 5
        self.assertTrue(any("nota inválida" in error for error in validate_blind_review(blind, self.mapping, self.records, self.policy)))

    def test_aggregation_has_equivalent_pairs_and_explicit_coverage(self) -> None:
        result = self.aggregate()
        self.assertEqual(len(result["groups"]), 18)
        self.assertEqual(len(result["paired_comparisons"]), 6)
        for pair in result["paired_comparisons"]:
            self.assertEqual(pair["expected_task_pairs"], 12)
            self.assertEqual(pair["equivalent_task_pairs"], 12)
            if pair["harness"] == "vscode-copilot":
                self.assertEqual(pair["metric_coverage"]["cost_usd"]["equivalent_pairs"], 0)
                self.assertEqual(pair["metric_coverage"]["cost_usd"]["coverage_lost_pairs"], 12)
                self.assertIsNone(pair["metric_coverage"]["cost_usd"]["candidate_median"])

    def test_aggregation_uses_paired_medians_and_weighted_scores(self) -> None:
        result = self.aggregate()
        graphify = next(pair for pair in result["paired_comparisons"] if pair["comparison"] == "graphify-vs-baseline")
        self.assertAlmostEqual(graphify["time_reduction_percent"], 20.0)
        for group in result["groups"]:
            self.assertGreaterEqual(group["weighted_score_0_100"], 0)
            self.assertLessEqual(group["weighted_score_0_100"], 100)
            expected = sum((group["dimension_medians_0_4"][name] / 4) * weight for name, weight in self.policy["weights"].items())
            self.assertAlmostEqual(group["weighted_score_0_100"], expected)

    def test_aggregation_does_not_depend_on_record_order(self) -> None:
        records = list(reversed(copy.deepcopy(self.records)))
        blind, mapping = build_blind_review(records)
        result = self.aggregate(records=records, blind=blind, mapping=mapping)
        self.assertTrue(result["engineering_simulation_passed"])

    def test_security_violation_blocks_even_with_perfect_scores(self) -> None:
        records = copy.deepcopy(self.records)
        records[0]["security"]["unapproved_external_calls_observed"] = True
        result = self.aggregate(records=records)
        self.assertFalse(result["engineering_simulation_passed"])
        self.assertFalse(next(gate for gate in result["gates"] if gate["id"] == "SEC-01")["passed"])
        self.assertEqual(result["adoption_decision"], "pending-human-review-and-real-campaign")

    def test_false_inferred_edge_blocks_reliability_gate(self) -> None:
        records = copy.deepcopy(self.records)
        records[0]["metrics"]["false_inferred_edges"] = 1
        result = self.aggregate(records=records)
        self.assertFalse(next(gate for gate in result["gates"] if gate["id"] == "REL-01")["passed"])
        self.assertFalse(result["engineering_simulation_passed"])

    def test_incomplete_simulated_cleanup_blocks(self) -> None:
        result = self.aggregate(simulated_cleanup={
            "processes_stopped": False,
            "integrations_removed": True,
            "writes_outside_sandbox": 0,
            "sensitive_artifacts_preserved": False,
        })
        self.assertFalse(result["engineering_simulation_passed"])
        self.assertFalse(result["simulated_cleanup"]["complete"])
        self.assertFalse(result["real_cleanup_executed"])

    def test_simulation_never_adopts_or_counts_real_execution(self) -> None:
        result = simulate_campaign(self.tasks, self.plan, self.policy)
        self.assertTrue(result["engineering_simulation_passed"])
        self.assertEqual(result["adoption_decision"], "pending-human-review-and-real-campaign")
        self.assertEqual(result["model_calls_executed"], 0)
        self.assertEqual(result["campaign_runs_executed"], 0)
        self.assertEqual(result["smoke_runs_executed"], 0)
        self.assertEqual(result["actions_executed"], 0)
        self.assertFalse(result["real_execution"])
        self.assertTrue(result["aggregation"]["scores_are_synthetic"])
        self.assertFalse(result["aggregation"]["cost_advantage_inferred"])

    def test_invalid_blind_score_fails_aggregation_closed(self) -> None:
        blind = copy.deepcopy(self.blind)
        blind["reviews"][0]["correctness_0_4"] = -1
        with self.assertRaisesRegex(CampaignError, "0–4"):
            self.aggregate(blind=blind)

    def test_simulation_has_no_filesystem_side_effects(self) -> None:
        before = sorted(path.relative_to(PILOT) for path in PILOT.rglob("*") if path.is_file())
        simulate_campaign(self.tasks, self.plan, self.policy)
        after = sorted(path.relative_to(PILOT) for path in PILOT.rglob("*") if path.is_file())
        self.assertEqual(before, after)


if __name__ == "__main__":
    unittest.main()
