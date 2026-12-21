#!/usr/bin/env python3
"""Valida o pacote sanitizado F0/A1 sem rede, modelos ou alterações externas."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "powerbi-models"
ANALYSIS = PACKAGE / "analysis"


def load(name: str):
    return json.loads((ANALYSIS / name).read_text(encoding="utf-8"))


def main() -> None:
    required_files = {
        "manifest.json",
        "comparacao-modelos.json",
        "matriz-semantica.json",
        "matriz-equivalencia-visuais.json",
        "fila-decisoes-negocio.json",
        "fila-decisoes-negocio.md",
        "plano-versao-madura.md",
        "backlog-versao-madura.json",
        "estado-execucao-local.json",
        "matriz-aceite-multiusuario.json",
        "matriz-suporte-aquisicao.json",
        "g04-checklist.md",
        "g04-readiness.json",
        "g03-resumo-sanitizado.json",
        "regressao-inicial.json",
        "regressao-pos-ux001.json",
        "ux001-html-real.json",
        "ROTEIRO-COMPLETO-VERSAO-MADURA.md",
        "direcoes-a1-recomendadas.json",
        "recorte-piloto-proposto.json",
        "linhagem-uc-proposta.json",
        "desenho-seguranca-destino.json",
        "regressao-contratos-locais.json",
        "regressao-robustez-residual.json",
        "regressao-harness-maduro.json",
    }
    assert required_files <= {path.name for path in ANALYSIS.iterdir() if path.is_file()}

    documents = {path.name: load(path.name) for path in ANALYSIS.glob("*.json")}
    state = documents["estado-execucao-local.json"]
    assert state["versionMatureDone"] is False
    assert state["executionFoundation"]["F0"] == "done"
    assert state["executionFoundation"]["A1Package"] == "prepared-pending-human-decisions"
    assert state["executionFoundation"]["pendingBusinessDecisions"] == 20
    assert state["executionFoundation"]["A1Review"] == "ready-for-human-review"
    assert state["executionFoundation"]["decisionsWithOptions"] == 20
    assert state["executionFoundation"]["decisionOptionSets"] == 7
    assert state["executionFoundation"]["selectedOptions"] == sum(
        item.get("selectedOption") is not None
        for item in documents["fila-decisoes-negocio.json"]["decisions"]
    )
    evidence = state["evidence"]
    assert evidence["applicationTestsPassed"] == 160
    assert evidence["applicationTestsFailed"] == 0
    assert evidence["applicationTestsSource"] == "feat/residual-robustness"
    assert evidence["focusedGovernanceContractTestsPassed"] == 20
    assert evidence["focusedResidualRobustnessTestsPassed"] == 23
    assert evidence["historyRecords"] == 25
    assert evidence["af05Recommendation"] == "validated-local-and-chrome-human-choice-preserved"
    assert evidence["af06FiscalCalendar"] == "open-pending-domain-owner-no-fiscal-rules-invented"
    assert evidence["evidenceV2Contract"] == "validated-local-synthetic-only"
    assert evidence["sessionPolicy"] == "fail-closed-validated-local-external-store-not-implemented"
    local_regression = documents["regressao-contratos-locais.json"]["results"]
    assert local_regression["applicationTests"]["passed"] == 151
    assert local_regression["applicationTests"]["failed"] == 0
    assert local_regression["focusedContractTests"]["passed"] == 20
    residual_regression = documents["regressao-robustez-residual.json"]
    assert residual_regression["results"]["applicationTests"]["passed"] == evidence["applicationTestsPassed"]
    assert residual_regression["results"]["applicationTests"]["failed"] == 0
    assert residual_regression["results"]["focusedTests"]["passed"] == 23
    assert residual_regression["results"]["historyValidation"]["records"] == 23
    assert residual_regression["recommendation"]["humanChoicePreserved"] is True
    assert residual_regression["fiscalCalendar"]["automaticFiscalRulesAdded"] is False
    assert residual_regression["fiscalCalendar"]["status"] == "open-pending-domain-owner"
    assert residual_regression["runtimeLimits"]["testedSourceRows"] == [201, 1001]
    assert residual_regression["chromeAcceptance"]["variants"]["consoleErrors"] == 0
    assert residual_regression["chromeAcceptance"]["variants"]["httpErrors"] == 0
    assert residual_regression["chromeAcceptance"]["presentations"]["consoleErrors"] == 0
    assert residual_regression["chromeAcceptance"]["presentations"]["httpErrors"] == 0
    assert residual_regression["chromeAcceptance"]["screenshotsReviewed"] is True
    assert residual_regression["chromeAcceptance"]["serverLeftRunning"] is False
    assert residual_regression["cloudChangesExecuted"] is False
    assert residual_regression["deployExecuted"] is False
    assert evidence["harnessTestsPassed"] == 116
    assert evidence["harnessTestsPassedAtG03Historical"] == 68
    assert evidence["whyloomAdapterTestsPassed"] == 16
    assert evidence["whyloomLocalAdapterImplemented"] is True
    assert evidence["whyloomLocalQueriesExecuted"] == 0
    assert evidence["whyloomOwnerPreference"] == "preferred-pending-real-validation"
    assert evidence["realHarnessModelAdaptersImplemented"] is False
    assert evidence["harnessSchemaDocuments"] == 6
    assert evidence["harnessSchemaInstances"] == 150
    assert evidence["syntheticCampaignDescriptors"] == 144
    assert evidence["syntheticBlindReviews"] == 144
    assert evidence["campaignRunsExecuted"] == 0
    harness_regression = documents["regressao-harness-maduro.json"]
    assert harness_regression["status"] == "passed-local-engineering-only"
    assert harness_regression["results"]["harnessTests"]["passed"] == 116
    assert harness_regression["results"]["harnessTests"]["failed"] == 0
    assert harness_regression["results"]["jsonSchema"]["schemaDocuments"] == 6
    assert harness_regression["results"]["jsonSchema"]["validatedInstances"] == 150
    assert harness_regression["results"]["campaignSimulation"]["engineeringSimulationPassed"] is True
    assert harness_regression["results"]["campaignSimulation"]["adoptionDecision"] == "pending-human-review-and-real-campaign"
    assert harness_regression["results"]["applicationRegression"]["testsPassed"] == 160
    assert harness_regression["results"]["applicationRegression"]["testsFailed"] == 0
    assert harness_regression["results"]["applicationRegression"]["auditVulnerabilities"] == 0
    assert harness_regression["results"]["historyValidation"]["records"] == 25
    assert harness_regression["results"]["workflowValidation"]["status"] == "passed"
    assert harness_regression["realExecutionReady"] is False
    assert harness_regression["realHarnessModelAdaptersImplemented"] is False
    assert harness_regression["whyloomLocalAdapterImplemented"] is True
    assert harness_regression["whyloomLocalQueriesExecuted"] == 0
    assert harness_regression["ownerPreference"] == {
        "candidate": "whyloom",
        "status": "preferred-pending-real-validation",
        "adoptionApproved": False,
    }
    assert harness_regression["results"]["whyloomLocalAdapter"]["testsPassed"] == 16
    assert harness_regression["results"]["whyloomLocalAdapter"]["localQueriesExecuted"] == 0
    assert harness_regression["modelCallsExecuted"] == 0
    assert harness_regression["smokeRunsExecuted"] == 0
    assert harness_regression["campaignRunsExecuted"] == 0
    assert harness_regression["preservedGates"]["C6"] == "pending-human-blind-review-and-adoption-decision"
    assert evidence["auditVulnerabilities"] == 0
    assert evidence["productDeployment"]["deploymentId"] == "01f1fcd050ae1e6ebf4df5a6866fbb33"
    assert evidence["productDeployment"]["status"] == "published"
    assert evidence["productDeployment"]["connectedAcceptanceIdentities"] == 1
    assert {"UX-001", "UX-002", "UX-003", "DEPLOY-005"} <= set(evidence["publishedHistoryIds"])
    assert evidence["visualVariants"] == 6
    assert evidence["presentationNarratives"] == 5
    assert evidence["pptxGenerated"] is False
    assert evidence["g04ReadyForExecution"] is False
    assert evidence["g04PreflightTestsPassed"] == 9
    assert evidence["g04OperationalManifest"] == "local-ignored-only-versioned-template-remains-blocked"
    assert harness_regression["results"]["g04PreflightIsolation"]["testsPassed"] == 9
    assert harness_regression["results"]["g04PreflightIsolation"]["publicTemplateReadyForExecution"] is False
    assert harness_regression["results"]["g04PreflightIsolation"]["operationalValuesInPublicTemplate"] is False
    assert evidence["modelCallsExecuted"] == 0
    assert evidence["smokeRunsExecuted"] == 0
    assert set(state["notExecuted"]) == {
        "migração", "aquisição online", "OAuth/consentimento", "store externo",
        "identidades reais", "modelos", "smokes", "cleanup", "campanha",
    }

    decisions = documents["fila-decisoes-negocio.json"]["decisions"]
    selected_option_count = sum(item.get("selectedOption") is not None for item in decisions)
    assert len(decisions) == 20
    assert len({item["id"] for item in decisions}) == 20
    assert sum(item["id"].startswith("TABLE-") for item in decisions) == 17
    assert sum(item["id"].startswith("MEASURE-") for item in decisions) == 2
    assert sum(item["id"] == "PILOT-001" for item in decisions) == 1
    assert all(item["status"].startswith("pending-") and item["decision"] is None for item in decisions)
    decision_queue = documents["fila-decisoes-negocio.json"]
    review = decision_queue["reviewPreparation"]
    assert review["status"] == "ready-for-human-review"
    assert review["automaticRecommendation"] is False
    assert review["selectedOptions"] == selected_option_count == 20
    assert review["directionSelection"]["businessDecisionsApproved"] == 0
    assert review["directionSelection"]["businessDecisionsPending"] == 20
    assert all(item["directionStatus"] == "selected-pending-evidence-and-domain-approval" for item in decisions)
    assert len(review["reviewSequence"]) == 20
    assert sorted(item["reviewOrder"] for item in decisions) == list(range(1, 21))
    assert len(decision_queue["optionSets"]) == 7
    assert all(
        item["selectedOption"] is None
        or item["selectedOption"] in {
            option["id"] for option in decision_queue["optionSets"][item["optionSet"]]
        }
        for item in decisions
    )
    assert all(len(decision_queue["optionSets"][item["optionSet"]]) >= 3 for item in decisions)
    review_markdown = (ANALYSIS / "fila-decisoes-negocio.md").read_text(encoding="utf-8")
    assert "## Ordem sugerida de revisão" in review_markdown
    assert sum(line.startswith("### ") for line in review_markdown.splitlines()) == 20

    manifest = documents["manifest.json"]
    assert manifest["containsData"] is False
    assert manifest["reportCount"] == 4
    expected_aliases = {f"RELATORIO-{letter}.pbit" for letter in "ABCD"}
    expected_spec_aliases = {f"relatorio-{letter.lower()}.spec.json" for letter in "ABCD"}
    assert {report["fileName"] for report in manifest["reports"]} == expected_aliases
    assert {report["source"]["fileName"] for report in manifest["reports"]} == expected_aliases
    assert {report["specFile"] for report in manifest["reports"]} == expected_spec_aliases
    assert manifest["totals"] == {
        "pages": 21, "visuals": 1085, "tables": 85, "columns": 574,
        "measures": 254, "relationships": 68, "roles": 0, "filters": 0,
    }
    comparison = documents["comparacao-modelos.json"]
    assert comparison["containsData"] is False
    assert comparison["shared_table_count"] == 17
    assert comparison["shared_measure_count"] == 15
    assert comparison["conflicting_shared_measures"] == 2
    assert sum(comparison["unmapped_visual_types"].values()) == 460

    semantic = documents["matriz-semantica.json"]
    assert semantic["containsData"] is False
    assert semantic["containsRawExpressions"] is False
    assert semantic["summary"]["pending_decisions"] == 20
    assert len(semantic["tables"]) == 17

    directions = documents["direcoes-a1-recomendadas.json"]
    assert directions["selectedOptions"] == 20
    assert directions["approvedBusinessDecisions"] == 0
    assert directions["pendingBusinessDecisions"] == 20
    assert len(directions["decisions"]) == 20
    assert all(item["decision"] is None for item in directions["decisions"])
    pilot = documents["recorte-piloto-proposto.json"]
    assert pilot["recordStatus"] == "proposed-not-approved"
    assert pilot["baselineId"] == "a3fdd0c0353ff3a0"
    assert pilot["page"] == {"ordinal": 0, "name": "Implantação"}
    assert pilot["businessApproval"] is None and pilot["valuesAcquired"] is False
    assert pilot["structuralInventory"]["visuals"] == 55
    assert len(pilot["essentialIndicatorCandidates"]) >= 5

    lineage = documents["linhagem-uc-proposta.json"]
    assert lineage["candidateCount"] == 47 and lineage["verifiedCount"] == 0
    assert lineage["cloudValidationExecuted"] is False
    assert lineage["approvedSharedSemanticCore"] == []
    security = documents["desenho-seguranca-destino.json"]
    assert security["recordStatus"] == "proposed-not-validated"
    assert security["realIdentityTestsExecuted"] is False
    assert len(security["acceptanceCases"]) == 6

    visuals = documents["matriz-equivalencia-visuais.json"]
    assert visuals["containsData"] is False
    assert visuals["summary"]["total_unmapped"] == 460
    assert visuals["summary"]["pending"] == 460
    assert visuals["summary"]["approved"] == 0
    assert len(visuals["items"]) == 460

    acquisition = documents["matriz-suporte-aquisicao.json"]
    assert len(acquisition["capabilities"]) == 18
    assert acquisition["humanDecisionDependencies"]["pendingCount"] == 20
    assert acquisition["realPilotExecutable"] is False
    assert acquisition["noCloudOrModelCallsExecuted"] is True

    multiuser = documents["matriz-aceite-multiusuario.json"]
    assert len(multiuser["cases"]) == 14
    assert multiuser["cloudChangesExecuted"] is False
    assert multiuser["realIdentityTestsExecuted"] is False
    assert len(multiuser["environment"]["requiredIdentities"]) == 3
    assert all(item["realIdentity"] is None for item in multiuser["environment"]["requiredIdentities"])

    backlog = documents["backlog-versao-madura.json"]
    items = {item["id"]: item for item in backlog["items"]}
    assert len(items) == 19
    assert items["B3"]["status"] == "done"
    assert "01f1fcd050ae1e6ebf4df5a6866fbb33" in " ".join(items["B3"]["acceptance"])
    assert not any("não publicado" in text for text in items["B3"]["acceptance"])
    assert items["B1"]["status"] != "done" and items["B2"]["status"] != "done"
    assert items["C0"]["status"] == "done-structural"
    assert "powerbi-models/analysis/regressao-harness-maduro.json" in items["C0"]["evidence"]
    assert items["C6"]["status"] == "blocked-dependency"
    assert items["B4"]["status"] == "blocked-dependency"
    assert "powerbi-models/analysis/regressao-robustez-residual.json" in items["B4"]["evidence"]
    assert any("AF-06 aberto" in text for text in items["B4"]["acceptance"])
    assert items["A1"]["status"] == "blocked-human-decision"
    assert items["A2"]["status"] == "blocked-dependency"
    assert len(items["A2"]["evidence"]) == 3

    readiness = documents["g04-readiness.json"]
    assert readiness["ready_for_execution"] is False
    authorization = readiness["authorization"]
    assert authorization["authorization_text"] is None
    assert all(value is False for key, value in authorization.items() if key != "authorization_text")
    assert all(value == 0 for value in readiness["execution_counters"].values())
    g03 = documents["g03-resumo-sanitizado.json"]
    assert g03["passed"] is True and g03["human_memory_approval"] == "approved"
    assert g03["pilot_check_tests_passed"] == 68 and g03["smoke_plan_cases"] == 9
    assert g03["ready_for_G04"] is False

    assert documents["regressao-pos-ux001.json"]["commands"][0]["tests"] == 111
    plan = (ANALYSIS / "plano-versao-madura.md").read_text(encoding="utf-8")
    assert "**Histórico de execução local" in plan and "111 testes" in plan
    assert "**Estado vigente:**" in plan and "131 testes" in plan

    roadmap = (ANALYSIS / "ROTEIRO-COMPLETO-VERSAO-MADURA.md").read_text(encoding="utf-8")
    decision_ids = [item["id"] for item in decisions]
    gates = [f"{track}{number}" for track, last in (("A", 6), ("B", 4), ("C", 6)) for number in range(last + 1)]
    coverage = [
        "F0 concluído", "Pacote A1 com direções selecionadas", "131 testes", "160 testes", "23 registros", "25 registros", "68 testes", "116 testes", "150 instâncias", "seis contratos JSON Schema",
        "01f1fcd050ae1e6ebf4df5a6866fbb33", "a3fdd0c0353ff3a0", "044b8e7372ba8995",
        "b55d46aa7cee0d7d", "2039607ee829cc4b", "1.085", "254", "460", "248",
        "Números & indicadores", "Storytelling técnico", "Mista", "Diretoria/executiva",
        "Defesa de indicador", "1,5 × IQR", "PPTX", "Teams", "PBIP/TMDL",
        "PBI-005", "GOV-001", "UX-001", "UX-002", "UX-003", "DEPLOY-005", "AF-05", "AF-06",
        "smoke-model-access", "cleanup", "pilot-execution", "144 execuções", "108 execuções obrigatórias",
        "36 repetições", "48 por harness", "duas réplicas", "três identidades", "14 casos",
        "Power BI + Databricks SQL", "AI/BI + metric views", "React + BFF", "transição híbrida",
        "Graphify", "Whyloom", "nenhum", "deploy", "rollback", "coexistência", "approved-scope",
        "200/1.000 linhas", "90 segundos", "180 segundos", "500 kB", "OAuth/OBO",
        "x-forwarded-access-token", "sourceValue", "targetValue", "baselineId", "sourceFingerprint",
    ] + decision_ids + gates
    missing = [token for token in coverage if token not in roadmap]
    assert not missing, f"Cobertura do roteiro ausente: {missing}"
    assert len(coverage) >= 92
    assert roadmap.count("```") % 2 == 0
    assert "- [x] Atualizar `estado-execucao-local.json`" in roadmap
    assert "- [ ] Revisar as 20 decisões" not in roadmap

    prohibited_suffixes = {".pbit", ".pbix", ".pbip", ".zip"}
    assert not [path for path in PACKAGE.rglob("*") if path.is_file() and path.suffix.lower() in prohibited_suffixes]
    assert not list(PACKAGE.rglob("*.spec.json"))
    assert not list(PACKAGE.rglob(".sandboxes"))
    for path in PACKAGE.rglob("*"):
        if not path.is_file() or path.resolve() == Path(__file__).resolve():
            continue
        text = path.read_text(encoding="utf-8")
        assert "/Users/" not in text, path
        assert "-----BEGIN" not in text, path
        assert not re.search(r"dapi[0-9a-f]{16,}", text), path
        assert not re.search(r'"(?:expression|rows|data|sourceValue|targetValue)"\s*:', text), path
        assert "repo/" not in text, path

    print(json.dumps({
        "ok": True,
        "jsonDocuments": len(documents),
        "businessDecisionsPending": len(decisions),
        "decisionOptionSets": len(decision_queue["optionSets"]),
        "selectedOptions": review["selectedOptions"],
        "visualsPending": len(visuals["items"]),
        "acquisitionCapabilities": len(acquisition["capabilities"]),
        "multiuserCases": len(multiuser["cases"]),
        "roadmapCoverageAssertions": len(coverage),
        "applicationTestsPassed": evidence["applicationTestsPassed"],
        "harnessTestsPassed": evidence["harnessTestsPassed"],
        "F0": "done",
        "A1": "prepared-pending-human-decisions",
        "rawModelsOrDataIncluded": False,
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
