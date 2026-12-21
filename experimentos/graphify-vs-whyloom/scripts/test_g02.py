#!/usr/bin/env python3
"""Regressões do verificador G02; não instalam nem executam candidatos."""

from __future__ import annotations

import os
import tempfile
import unittest
from pathlib import Path

from verify_g02 import hash_files


@unittest.skipUnless(hasattr(os, "symlink"), "Plataforma sem symlinks")
class G02HashTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory(prefix="g02-hash-")
        self.root = Path(self.temporary.name) / "sandbox"
        (self.root / "repo").mkdir(parents=True)
        (self.root / "cache").mkdir()
        (self.root / "home/venv/bin").mkdir(parents=True)
        (self.root / "repo/app.txt").write_text("código", encoding="utf-8")

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def test_state_manifests_do_not_change_installed_hash(self) -> None:
        before = hash_files(self.root)
        (self.root / "g02-manifest.json").write_text("{}", encoding="utf-8")
        self.assertEqual(hash_files(self.root), before)

    def test_internal_cache_symlink_is_hashed(self) -> None:
        target = self.root / "cache/target.txt"
        target.write_text("cache", encoding="utf-8")
        link = self.root / "cache/link.txt"
        link.symlink_to(target)
        self.assertTrue(hash_files(self.root))
        with self.assertRaises(RuntimeError):
            link.unlink()
            outside = Path(self.temporary.name) / "outside.txt"
            outside.write_text("fora", encoding="utf-8")
            link.symlink_to(outside)
            hash_files(self.root)

    def test_only_venv_python_may_point_to_external_runtime(self) -> None:
        outside = Path(self.temporary.name) / "python-runtime"
        outside.write_text("runtime", encoding="utf-8")
        python_link = self.root / "home/venv/bin/python"
        python_link.symlink_to(outside)
        self.assertTrue(hash_files(self.root))
        other_link = self.root / "home/venv/bin/other"
        other_link.symlink_to(outside)
        with self.assertRaises(RuntimeError):
            hash_files(self.root)

    def test_repo_hash_ignores_runtime_changes(self) -> None:
        before = hash_files(self.root, repo_only=True)
        (self.root / "cache/new.txt").write_text("novo", encoding="utf-8")
        self.assertEqual(hash_files(self.root, repo_only=True), before)


if __name__ == "__main__":
    unittest.main()
