# TODO — continuação por outra LLM

**Atualizado em:** 23 de dezembro de 2026

**Base de referência:** `main` em `06dc7e2`, com os gates de ambiente integrados pelo PR **#10**; frente atual no PR **#11**, branch `ci/powerbi-windows-env01`, commit `4a5216e`

## 1. Leitura obrigatória, nesta ordem

1. `AGENTS.md` — segurança, Git e regras do projeto.
2. Este TODO — próximo incremento e limites.
3. `docs/PLANO-EVOLUCAO-VERSAO-MADURA.md` — prioridades e gates atuais.
4. Para Power BI as Code: `docs/PLANO-POWERBI-AS-CODE-HANDOFF.md` e `docs/ROTEIRO-VALIDACAO-EXTERNA.md`.
5. Para aceites: `docs/ACEITE-FUNCIONAL-GOVERNANCA.md` e ADRs relacionados.
6. `docs/ESPECIFICACAO-RECONSTRUCAO.md` — arquitetura e histórico técnico.

O código é a fonte definitiva. Documentos antigos preservam histórico; não reutilize contagens, deployments ou estados antigos como evidência do commit atual.

## 2. Baseline confirmada

- PRs #1 a #10 mesclados; branches de trabalho integradas encerradas.
- Regressão da `main` após o P0 Power BI as Code: **206/206 testes**, 34 registros válidos, lint e build aprovados, `npm audit` com zero vulnerabilidades conhecidas.
- PR **#11**, branch `ci/powerbi-windows-env01`, commit `4a5216e`: ENV-01 `passed` em runner Windows do GitHub Actions no run `51461070692`, com **216/216 testes**, nenhum pulado, lint, build, auditoria com zero vulnerabilidades conhecidas e P0 sintético aprovados, sem MCP ou Desktop. A primeira execução (`51435811161`) falhou com 213/216 por premissas do harness, corrigidas sem alterar o produto (CI-002).
- PR **#10** mesclado em `06dc7e2`, branch `chore/powerbi-environment-gates`: **215/215 testes**, 34 registros válidos, lint, build e auditoria com zero vulnerabilidades conhecidas no macOS e no Docker Linux/arm64; seleção de cenário validada e P0 aprovado em ENV-03 e ENV-09.
- PR **#9** mesclado em `651a06b`: **212/212 testes**, lint, build e auditoria aprovados; aceite Chrome do fluxo guiado em 1440/375 px sem overflow ou erros de console/HTTP. Os workflows `Validar aplicativo` e `Validar experimento Graph Engine` passaram na `main` nos runs `51407570089` e `51407570038`. Não houve deploy nem teste de usabilidade com pessoas.
- PR **#8** mesclado em `7603d67`; check `testar` aprovado no PR e workflow `Validar aplicativo` aprovado na `main` no run `51402110608`.
- Não há deploy, provisionamento, MCP, campanha ou aceite multiusuário real associado a esta baseline. A escrita Power BI ocorreu somente em cópias da fixture sintética local, sem Desktop, execução DAX ou relatórios reais.

## 3. P0 PBIP as Code sintético — integrado

**Estado:** `merged` no PR #8 / `7603d67`; `validated-local` em ENV-03/macOS, sem MCP/Desktop

**Objetivo concluído nesta fatia:** adicionar uma medida e um cartão em uma cópia de fixture PBIP, sem MCP, sem Desktop e sem relatórios reais. Também foi coberta atualização de expressão de medida original em linha única.

- [x] Revisar o handoff Power BI e confirmar working tree limpo antes da alteração.
- [x] Criar fixture PBIP mínima, integralmente sintética e revisada para Git.
- [x] Validar ponteiros PBIP/PBIR/PBISM, `version.json` e referência semântica do cartão no preflight.
- [x] Criar contrato `PowerBIChangeSet` com baseline/fingerprint e validação.
- [x] Implementar escrita cirúrgica TMDL/PBIR somente em cópia local.
- [x] Cobrir leitura de retorno, diff, hashes, idempotência e rollback.
- [x] Cobrir fingerprint incorreto, duplicação, página ausente e path traversal sem escrita.
- [x] Rodar testes focados; depois `npm test`, `npm run lint`, `npm run build` e `npm audit` em `app/`.
- [x] Publicar evidência sintética em `docs/POWERBI-AS-CODE-EVIDENCIAS.md`, sem fingir execução DAX.
- [x] Atualizar este TODO e os planos antes do PR.
- [x] Revisar diff/credenciais e obter autorização explícita para commit/push e PR.

**Aceite local alcançado:** uma medida e um cartão adicionados, origem inalterada, nenhum arquivo fora do escopo modificado e regressões verdes. O comando é `cd app && npm run test:powerbi:as-code`; as evidências locais ficam em `artifacts/powerbi-as-code/`.

**Ainda não faz parte do aceite:** abertura no Desktop, execução DAX, números, aparência, RLS, Windows, MCP, PBI-A/B/C/D e recriação completa de dashboards. A atualização de TMDL original multilinha permanece bloqueada.

## 3.1 Fluxo guiado Power BI — validado localmente

**Estado:** `merged` no PR **#9** / `651a06b`; `validated-local`, sem deploy

- [x] Dividir acesso, estratégia, escopo, aprimoramentos condicionais, layout, simulação e revisão.
- [x] Bloquear etapas futuras, permitir retorno e exigir confirmação antes de gerar.
- [x] Baixar/retomar rascunho JSON com validação de baseline/fingerprint, referências e aprimoramentos.
- [x] Registrar que o rascunho contém escolhas e DAX, não relatório ou dados, e exige local autorizado.
- [x] Validar geração sintética, navegação, responsividade e console/rede no Chrome com fixture local.
- [ ] Executar teste de usabilidade com pessoas não técnicas e registrar achados; não presumir esse aceite pelo teste automatizado.

Comando com servidor local ativo: `cd app && npm run test:powerbi:guided:chrome`. Evidência local: `artifacts/guided-powerbi-validation-eWKPPb/evidence.json`. O aceite não altera o status `planned-not-written` da interface nem executa Desktop, DAX real ou RLS. O roteiro do aceite humano está em `docs/ROTEIRO-VALIDACAO-EXTERNA.md`.

## 4. Escopo obrigatório do piloto ponta a ponta

O piloto não será considerado concluído como assessment, plano ou simulação. O escopo aprovado precisa executar e evidenciar este ciclo:

```text
Power BI original + fontes governadas
→ análise e baseline
→ recriação/atualização em uma nova cópia PBIP/Power BI
→ acréscimo de dados, indicadores e gráficos aprovados
→ reconstrução dos visuais suportados em React e HTML
→ reconciliação independente origem × Power BI × React/HTML
→ aceite humano, rastreabilidade e rollback
```

- [ ] Preservar o original e gerar **outro relatório Power BI**, nunca uma regravação binária do PBIX/PBIT original.
- [ ] Recriar o escopo suportado e acrescentar fontes/tabelas/colunas/medidas e visuais aprovados, com diff e análise de impacto.
- [ ] Gerar React e HTML dos mesmos indicadores/páginas suportados, usando dados governados da origem; números sintéticos não contam para este aceite.
- [ ] Comparar indicadores preservados entre original, novo Power BI e React/HTML no mesmo filtro, período, moeda, granularidade e identidade.
- [ ] Validar indicadores e dados novos contra consultas/evidências independentes da fonte, sem copiar o resultado produzido pelo próprio destino.
- [ ] Homologar estrutura, valores, visuais, interações, refresh, RLS/OLS e desempenho no escopo escolhido; ausências ficam `pending`/`blocked`.
- [ ] Registrar baseline, changeset, hashes, lineage, screenshots locais sanitizadas, aprovação e rollback sem publicar dados empresariais.

**Gate único de conclusão:** `approved-scope` somente quando as três representações aplicáveis estiverem reconciliadas e todas as divergências tiverem sido corrigidas ou formalmente excluídas do escopo. O cartão P0 atual, o gêmeo sintético e a reconciliação por JSON manual não fecham este piloto.

## 5. Fila posterior — não começar junto com NEXT-01

| Item | Estado | Condição |
|---|---|---|
| Windows sem MCP | `passed` estrutural | ENV-01: 216/216 testes, lint, build, auditoria e P0 aprovados em runner GitHub Actions; não substitui Desktop nem máquina corporativa |
| Docker Linux/arm64 | `passed` estrutural | ENV-09: 215/215 testes, lint, build, auditoria e P0 aprovados; não substitui Windows/Desktop |
| Windows + Desktop | `passed` sintético | ENV-06 no Desktop 2.161.851.0: atualização, DAX, números e visuais; não cobre relatórios reais, RLS nem desempenho |
| App em contêiner | `validated-local` | `app/Dockerfile`, destinos `local` e `producao`, testados em Linux x86_64; Docker Desktop do macOS e deploy continuam `not-run` |
| Expansão de modelo/dados/visuais | `validated-local` estrutural | Barras, colunas, linhas, tabela, matriz, segmentação, tabela nova, coluna calculada e relacionamento; aprovado também no Desktop com dados sintéticos |
| Recriar a partir só do PBIX | `validated-local` | Projeto PBIP com modelo, layout, filtros, tema e interações do original; réplica fictícia idêntica ao original no Desktop 2.161.851.0. Falta repetir com relatório real autorizado |
| Homologar valores por código no Windows | `passed` sintético | 11 visuais iguais no Desktop 2.161.851.0; diferença proposital só foi testada fora do Windows. Falta relatório real autorizado |
| Criar filtros, temas e interações novos por código | `not-run` | A réplica copia os existentes; o escritor ainda não cria novos |
| Fluxo guiado e retomada por JSON | `validated-local` | Gates, rascunho e responsividade aprovados; teste com pessoas não técnicas e persistência governada continuam `not-run` |
| Piloto origem × Power BI × React/HTML | `not-run` | Escopo da seção 4 com dados reais governados e reconciliação independente |
| MCP local/hospedado e MCP bloqueado | `not-run` | Cenário isolado, versão/EULA revisadas |
| Matriz real P1 | `not-run`/`blocked` por caso | Candidato e ambiente autorizados |
| GOV-001 real | `validated-local` apenas com simulação | Provedor, duas réplicas e três identidades autorizados |
| PBI-005 real | `validated-local` apenas comparador | Adaptadores independentes autorizados |
| PBI-A/B/C/D | `not-run` | Somente cópias PBIP depois do gate sintético |
| Whyloom G04–C6 | `blocked`/`not-run` | Autorizações de smoke, cleanup e campanha |
| Arquivos acima de 100 MB | `not-run` | Spike separado de arquitetura local/streaming |

## 6. Regras de parada e handoff

- Não abrir segunda frente antes de deixar a atual compilando, testada e commitada ou explicitamente bloqueada.
- Não tocar em PBIX/PBIT/PBIP reais, dados empresariais, MCP, nuvem, permissões ou deploy sem autorização específica.
- Não transformar teste simulado em aceite real nem `not-run` em sucesso.
- Se faltar contexto/tokens: salvar um diff pequeno e coerente, atualizar este TODO com o último commit e o próximo comando, e parar.
- Commit/push somente quando solicitado; PR para `main`, sem merge automático fora da autorização do proprietário.

## 7. Prompt curto para a próxima LLM

> Leia `AGENTS.md`, `TODO.md`, `docs/POWERBI-AS-CODE-EVIDENCIAS.md` e `docs/ROTEIRO-VALIDACAO-EXTERNA.md`. O P0 ENV-03 está integrado na `main` pelo PR #8 e o fluxo guiado pelo PR #9/`651a06b`, com CI verde; não os reescreva. O PR #10/`06dc7e2` integrou seleção de cenário, roteiros externos e ENV-09/Docker Linux/arm64. O PR #11, branch `ci/powerbi-windows-env01`, acrescenta o workflow Windows e aprovou ENV-01 com 216 testes; confira a CI e obtenha autorização antes de merge. Teste de usabilidade com pessoas continua pendente. O próximo gate técnico é ENV-06 Windows + Desktop; Docker e o runner Windows não o substituem. O piloto final exige novo Power BI + React/HTML reconciliados com a origem conforme a seção 4. Não use relatórios reais, MCP, nuvem ou deploy sem autorização específica.
