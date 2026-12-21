#!/usr/bin/env python3
"""Testes do adaptador Whyloom; nenhum subprocesso ou modelo real é chamado."""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from whyloom_adapter import (
    LOCAL_AUTHORIZATION,
    CliResult,
    WhyloomAdapterError,
    WhyloomRequest,
    build_plan,
    execute_local_query,
    isolated_environment,
    prepare_sandbox,
)


class WhyloomAdapterTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.repo = self.root / "repo"
        self.raw = self.root / "raw"
        self.home = self.root / "home"
        self.cache = self.root / "cache"
        (self.repo / ".whyloom").mkdir(parents=True)
        self.raw.mkdir()
        self.cache.mkdir()
        executable = self.home / "venv" / "bin" / "whyloom"
        executable.parent.mkdir(parents=True)
        executable.write_text("#!/bin/sh\nexit 0\n", encoding="utf-8")
        executable.chmod(0o700)
        self.request = WhyloomRequest("SMOKE-COPILOT-WHYLOOM", self.root)

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def test_dry_run_has_no_actions_or_model(self) -> None:
        plan = build_plan(self.request)
        self.assertEqual(plan["mode"], "dry-run")
        self.assertEqual(plan["actions_executed"], 0)
        self.assertEqual(plan["local_queries_executed"], 0)
        self.assertEqual(plan["model_calls_executed"], 0)
        self.assertFalse(plan["model_execution_implemented"])
        self.assertFalse(plan["campaign_results_allowed"])

    def test_all_three_whyloom_cases_are_supported(self) -> None:
        for case_id in ["SMOKE-COPILOT-WHYLOOM", "SMOKE-CLAUDE-WHYLOOM", "SMOKE-VSCODE-WHYLOOM"]:
            with self.subTest(case_id=case_id):
                plan = build_plan(WhyloomRequest(case_id, self.root))
                self.assertEqual(plan["case_id"], case_id)
                self.assertEqual(plan["task_id"], "T11")

    def test_dry_run_does_not_include_prompt_or_arguments(self) -> None:
        plan = build_plan(self.request)
        serialized = json.dumps(plan, ensure_ascii=False)
        self.assertNotIn("Antes de investigar um novo relato", serialized)
        self.assertNotIn("raw_prompt", serialized)
        self.assertNotIn("raw_response", serialized)
        self.assertIn("<QUERY_ARG_0>", serialized)
        self.assertRegex(plan["prompt_sha256"], r"^[0-9a-f]{64}$")

    def test_non_whyloom_case_is_rejected(self) -> None:
        with self.assertRaisesRegex(WhyloomAdapterError, "Caso Whyloom"):
            build_plan(WhyloomRequest("SMOKE-COPILOT-BASELINE", self.root))

    def test_write_or_admin_operation_is_rejected(self) -> None:
        with self.assertRaisesRegex(WhyloomAdapterError, "Somente"):
            build_plan(WhyloomRequest(self.request.case_id, self.root, operation="accept"))

    def test_missing_or_external_index_is_rejected(self) -> None:
        (self.repo / ".whyloom").rmdir()
        with self.assertRaisesRegex(WhyloomAdapterError, "G03"):
            build_plan(self.request)
        outside_repo = self.root / "outside-repo"
        outside_repo.mkdir()
        (self.repo / ".whyloom").symlink_to(outside_repo, target_is_directory=True)
        with self.assertRaisesRegex(WhyloomAdapterError, "fora do repositório"):
            build_plan(self.request)

    def test_missing_raw_directory_fails_closed(self) -> None:
        self.raw.rmdir()
        nested_raw = self.repo / "raw"
        nested_raw.mkdir()
        with self.assertRaisesRegex(WhyloomAdapterError, "raw"):
            prepare_sandbox(self.request)
        self.assertTrue(nested_raw.is_dir())

    def test_execution_requires_explicit_authorization(self) -> None:
        called = False
        def runner(argv, cwd, env, timeout):
            nonlocal called
            called = True
            return CliResult(0, b"{}", b"")
        with self.assertRaisesRegex(WhyloomAdapterError, "autorização"):
            execute_local_query(self.request, None, runner)
        self.assertFalse(called)
        self.assertEqual(list(self.raw.iterdir()), [])

    def test_success_writes_only_raw_and_returns_hashes(self) -> None:
        observed = {}
        payload = b'{"context":"synthetic-only"}'
        def runner(argv, cwd, env, timeout):
            observed.update(argv=argv, cwd=cwd, env=env, timeout=timeout)
            return CliResult(0, payload, b"")
        record = execute_local_query(self.request, LOCAL_AUTHORIZATION, runner)
        self.assertEqual(record["local_query_status"], "passed")
        self.assertEqual(record["local_queries_executed"], 1)
        self.assertEqual(record["model_calls_executed"], 0)
        self.assertEqual(record["smoke_runs_executed"], 0)
        self.assertFalse(record["campaign_results_allowed"])
        self.assertFalse(record["retry_attempted"])
        self.assertEqual(record["artifacts"]["response_sha256"], hashlib.sha256(payload).hexdigest())
        self.assertEqual(record["prompt_sha256"], build_plan(self.request)["prompt_sha256"])
        serialized = json.dumps(record, ensure_ascii=False)
        self.assertNotIn("synthetic-only", serialized)
        self.assertNotIn("Antes de investigar um novo relato", serialized)
        self.assertEqual(observed["cwd"], self.repo.resolve())
        self.assertEqual(observed["argv"][1:2], ["context"])
        self.assertIn("--compact", observed["argv"])
        self.assertIn("--json", observed["argv"])
        self.assertEqual(len(list(self.raw.iterdir())), 2)
        self.assertEqual([path for path in self.repo.rglob("*") if path.is_file()], [])

    def test_environment_does_not_inherit_credentials(self) -> None:
        sandbox = prepare_sandbox(self.request)
        with patch.dict(os.environ, {"DATABRICKS_TOKEN": "secret", "HTTP_PROXY": "http://proxy"}, clear=True):
            env = isolated_environment(sandbox)
        self.assertNotIn("DATABRICKS_TOKEN", env)
        self.assertNotIn("HTTP_PROXY", env)
        self.assertEqual(env["HOME"], str(self.home.resolve()))
        self.assertEqual(env["PYTHONNOUSERSITE"], "1")

    def test_timeout_is_terminal_and_has_no_retry(self) -> None:
        calls = 0
        def runner(argv, cwd, env, timeout):
            nonlocal calls
            calls += 1
            raise subprocess.TimeoutExpired(argv, timeout)
        record = execute_local_query(self.request, LOCAL_AUTHORIZATION, runner)
        self.assertEqual(record["local_query_status"], "timeout")
        self.assertEqual(record["return_code"], 124)
        self.assertFalse(record["retry_attempted"])
        self.assertEqual(calls, 1)

    def test_invalid_json_is_failed_not_retried(self) -> None:
        calls = 0
        def runner(argv, cwd, env, timeout):
            nonlocal calls
            calls += 1
            return CliResult(0, b"not-json", b"")
        record = execute_local_query(self.request, LOCAL_AUTHORIZATION, runner)
        self.assertEqual(record["local_query_status"], "failed")
        self.assertFalse(record["json_output_valid"])
        self.assertEqual(calls, 1)

    def test_oversized_output_is_not_persisted(self) -> None:
        request = WhyloomRequest(self.request.case_id, self.root, max_output_bytes=4)
        def runner(argv, cwd, env, timeout):
            return CliResult(0, b"12345", b"")
        with self.assertRaisesRegex(WhyloomAdapterError, "max_output_bytes"):
            execute_local_query(request, LOCAL_AUTHORIZATION, runner)
        self.assertEqual(list(self.raw.iterdir()), [])

    def test_explain_and_path_are_read_only(self) -> None:
        explain = WhyloomRequest(self.request.case_id, self.root, operation="explain", arguments=("app/file.ts",))
        plan = build_plan(explain)
        self.assertNotIn("app/file.ts", json.dumps(plan))
        path = WhyloomRequest(self.request.case_id, self.root, operation="path", arguments=("a", "b"))
        self.assertEqual(build_plan(path)["operation"], "path")

    def test_option_injection_is_rejected(self) -> None:
        request = WhyloomRequest(self.request.case_id, self.root, operation="explain", arguments=("--help",))
        with self.assertRaisesRegex(WhyloomAdapterError, "opção"):
            build_plan(request)

    def test_context_rejects_manual_arguments(self) -> None:
        request = WhyloomRequest(self.request.case_id, self.root, arguments=("texto livre",))
        with self.assertRaisesRegex(WhyloomAdapterError, "argumentos manuais"):
            execute_local_query(request, LOCAL_AUTHORIZATION, lambda *args: CliResult(0, b"{}", b""))


if __name__ == "__main__":
    unittest.main()
