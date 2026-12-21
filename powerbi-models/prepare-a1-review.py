#!/usr/bin/env python3
"""Prepara opções de revisão A1 sem decidir ou consolidar objetos automaticamente."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ANALYSIS = ROOT / "powerbi-models" / "analysis"
QUEUE = ANALYSIS / "fila-decisoes-negocio.json"
MANIFEST = ANALYSIS / "manifest.json"
OUTPUT = ANALYSIS / "fila-decisoes-negocio.md"

REVIEW_SEQUENCE = [
    "MEASURE-018", "MEASURE-019", "TABLE-017", "TABLE-001", "TABLE-007", "PILOT-001",
    "TABLE-002", "TABLE-003", "TABLE-016", "TABLE-014", "TABLE-006", "TABLE-011",
    "TABLE-005", "TABLE-015", "TABLE-012", "TABLE-013", "TABLE-004", "TABLE-008",
    "TABLE-009", "TABLE-010",
]

OPTION_SETS = {
    "conflicting-measure": [
        {
            "id": "keep-separated-explicit-names",
            "label": "Manter variantes separadas com nomes explícitos",
            "whenAppropriate": "Quando as regras representam conceitos ou contextos diferentes.",
            "requiredEvidence": "Definição de negócio, granularidade, contexto de filtro e valores esperados de cada variante.",
        },
        {
            "id": "version-and-migrate-with-deprecation",
            "label": "Criar versão governada e migrar com descontinuação controlada",
            "whenAppropriate": "Quando uma nova definição canônica for aprovada e for necessário preservar histórico.",
            "requiredEvidence": "Owner, versão, prazo, impacto nos relatórios, reconciliação e plano de rollback.",
        },
        {
            "id": "replace-one-after-owner-approval",
            "label": "Substituir uma variante somente após aceite formal",
            "whenAppropriate": "Quando o responsável comprovar que uma definição deve prevalecer nos dois relatórios.",
            "requiredEvidence": "Aceite de domínio, comparação original/destino e registro das divergências resolvidas.",
        },
    ],
    "canonical-candidate": [
        {
            "id": "canonical-after-grain-and-relationship-approval",
            "label": "Aprovar objeto canônico após reconciliação",
            "whenAppropriate": "Quando granularidade, chaves, fontes, relacionamentos e valores forem compatíveis.",
            "requiredEvidence": "Granularidade, chaves, cardinalidade, direção de filtro e reconciliação no mesmo contexto.",
        },
        {
            "id": "core-with-report-extensions",
            "label": "Adotar núcleo comum com extensões por relatório",
            "whenAppropriate": "Quando houver núcleo comum, mas relacionamentos ou atributos específicos.",
            "requiredEvidence": "Lista do núcleo e das extensões, dependências e testes de regressão por relatório.",
        },
        {
            "id": "separate-until-reconciled",
            "label": "Manter modelos separados até concluir a reconciliação",
            "whenAppropriate": "Quando a compatibilidade ainda não estiver comprovada.",
            "requiredEvidence": "Bloqueios, responsáveis e critérios para uma futura consolidação.",
        },
    ],
    "core-extension": [
        {
            "id": "core-with-report-extensions",
            "label": "Adotar núcleo comum com extensões por relatório",
            "whenAppropriate": "Quando o significado compartilhado coexistir com colunas ou relacionamentos específicos.",
            "requiredEvidence": "Núcleo, extensões, granularidade, chaves, relacionamentos e valores reconciliados.",
        },
        {
            "id": "separate-models",
            "label": "Preservar estruturas separadas por relatório",
            "whenAppropriate": "Quando o reuso trouxer risco semântico ou não houver benefício comprovado.",
            "requiredEvidence": "Justificativa de domínio e dependências que devem permanecer isoladas.",
        },
        {
            "id": "canonical-single-model",
            "label": "Unificar em um único objeto governado",
            "whenAppropriate": "Somente quando todas as ocorrências forem semanticamente equivalentes.",
            "requiredEvidence": "Compatibilidade completa, aceite de domínio e homologação de valores e interações.",
        },
    ],
    "technical-hidden": [
        {
            "id": "preserve-technical-per-report",
            "label": "Preservar a estrutura técnica por relatório",
            "whenAppropriate": "Quando dependências ou resultados ainda exigirem a tabela técnica.",
            "requiredEvidence": "Dependências, interações e comprovação de que ela não será exposta como dimensão de negócio.",
        },
        {
            "id": "replace-with-governed-calendar-after-equivalence",
            "label": "Substituir pelo calendário governado após equivalência",
            "whenAppropriate": "Quando todas as dependências puderem usar o calendário comum sem alterar resultados.",
            "requiredEvidence": "Mapa de dependências, relacionamentos, valores e interações antes/depois.",
        },
        {
            "id": "exclude-from-business-layer",
            "label": "Excluir da camada semântica de negócio, preservando dependências necessárias",
            "whenAppropriate": "Quando a tabela for somente técnica e não precisar aparecer ao usuário.",
            "requiredEvidence": "Confirmação de uso técnico e ausência de perda funcional.",
        },
    ],
    "measure-container": [
        {
            "id": "reconcile-measure-by-measure",
            "label": "Reconciliar medida por medida",
            "whenAppropriate": "Quando o contêiner reunir regras diferentes que não formam uma dimensão.",
            "requiredEvidence": "Catálogo de medidas, dependências, formatos, granularidade e owners.",
        },
        {
            "id": "separate-measure-containers-by-report",
            "label": "Manter contêineres separados por relatório",
            "whenAppropriate": "Quando as regras forem específicas de cada contexto.",
            "requiredEvidence": "Classificação das medidas e ausência de compartilhamento implícito.",
        },
        {
            "id": "versioned-shared-measure-catalog",
            "label": "Criar catálogo compartilhado e versionado somente para medidas aprovadas",
            "whenAppropriate": "Quando houver medidas reutilizáveis já reconciliadas.",
            "requiredEvidence": "Decisões por medida, versões, testes e plano de descontinuação.",
        },
    ],
    "parameter": [
        {
            "id": "preserve-per-report",
            "label": "Preservar parâmetros por relatório",
            "whenAppropriate": "Quando comportamento, campos ou interações dependerem do contexto local.",
            "requiredEvidence": "Dependências, visuais afetados e testes das interações.",
        },
        {
            "id": "shared-definition-with-local-behavior",
            "label": "Compartilhar definição e preservar comportamento local",
            "whenAppropriate": "Quando a estrutura for comum, mas o uso variar por relatório.",
            "requiredEvidence": "Contrato comum, comportamento local e homologação das interações.",
        },
        {
            "id": "replace-after-interaction-equivalence",
            "label": "Substituir por componente governado após equivalência",
            "whenAppropriate": "Quando um componente comum reproduzir todo o comportamento necessário.",
            "requiredEvidence": "Matriz de interações, valores e regressão nos relatórios afetados.",
        },
    ],
}


def option_set_for(decision: dict) -> str:
    object_name = decision["object"]
    classification = decision["observed_classification"]
    if decision["object_type"] == "measure":
        return "conflicting-measure"
    if classification == "technical-hidden":
        return "technical-hidden"
    if classification == "measure-container-not-a-canonical-dimension":
        return "measure-container"
    if object_name.startswith("Parâmetro"):
        return "parameter"
    if classification == "canonical-candidate-with-relationship-or-measure-review":
        return "canonical-candidate"
    return "core-extension"


def main() -> None:
    queue = json.loads(QUEUE.read_text(encoding="utf-8"))
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    decisions = queue["decisions"]
    assert len(decisions) == 20
    assert {item["id"] for item in decisions} == set(REVIEW_SEQUENCE)
    assert all(item["decision"] is None and item["status"].startswith("pending-") for item in decisions)

    pilot = next(item for item in decisions if item["id"] == "PILOT-001")
    clients = next(item for item in manifest["reports"] if item["fileName"] == "RELATORIO-A.pbit")
    pilot_options = []
    for page in sorted(clients["pages"], key=lambda item: item["ordinal"]):
        pilot_options.append({
            "id": f"page-ordinal-{page['ordinal']}",
            "label": f"Avaliar a página {page['name']} como fatia vertical",
            "whenAppropriate": f"A página contém {page['visuals']} visuais na extração estrutural; prioridade de negócio e dependências precisam ser confirmadas.",
            "requiredEvidence": "Indicadores, filtros, identidades, interações, dados governados e exclusões aprovados para a página.",
        })
    options_by_set = dict(OPTION_SETS)
    options_by_set["pilot-page"] = pilot_options
    selected_options = {item["id"]: item.get("selectedOption") for item in decisions}
    direction_selection = queue.get("reviewPreparation", {}).get("directionSelection")

    order = {decision_id: index + 1 for index, decision_id in enumerate(REVIEW_SEQUENCE)}
    for decision in decisions:
        decision["reviewOrder"] = order[decision["id"]]
        decision["optionSet"] = "pilot-page" if decision["id"] == "PILOT-001" else option_set_for(decision)
        selected_option = selected_options[decision["id"]]
        valid_options = {option["id"] for option in options_by_set[decision["optionSet"]]}
        assert selected_option is None or selected_option in valid_options
        decision["selectedOption"] = selected_option
    decisions.sort(key=lambda item: item["reviewOrder"])
    selected_option_count = sum(item["selectedOption"] is not None for item in decisions)

    queue["reviewPreparation"] = {
        "status": "ready-for-human-review",
        "automaticRecommendation": False,
        "selectedOptions": selected_option_count,
        "reviewSequence": REVIEW_SEQUENCE,
        "instructions": [
            "Registrar uma opção por decisão somente pelo responsável indicado.",
            "Não usar menor contagem estrutural como substituto da prioridade de negócio.",
            "Manter decisão=null até que o aceite e as evidências exigidas existam.",
            "Nenhuma opção autoriza consolidação, migração, consulta online ou deploy por si só.",
        ],
    }
    if direction_selection is not None:
        assert selected_option_count == 20
        assert direction_selection["businessDecisionsApproved"] == 0
        assert direction_selection["businessDecisionsPending"] == 20
        queue["reviewPreparation"]["directionSelection"] = direction_selection
    queue["optionSets"] = options_by_set

    QUEUE.write_text(json.dumps(queue, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    lines = [
        "# Fila de decisões de negócio — revisão A1",
        "",
        "**Estado:** pronto para revisão humana; 20 decisões continuam pendentes. Nenhuma consolidação foi aprovada automaticamente.",
        "",
        f"Foram preparadas opções para 17 tabelas, duas medidas divergentes e o recorte do piloto. Há {selected_option_count} direções selecionadas; uma opção escolhida não conclui a decisão sem as evidências exigidas e o aceite do responsável.",
        "",
        "## Como conduzir a revisão",
        "",
        "1. Revisar primeiro as medidas bloqueantes, a fato de propostas, o calendário e o contêiner de indicadores.",
        "2. Escolher a página piloto por valor de negócio e viabilidade comprovada, não apenas pela contagem de visuais.",
        "3. Registrar `selectedOption` após a escolha humana e manter `decision=null` até que as evidências exigidas sejam aceitas.",
        "4. Manter objetos separados sempre que granularidade, relacionamentos ou significado não estiverem reconciliados.",
        "5. Não interpretar uma opção escolhida como autorização de nuvem, aquisição online, modelo ou deploy.",
        "",
        "## Ordem sugerida de revisão",
        "",
        "| Ordem | ID | Objeto | Prioridade | Responsável |",
        "|---:|---|---|---|---|",
    ]
    for decision in decisions:
        lines.append(
            f"| {decision['reviewOrder']} | {decision['id']} | {decision['object']} | {decision['priority']} | `{decision['status']}` |"
        )
    lines.extend(["", "## Decisões e opções", ""])
    for decision in decisions:
        lines.extend([
            f"### {decision['reviewOrder']:02d}. {decision['id']} — {decision['object']}",
            "",
            f"- **Classificação observada:** `{decision['observed_classification']}`",
            f"- **Decisão necessária:** {decision['required_decision']}",
            f"- **Estado:** `{decision['status']}`; `decision={json.dumps(decision['decision'], ensure_ascii=False)}`; `selectedOption={json.dumps(decision['selectedOption'], ensure_ascii=False)}`.",
            "- **Opções para análise:**",
            "",
        ])
        for option in options_by_set[decision["optionSet"]]:
            lines.extend([
                f"#### `{option['id']}` — {option['label']}",
                "",
                f"- **Quando cabe:** {option['whenAppropriate']}",
                f"- **Evidência obrigatória:** {option['requiredEvidence']}",
                "",
            ])
    OUTPUT.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")
    print(json.dumps({
        "ok": True,
        "reviewStatus": queue["reviewPreparation"]["status"],
        "decisionsPending": len(decisions),
        "optionSets": len(options_by_set),
        "selectedOptions": selected_option_count,
        "automaticRecommendation": False,
        "pilotPages": [page["name"] for page in clients["pages"]],
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
