#!/usr/bin/env python3
"""Regressões sintéticas do verificador G03, sem candidatos ou modelos."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from verify_g03 import acceptance_evidence, diagnostic_summary, graph_evidence, memory_record_evidence, source_snapshot


class G03SourceTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory(prefix="g03-source-")
        self.repo = Path(self.temporary.name)
        (self.repo / "app").mkdir()
        (self.repo / "app/code.ts").write_text("const value = 1;", encoding="utf-8")

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def test_snapshot_excludes_only_declared_artifacts(self) -> None:
        before = source_snapshot(self.repo)
        (self.repo / "graphify-out").mkdir()
        (self.repo / "graphify-out/graph.json").write_text("{}", encoding="utf-8")
        (self.repo / ".whyloom").mkdir()
        (self.repo / ".whyloom/record.md").write_text("memória", encoding="utf-8")
        (self.repo / "whyloom.yaml").write_text("version: 1", encoding="utf-8")
        (self.repo / ".gitignore").write_text("graphify-out/", encoding="utf-8")
        self.assertEqual(source_snapshot(self.repo), before)
        (self.repo / "app/code.ts").write_text("const value = 2;", encoding="utf-8")
        self.assertNotEqual(source_snapshot(self.repo), before)


class G03GraphTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory(prefix="g03-graph-")
        self.repo = Path(self.temporary.name)
        self.output = self.repo / "graphify-out"
        self.output.mkdir()
        (self.output / ".graphify_build.json").write_text('{"code_only": true}', encoding="utf-8")

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def write_graph(self, origin: str) -> None:
        graph = {
            "nodes": [{"id": "n1", "_origin": origin}],
            "edges": [{"source": "n1", "target": "n1"}],
        }
        (self.output / "graph.json").write_text(json.dumps(graph), encoding="utf-8")

    def test_code_only_ast_graph_passes(self) -> None:
        self.write_graph("ast")
        evidence = graph_evidence(self.repo)
        self.assertTrue(evidence["passed"])
        self.assertEqual(evidence["node_count"], 1)
        self.assertEqual(evidence["edge_count"], 1)

    def write_external_stub_graph(self, *, relation: str | None = "imports", origin: str | None = None) -> None:
        external = {
            "id": "ref_dependency",
            "label": "ref_dependency",
            "type": "external",
            "external": True,
            "file_type": "concept",
            "source_file": "",
        }
        if origin is not None:
            external["_origin"] = origin
        graph = {
            "nodes": [{"id": "n1", "_origin": "ast"}, external],
            "edges": [{"source": "n1", "target": "ref_dependency", "relation": relation}],
        }
        (self.output / "graph.json").write_text(json.dumps(graph), encoding="utf-8")

    def test_non_ast_node_fails(self) -> None:
        self.write_graph("llm")
        self.assertFalse(graph_evidence(self.repo)["passed"])

    def test_referenced_external_import_stub_passes(self) -> None:
        self.write_external_stub_graph()
        evidence = graph_evidence(self.repo)
        self.assertTrue(evidence["passed"])
        self.assertEqual(evidence["ast_node_count"], 1)
        self.assertEqual(evidence["external_import_stub_count"], 1)

    def test_unreferenced_external_stub_fails(self) -> None:
        self.write_external_stub_graph(relation="calls")
        evidence = graph_evidence(self.repo)
        self.assertFalse(evidence["passed"])
        self.assertEqual(evidence["unreferenced_external_stub_count"], 1)

    def test_semantic_origin_cannot_disguise_itself_as_external_stub(self) -> None:
        self.write_external_stub_graph(origin="semantic")
        evidence = graph_evidence(self.repo)
        self.assertFalse(evidence["passed"])
        self.assertEqual(evidence["invalid_non_ast_node_count"], 1)


class G03MemoryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory(prefix="g03-memory-")
        self.path = Path(self.temporary.name) / "PBI-003.md"

    def tearDown(self) -> None:
        self.temporary.cleanup()

    def write_record(self, status: str, verification: str) -> None:
        self.path.write_text(f"---\nid: PBI-003\nstatus: {status}\n{verification}---\n", encoding="utf-8")

    def test_human_verified_stable_record_passes_as_approved(self) -> None:
        self.write_record("stable", 'verified:\n  - by: human:owner\n    at: "2026-12-19"\n')
        evidence = memory_record_evidence(self.path)
        self.assertTrue(evidence["passed"])
        self.assertTrue(evidence["human_approved"])
        other = self.path.parent / "other.md"
        other.write_text(self.path.read_text(encoding="utf-8").replace("human:owner", "human:reviewer").replace("2026-12-19", "2026-12-20"), encoding="utf-8")
        self.assertEqual(evidence["content_sha256_without_verification"], memory_record_evidence(other)["content_sha256_without_verification"])

    def test_stable_record_without_human_verification_fails(self) -> None:
        self.write_record("stable", "verified: []\n")
        self.assertFalse(memory_record_evidence(self.path)["passed"])

    def test_draft_with_human_verification_fails(self) -> None:
        self.write_record("draft", 'verified:\n  - by: human:owner\n    at: "2026-12-19"\n')
        self.assertFalse(memory_record_evidence(self.path)["passed"])

    def test_process_verification_does_not_count_as_human(self) -> None:
        self.write_record("stable", 'verified:\n  - by: process:bootstrap\n    at: "2026-12-19"\n')
        self.assertFalse(memory_record_evidence(self.path)["passed"])

    def test_empty_list_with_appended_human_entry_fails(self) -> None:
        self.write_record("stable", 'verified: []\n  - by: human:owner\n    at: "2026-12-19"\n')
        self.assertFalse(memory_record_evidence(self.path)["passed"])

    def test_acceptance_requires_all_ids_and_reindex(self) -> None:
        path = self.path.parent / "accept.json"
        path.write_text(json.dumps({"accepted": ["PBI-003", "PBI-005", "SETUP-001"], "accepted_count": 3, "skipped": [], "reindexed": True}), encoding="utf-8")
        self.assertTrue(acceptance_evidence(path)["passed"])

    def test_incomplete_acceptance_fails(self) -> None:
        path = self.path.parent / "accept.json"
        path.write_text(json.dumps({"accepted": ["PBI-003", "PBI-005"], "accepted_count": 2, "skipped": [{"id": "SETUP-001"}], "reindexed": True}), encoding="utf-8")
        self.assertFalse(acceptance_evidence(path)["passed"])

    def test_diagnostics_keep_codes_not_raw_messages(self) -> None:
        summary = diagnostic_summary([
            {"code": "LANG002", "severity": "warning", "message": "raw source path"},
            {"code": "REC001", "severity": "error", "message": "raw record"},
        ])
        self.assertEqual(summary["warning_codes"], {"LANG002": 1})
        self.assertEqual(summary["error_codes"], {"REC001": 1})
        self.assertNotIn("raw source path", json.dumps(summary))


if __name__ == "__main__":
    unittest.main()
