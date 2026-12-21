#!/usr/bin/env python3
"""Testes do bootstrap G01 com exportador sintético, sem Git, rede ou modelos."""

from __future__ import annotations

import json
import shutil
import tempfile
import unittest
from pathlib import Path

from bootstrap import (
    BootstrapError,
    SandboxDivergence,
    assert_file_policy,
    create_sandboxes,
    dry_run,
    hash_tree,
    load_and_validate,
    load_json,
    sensitive_file_reason,
    status,
)
from smoke import PILOT


class BootstrapTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.temporary = tempfile.TemporaryDirectory(prefix="bootstrap-test-")
        base = Path(cls.temporary.name)
        cls.pilot = base / "experimentos/graphify-vs-whyloom"
        cls.repo = base / "repo"
        shutil.copytree(PILOT, cls.pilot, ignore=shutil.ignore_patterns(".sandboxes", "__pycache__", "*.pyc"))
        (cls.repo / "melhoria-continua").mkdir(parents=True)
        for name in ["README.md", "registros.json"]:
            shutil.copy2(PILOT.parents[1] / "melhoria-continua" / name, cls.repo / "melhoria-continua" / name)

        def fake_export(_repo: Path, commit: str, destination: Path) -> None:
            assert len(commit) == 40
            destination.mkdir(parents=True)
            (destination / "app").mkdir()
            (destination / "app/README.md").write_text("baseline sintético\n", encoding="utf-8")
            (destination / "app/.env.example").write_text("EXAMPLE_ONLY=true\n", encoding="utf-8")

        cls.exporter = fake_export
        cls.created = create_sandboxes(cls.pilot, cls.repo, exporter=fake_export)
        cls.root = cls.pilot / ".sandboxes"

    @classmethod
    def tearDownClass(cls) -> None:
        cls.temporary.cleanup()

    def test_nine_sandboxes_are_isolated_and_complete(self) -> None:
        self.assertEqual(self.created["sandbox_count"], 9)
        self.assertEqual(self.created["operation"], {"created": 9, "unchanged": 0})
        manifests = sorted(self.root.glob("SMOKE-*/manifest.json"))
        self.assertEqual(len(manifests), 9)
        self.assertEqual(len({path.parent for path in manifests}), 9)
        for path in manifests:
            manifest = load_json(path)
            self.assertEqual(manifest["status"], "G01-created")
            self.assertEqual(manifest["source_tree_sha256"], hash_tree(path.parent))
            for directory in ["repo", "home", "cache", "raw"]:
                self.assertTrue((path.parent / directory).is_dir())
            self.assertFalse((path.parent / "repo/.git").exists())
            self.assertTrue((path.parent / "repo/app/README.md").is_file())
            self.assertTrue((path.parent / "repo/experimentos/graphify-vs-whyloom/scripts/bootstrap.py").is_file())
            self.assertTrue((path.parent / "repo/melhoria-continua/registros.json").is_file())

    def test_bootstrap_is_idempotent_without_overwriting(self) -> None:
        result = create_sandboxes(self.pilot, self.repo, exporter=self.exporter)
        self.assertEqual(result["operation"], {"created": 0, "unchanged": 9})
        self.assertTrue(status(self.pilot, self.repo)["ready_for_G02"])

    def test_divergence_fails_closed_and_preserves_change(self) -> None:
        target = self.root / "SMOKE-COPILOT-BASELINE/repo/app/README.md"
        original = target.read_bytes()
        try:
            target.write_text("mudança posterior proposital\n", encoding="utf-8")
            with self.assertRaises(SandboxDivergence):
                create_sandboxes(self.pilot, self.repo, exporter=self.exporter)
            self.assertEqual(target.read_text(encoding="utf-8"), "mudança posterior proposital\n")
            self.assertFalse(status(self.pilot, self.repo)["ready_for_G02"])
        finally:
            target.write_bytes(original)
        self.assertTrue(status(self.pilot, self.repo)["ready_for_G02"])

    def test_sensitive_file_policy_and_allowed_example(self) -> None:
        self.assertIsNone(sensitive_file_reason(Path("app/.env.example")))
        for name in [".env", ".env.local", "credentials.json", "relatorio.pbix", "modelo.pbit", "lote.zip", "chave.pem"]:
            self.assertIsNotNone(sensitive_file_reason(Path(name)))
        for sandbox in self.root.glob("SMOKE-*"):
            assert_file_policy(sandbox / "repo")
            self.assertFalse((sandbox / "repo/.env").exists())

    def test_sensitive_baseline_is_rejected(self) -> None:
        with tempfile.TemporaryDirectory(prefix="sensitive-baseline-") as temporary:
            root = Path(temporary)
            (root / ".env").write_text("would-be-secret", encoding="utf-8")
            with self.assertRaises(BootstrapError):
                assert_file_policy(root)

    def test_case_id_cannot_escape_sandbox_root(self) -> None:
        smoke_path = self.pilot / "smoke-test.json"
        original = smoke_path.read_bytes()
        try:
            smoke = json.loads(original)
            smoke["cases"][0]["id"] = "../ESCAPE"
            smoke_path.write_text(json.dumps(smoke), encoding="utf-8")
            with self.assertRaises(BootstrapError):
                load_and_validate(self.pilot)
        finally:
            smoke_path.write_bytes(original)

    def test_dry_run_has_no_side_effects(self) -> None:
        aggregate = self.root / "manifest.json"
        before = aggregate.read_bytes()
        result = dry_run(self.pilot, self.repo)
        self.assertEqual(len(result["sandboxes"]), 9)
        self.assertEqual(result["actions_executed"], 0)
        self.assertEqual(aggregate.read_bytes(), before)

    def test_no_installation_login_or_model_execution(self) -> None:
        self.assertEqual(self.created["installations_executed"], 0)
        self.assertEqual(self.created["model_calls_executed"], 0)
        self.assertEqual(self.created["smoke_runs_executed"], 0)
        self.assertFalse(self.created["campaign_results_allowed"])
        self.assertEqual(self.created["gates"]["G02"], "blocked-installation-not-authorized-or-executed")
        self.assertEqual(self.created["gates"]["G06"], "blocked-cleanup-not-authorized-or-executed")

    def test_hash_detects_files_in_runtime_directories(self) -> None:
        sandbox = self.root / "SMOKE-COPILOT-BASELINE"
        before = hash_tree(sandbox)
        target = sandbox / "home/.tool-marker"
        try:
            target.write_text("detectável", encoding="utf-8")
            self.assertNotEqual(hash_tree(sandbox), before)
        finally:
            target.unlink(missing_ok=True)
        self.assertEqual(hash_tree(sandbox), before)


if __name__ == "__main__":
    unittest.main()
