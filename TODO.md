# TODO — continuação por outra LLM

**Atualizado em:** 23 de dezembro de 2026

**Base de referência:** `main` em `5217282ac4d656c0f0d33eff0db4e722bf33819e`

## 1. Leitura obrigatória, nesta ordem

1. `AGENTS.md` — segurança, Git e regras do projeto.
2. Este TODO — próximo incremento e limites.
3. `docs/PLANO-EVOLUCAO-VERSAO-MADURA.md` — prioridades e gates atuais.
4. Para Power BI as Code: `docs/PLANO-POWERBI-AS-CODE-HANDOFF.md`.
5. Para aceites: `docs/ACEITE-FUNCIONAL-GOVERNANCA.md` e ADRs relacionados.
6. `docs/ESPECIFICACAO-RECONSTRUCAO.md` — arquitetura e histórico técnico.

O código é a fonte definitiva. Documentos antigos preservam histórico; não reutilize contagens, deployments ou estados antigos como evidência do commit atual.

## 2. Baseline confirmada

- PRs #1 a #6 mesclados; branches de trabalho anteriores encerradas.
- Regressão local do hardening: **197/197 testes**, 34 registros válidos, lint e build aprovados, `npm audit` com zero vulnerabilidades conhecidas.
- Checks do PR #5 e workflows de app/experimentos na `main` aprovados.
- Não há deploy, provisionamento, MCP, campanha, escrita Power BI ou aceite multiusuário real associado a esta baseline.

## 3. NEXT-01 — P0 PBIP as Code sintético

**Estado:** `not-run`

**Branch sugerida:** `feat/powerbi-as-code-p0`

**Objetivo:** adicionar uma medida e um cartão em uma cópia de fixture PBIP, sem MCP, sem Desktop e sem relatórios reais.

- [ ] Revisar o handoff Power BI e confirmar working tree limpo.
- [ ] Criar fixture PBIP mínima, integralmente sintética e revisada para Git.
- [ ] Criar contrato `PowerBIChangeSet` com baseline/fingerprint e validação.
- [ ] Implementar escrita cirúrgica TMDL/PBIR somente em cópia local.
- [ ] Cobrir leitura de retorno, diff, hashes, idempotência e rollback.
- [ ] Cobrir fingerprint incorreto, duplicação, página ausente e path traversal sem escrita.
- [ ] Rodar testes focados; depois `npm test`, `npm run lint`, `npm run build` e `npm audit` em `app/`.
- [ ] Publicar evidência sintética com `passed`, `failed`, `blocked` ou `not-run`, sem fingir execução DAX.
- [ ] Atualizar este TODO e os planos antes do PR.

**Aceite:** uma medida e um cartão adicionados, origem inalterada, nenhum arquivo fora do escopo modificado e regressões verdes.

## 4. Fila posterior — não começar junto com NEXT-01

| Item | Estado | Condição |
|---|---|---|
| Windows/macOS sem MCP | `not-run` | Depois do P0 local |
| MCP local/hospedado e MCP bloqueado | `not-run` | Cenário isolado, versão/EULA revisadas |
| Matriz real P1 | `not-run`/`blocked` por caso | Candidato e ambiente autorizados |
| GOV-001 real | `validated-local` apenas com simulação | Provedor, duas réplicas e três identidades autorizados |
| PBI-005 real | `validated-local` apenas comparador | Adaptadores independentes autorizados |
| PBI-A/B/C/D | `not-run` | Somente cópias PBIP depois do gate sintético |
| Whyloom G04–C6 | `blocked`/`not-run` | Autorizações de smoke, cleanup e campanha |
| Arquivos acima de 100 MB | `not-run` | Spike separado de arquitetura local/streaming |

## 5. Regras de parada e handoff

- Não abrir segunda frente antes de deixar a atual compilando, testada e commitada ou explicitamente bloqueada.
- Não tocar em PBIX/PBIT/PBIP reais, dados empresariais, MCP, nuvem, permissões ou deploy sem autorização específica.
- Não transformar teste simulado em aceite real nem `not-run` em sucesso.
- Se faltar contexto/tokens: salvar um diff pequeno e coerente, atualizar este TODO com o último commit e o próximo comando, e parar.
- Commit/push somente quando solicitado; PR para `main`, sem merge automático fora da autorização do proprietário.

## 6. Prompt curto para a próxima LLM

> Leia `AGENTS.md` e `TODO.md`. Execute somente NEXT-01 do handoff Power BI as Code, na branch sugerida, usando fixture sintética e sem MCP/Desktop/relatórios reais. Faça checkpoints pequenos, atualize o TODO e pare antes de qualquer ação externa.
