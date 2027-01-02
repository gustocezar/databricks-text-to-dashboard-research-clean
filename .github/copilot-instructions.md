# Instruções do projeto para GitHub Copilot

Leia primeiro `AGENTS.md` e `TODO.md`. Consulte `docs/PLANO-EVOLUCAO-VERSAO-MADURA.md` para o estado atual e, para Power BI as Code, `docs/PLANO-POWERBI-AS-CODE-HANDOFF.md`. Para converter um relatório ou mexer no kit, leia `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md` e `kit-databricks/LEIA-ME.md`. A arquitetura e o histórico técnico estão em `docs/ESPECIFICACAO-RECONSTRUCAO.md`; não trate registros históricos como evidência do commit atual.

- Para levar um relatório real até a entrega, use a skill `conduzir-entrega` ou siga `docs/ROTEIRO-COPILOT-ENTREGA.md` na ordem. O próximo passo de cada relatório vem de `npm run powerbi:conferir`, e não da sua avaliação. No modo autônomo, autorizado pela pessoa, ele vem de `npm run entrega:ciclo`, que você repete sem perguntar até ele dizer que está pronto ou que depende dela. Não abra `kit-databricks/entrada` nem `kit-databricks/resultados` sem o responsável dizer que a empresa permite.
- Para comparar modalidades, execute `cd app && npm run setup`: consulte Apps, Genie e warehouses por leitura e recomende, mas deixe todas as opções selecionáveis. Listar não comprova permissão de criação; falha significa “não confirmado”. Use `setup:apps`, `setup:local`, `setup:html` ou `setup:no-cli` para ir direto ao modo escolhido. Sem Databricks CLI, ofereça automaticamente Apps/BFF publicado, OAuth local pronto ou HTML, sem criar recursos nem pedir segredos. Para orquestrar health check, fallback e abertura do navegador, use `setup:auto` e encerre o servidor temporário após o aceite. Siga `docs/CONFIGURACAO-ASSISTIDA.md` e `docs/SIMULACAO-FREE-EDITION.md`.
- No Free Edition, não tente account console, APIs de conta nem criação de OAuth App personalizado; use a autorização de usuário do Databricks Apps com escopo `genie`.
- O usuário fará login e consentimento no navegador. Não peça tokens ou client secret no chat.
- Nunca mostre `.env`, `.env.teams` ou segredos em prompts, respostas, logs ou commits; o pacote Teams contém somente manifesto e ícones.
- Se a porta local estiver ocupada, informe a URL escolhida automaticamente; para OAuth real, cadastre o redirect da nova porta. Não troque a porta fornecida pelo Databricks Apps.
- Para Teams, leia `docs/ENTREGA-E-TEAMS.md`. A fase atual é bot externo + Adaptive Card + link autenticado. Use `npm run teams:setup` somente com HTTPS público e CLI oficial separado previamente verificado; obtenha `CRIAR` antes do registro. Não prometa geração direta, Teams Tab, iframe ou anexo HTML sem implementação e aceite específicos.
- Antes de criar qualquer recurso Databricks, apresente o resumo e obtenha a confirmação explícita `CRIAR` no assistente.
- Preserve OAuth/OBO, BFF e permissões por identidade; não substitua por PAT ou service principal compartilhado.
- Execute `npm test`, `npm run lint` e `npm run build` após alterações no aplicativo.
- Antes de investigar falhas, consulte `melhoria-continua/README.md` e execute `npm run history:search -- "<sintoma>"`. Ao corrigir, atualize o registro existente ou crie um novo com duplo diamante, causa raiz, tentativas frustradas, prevenção, evidência e regressão. Reincidência usa o mesmo ID e conserva a linha do tempo.
- Não afirme que a conexão real foi validada sem evidência de login, consulta e permissões no workspace.
- Não faça commit ou push sem solicitação explícita.
