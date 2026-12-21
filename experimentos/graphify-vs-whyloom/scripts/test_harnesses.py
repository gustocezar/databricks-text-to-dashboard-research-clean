#!/usr/bin/env python3
"""Testes dos construtores headless; nenhum subprocesso ou modelo é chamado."""

from __future__ import annotations

import unittest

from harnesses import (
    PILOT,
    HarnessError,
    HarnessRequest,
    build_harness_plan,
    canonical_json,
    sanitize_usage,
)


class HarnessAdapterTests(unittest.TestCase):
    def request(self, harness: str = "copilot-cli", condition: str = "baseline", **overrides) -> HarnessRequest:
        values = {
            "harness": harness,
            "condition": condition,
            "task_id": "T04",
            "run_id": "dry-run-adapter-001",
            "session_id": "123e4567-e89b-42d3-a456-426614174000",
            "model": "approved-model-id",
            "prompt_sha256": "a" * 64,
            "budget": {"max_ai_credits": 5.0} if harness == "copilot-cli" else {"max_budget_usd": 2.0},
        }
        values.update(overrides)
        return HarnessRequest(**values)

    def test_copilot_command_uses_least_privilege(self) -> None:
        plan = build_harness_plan(self.request(), command_available=True)
        argv = plan["argv_planned_not_executed"]
        self.assertIn("--disable-builtin-mcps", argv)
        self.assertIn("--sandbox", argv)
        self.assertIn("--usage-output-file", argv)
        self.assertIn("--no-auto-update", argv)
        self.assertNotIn("--allow-all", argv)
        self.assertNotIn("--yolo", argv)
        self.assertEqual(plan["real_execution_ready"], False)

    def test_graphify_environment_is_local_only(self) -> None:
        plan = build_harness_plan(self.request(condition="graphify"), command_available=True)
        self.assertEqual(plan["environment_planned"]["GRAPHIFY_BACKEND"], "none")
        self.assertEqual(plan["environment_planned"]["GRAPHIFY_QUERY_LOG_DISABLE"], "1")
        self.assertEqual(plan["expected_project_skill"], "graphify")

    def test_baseline_has_no_candidate_skill(self) -> None:
        plan = build_harness_plan(self.request(), command_available=True)
        self.assertIsNone(plan["expected_project_skill"])
        self.assertEqual(plan["environment_planned"], {})

    def test_claude_command_preserves_permissions(self) -> None:
        plan = build_harness_plan(self.request("claude-code", "whyloom"), command_available=True)
        argv = plan["argv_planned_not_executed"]
        self.assertIn("--restricted", argv)
        self.assertIn("--no-session-persistence", argv)
        self.assertIn("--strict-mcp-config", argv)
        self.assertIn("--max-budget-usd", argv)
        self.assertNotIn("--dangerously-skip-permissions", argv)
        self.assertNotIn("bypassPermissions", argv)
        self.assertEqual(plan["expected_project_skill"], "whyloom")

    def test_fixed_model_is_required(self) -> None:
        with self.assertRaisesRegex(HarnessError, "Modelo fixo"):
            build_harness_plan(self.request(model="auto"), command_available=True)

    def test_new_uuid_is_required(self) -> None:
        with self.assertRaisesRegex(HarnessError, "UUID"):
            build_harness_plan(self.request(session_id="sessao-antiga"), command_available=True)

    def test_budget_is_harness_specific(self) -> None:
        with self.assertRaisesRegex(HarnessError, "max_ai_credits"):
            build_harness_plan(self.request(budget={"max_budget_usd": 2.0}), command_available=True)
        with self.assertRaisesRegex(HarnessError, "max_budget_usd"):
            build_harness_plan(self.request("claude-code", budget={"max_ai_credits": 2.0}), command_available=True)

    def test_real_execution_is_always_blocked(self) -> None:
        for harness in ["copilot-cli", "claude-code"]:
            plan = build_harness_plan(self.request(harness), command_available=True)
            self.assertFalse(plan["real_execution"])
            self.assertFalse(plan["real_execution_ready"])
            self.assertEqual(plan["actions_executed"], 0)

    def test_prompt_content_is_not_in_plan(self) -> None:
        plan = build_harness_plan(self.request(), command_available=True)
        serialized = canonical_json(plan)
        self.assertNotIn("raw_prompt", serialized)
        self.assertNotIn("raw_response", serialized)
        self.assertIn("<PROMPT_STDIN>", serialized)
        self.assertIn("a" * 64, serialized)

    def test_missing_usage_becomes_null_and_gap(self) -> None:
        result = sanitize_usage({"total_time_ms": 1000, "input_tokens": None, "cost_usd": None})
        self.assertIsNone(result["metrics"]["input_tokens"])
        self.assertIsNone(result["metrics"]["cost_usd"])
        self.assertIn("input_tokens", result["metric_gaps"])
        self.assertIn("cost_usd", result["metric_gaps"])
        self.assertFalse(result["raw_content_included"])

    def test_zero_usage_is_not_a_gap(self) -> None:
        result = sanitize_usage({"total_time_ms": 1000, "graph_queries": 0, "cost_usd": 0})
        self.assertEqual(result["metrics"]["graph_queries"], 0)
        self.assertEqual(result["metrics"]["cost_usd"], 0)
        self.assertNotIn("graph_queries", result["metric_gaps"])
        self.assertNotIn("cost_usd", result["metric_gaps"])

    def test_sensitive_usage_is_rejected(self) -> None:
        with self.assertRaisesRegex(HarnessError, "sensíveis"):
            sanitize_usage({"total_time_ms": 1000, "nested": {"access_token": "nunca"}})

    def test_vscode_is_not_forced_into_headless_adapter(self) -> None:
        with self.assertRaisesRegex(HarnessError, "não suportado"):
            build_harness_plan(self.request("vscode-copilot"), command_available=True)

    def test_dry_run_does_not_create_artifacts(self) -> None:
        before = sorted(path.relative_to(PILOT) for path in PILOT.rglob("*") if path.is_file())
        build_harness_plan(self.request(), command_available=True)
        after = sorted(path.relative_to(PILOT) for path in PILOT.rglob("*") if path.is_file())
        self.assertEqual(before, after)


if __name__ == "__main__":
    unittest.main()
