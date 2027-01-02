# AGENTS.md — Databricks Text-to-Dashboard

## Objetivo

Manter e executar o fluxo texto livre → escolha de layout → Databricks Genie → React interativo → HTML interativo, com OAuth/OBO e segredos somente no BFF.

Para continuar um trabalho existente, comece por `TODO.md` e `docs/PLANO-EVOLUCAO-VERSAO-MADURA.md`. Para Power BI as Code, leia também `docs/PLANO-POWERBI-AS-CODE-HANDOFF.md`; não use documentos históricos como estado do commit atual.

Para levar um relatório real do Power BI até a entrega, siga `docs/ROTEIRO-COPILOT-ENTREGA.md`, passo a passo. As skills em `.claude/skills/` seguem o mesmo roteiro; comece por `conduzir-entrega`. Se a pessoa autorizou o modo autônomo (`npm run entrega:autorizar`), conduza `npm run entrega:ciclo` até o fim sem perguntar a cada passo. Ao mudar um passo ou um comando, atualize também a skill que o cita.

Antes de revisar o código, leia `docs/DECISOES-REVISOES-EXTERNAS.md`: ele lista apontamentos que já foram conferidos e decididos.

Antes de alterar arquitetura, leia:

- `docs/ESPECIFICACAO-RECONSTRUCAO.md`
- `app/README.md`
- `docs/CONFIGURACAO-ASSISTIDA.md` para setup
- `docs/ENTREGA-E-TEAMS.md` para modalidades de acesso, bot e pacote Teams
- `docs/PLAYBOOK-USUARIO.md` para validar a experiência
- `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md` e `kit-databricks/LEIA-ME.md` para a conversão do Power BI e o kit do trabalho

## Configuração assistida

O usuário prefere que o agente execute a configuração e deixe para ele apenas informações essenciais, confirmações e login pelo navegador.

1. Verifique Node.js 22.12+; exija Databricks CLI somente para provisionamento/deploy assistido que realmente o utilize.
2. Se faltar software, ofereça `npm run setup:no-cli` ou proponha a instalação oficial somente quando necessária e aguarde confirmação.
3. Quando o usuário quiser comparar modalidades, execute `cd app && npm run setup`. O assistente consulta Apps, Genie e warehouses somente para leitura, recomenda um modo, mas permite escolher qualquer um. Listar não comprova permissão de criação; falha significa “não confirmado”.
4. Para ir direto ao Free Edition/Databricks Apps, use `npm run setup:apps`. Não tente account console, APIs de conta nem OAuth App personalizado nesse caminho.
5. Para ir direto ao React+BFF local/externo com OAuth personalizado, use `npm run setup:local`. Para HTML/demonstração sem login ou deploy, use `npm run setup:html`. Para detecção, health check, fallback e abertura automática do navegador sem CLI, use `npm run setup:auto`; o servidor local fica vinculado ao assistente e deve ser encerrado após a validação temporária.
6. Deixe o usuário concluir login e consentimento no navegador nos modos conectados.
7. O assistente pode criar Genie Agent, OAuth App local ou Databricks App somente após apresentar o resumo e receber `CRIAR` do usuário.
8. Execute os testes antes de iniciar o aplicativo.
9. Inicie o modo local com `npm run dev -- --host 127.0.0.1 --port 7100` somente quando solicitado. Se a porta estiver ocupada, o app escolhe outra e ajusta a origem loopback; informe a URL real. Em OAuth real, uma nova porta exige cadastrar seu redirect. No modo Apps, preserve a porta da plataforma e abra a URL retornada pelo deploy.
10. Para Teams, use `npm run teams:setup` somente com BFF externo HTTPS e CLI oficial `teams` previamente verificado/instalado com confirmação. O CLI não é dependência do projeto porque as versões avaliadas introduziram alertas de segurança. O registro exige `CRIAR`; `npm run teams:package` apenas gera o ZIP local. A fase atual é cartão + link autenticado, não geração direta pelo bot, Teams Tab ou anexo HTML.

Não declare conexão real validada apenas porque o `.env` foi criado. Exija login real, pergunta simples, conferência de SQL/números e teste de permissões.

## Regras de segurança

- Nunca imprimir ou colar no chat `.env`, access token, refresh token, client secret ou `SESSION_SECRET`.
- Não executar `databricks auth token` diretamente em saída visível; o assistente já captura o valor em memória.
- Não versionar `.env`, `.env.teams` nem arquivos com credenciais; o manifesto e o ZIP do Teams nunca devem conter client secret ou tokens.
- O webhook `/api/messages` usa o Teams SDK e fica somente no BFF externo; não hospedar o bot atrás do proxy autenticado do Databricks Apps.
- Não vincular identidades Teams/Databricks nem gerar dados reais pelo bot sem OAuth por usuário, armazenamento persistente e revisão específica da fase 2.
- Não criar, atualizar ou excluir recursos na nuvem sem confirmação explícita do usuário para aquela ação.
- Não trocar OAuth/OBO por service principal compartilhado ou PAT para simplificar.
- No Databricks Apps, usar `x-forwarded-access-token` somente na requisição e em memória; nunca persistir esse token na sessão, `.env`, HTML ou logs.
- Não contornar erros de permissão; identificar o administrador/permissão necessária.
- Não executar SQL arbitrário fora do fluxo Genie governado.
- Preservar a confirmação `CRIAR` antes de cada criação de recurso.
- A proteção em `.claude/hooks` bloqueia ou pergunta antes de ações perigosas (`docs/PROTECAO-DOS-AGENTES.md`). Se ela recusar algo, diga à pessoa; não procure outro caminho, e só a desligue a pedido dela.

## Desenvolvimento

Diretório do aplicativo: `app/`.

```bash
npm ci
npm test
npm run lint
npm run build
npm audit
```

Não editar `app/offline-runtime/` manualmente; ele é gerado por `npm run build:offline`. Também não editar `kit-databricks/painel/` nem `INTEGRIDADE.json`: rode `node kit-databricks/fonte/montar.mjs` depois de mudar `app/server`, `homologar.ps1` ou `fonte`.

Ao mudar o comportamento, atualize no mesmo trabalho o guia da área, o playbook, a seção correspondente da especificação e o `CHANGELOG.md`.

Manter os seis IDs de modelos e os contratos de `shared/dashboard.ts` compatíveis. Novos tipos visuais exigem atualização conjunta do contrato, renderizador React, runtime offline e testes.

## Memória de erros e melhoria contínua

Antes de investigar uma falha, consulte `melhoria-continua/README.md` e execute `cd app && npm run history:search -- "<sintoma ou erro>"`. Use os registros como hipóteses priorizadas e confirme o contexto antes de reaplicar uma solução.

Ao corrigir um problema, crie ou atualize seu ID em `melhoria-continua/registros.json` com as quatro fases do duplo diamante, causa raiz, tentativas frustradas, prevenção, evidências e teste de regressão. Reincidência usa o mesmo ID, incrementa `occurrences` e acrescenta a linha do tempo; não crie duplicata nem apague o histórico. A validação do histórico faz parte de `npm test` e `npm run build`.

## Git

Não fazer commit nem push sem pedido explícito. Antes de publicar, conferir `git diff --check`, status e ausência de credenciais.
