# Simulação no Databricks Free Edition

Este roteiro usa **Databricks Apps com autorização do usuário**. Você faz login pelo navegador; o assistente cuida do CLI, do manifesto e do deploy depois de mostrar um resumo e receber sua confirmação.

> **Estado:** o modo Apps foi publicado e conferido em 17/12/2026 com quatro perguntas reais e uma identidade, conforme o [aceite](ACEITE-FUNCIONAL-GOVERNANCA.md). Cada conta nova precisa do próprio teste: não considere a sua instalação concluída antes de ver um dashboard com dados conhecidos.

## Por que este caminho é diferente

O Free Edition não oferece account console nem APIs de conta. Por isso, este modo **não usa** OAuth App personalizado, account ID ou client secret próprio.

No Databricks Apps, a plataforma gerencia o login e encaminha um token do usuário a cada requisição. O aplicativo solicita somente o escopo `genie`; o token fica em memória e não é salvo em sessão, arquivo, HTML ou log pelo código do projeto.

## 1. Entre no Free Edition

1. Crie ou abra sua conta do Databricks Free Edition pelo navegador.
2. Confirme que consegue acessar o workspace.
3. Copie somente a URL base do workspace, no formato `https://...`. Não copie tokens nem senhas.

O assistente também funciona em outros workspaces com Databricks Apps, mas os limites e recursos disponíveis dependem do plano.

## 2. Prepare uma tabela pequena

Para o primeiro teste, use dados não sensíveis e fáceis de conferir:

1. Crie ou escolha uma tabela gerenciada pelo Unity Catalog.
2. Use poucas colunas, por exemplo: mês, região, receita e meta.
3. Anote o nome completo: `catalogo.esquema.tabela`.
4. Confirme que sua identidade tem acesso de leitura à tabela e a um SQL warehouse serverless disponível.

Não use dados pessoais, confidenciais ou de produção nesta primeira simulação.

## 3. Execute o assistente

Peça ao Copilot ou a um agente de CLI:

```text
Leia AGENTS.md e docs/SIMULACAO-FREE-EDITION.md.
Execute `cd app && npm run setup:apps`.
Deixe o login e o consentimento comigo no navegador.
Não crie ou atualize recursos antes de me mostrar o resumo e obter CRIAR.
Não mostre tokens, segredos ou o conteúdo do .env.
Não faça commit nem push.
```

Se preferir o terminal:

```bash
cd app
npm run setup:apps
```

Durante o processo:

1. Informe a URL do workspace.
2. Faça o login quando o navegador abrir.
3. Escolha um Genie Space/Agent existente, informe seu ID ou peça para criar um.
4. Se criar um, selecione o warehouse e informe a tabela preparada.
5. Confira o resumo: workspace, nome do app, Genie Space e escopo `genie`.
6. Digite **CRIAR** somente se concordar com o deploy.
7. Aceite `npm ci` para validar as dependências, se solicitado.
8. Aguarde a URL final exibida pelo assistente.

O modo Apps não grava `DATABRICKS_APPS_MODE=true` no `.env`, pois isso impediria o uso local sem o proxy do Databricks.

## 4. Abra o app e autorize

1. Abra a URL final no navegador.
2. Entre com sua identidade, se solicitado.
3. Autorize o acesso `genie` ao app.
4. Se a tela informar ausência de autorização, confira no recurso do app se **User authorization → Genie** está habilitado e reabra a URL oficial.

Não existe botão de logout local no modo Apps: o login é gerenciado pela plataforma. Para encerrar completamente a identidade, saia do Databricks pelo mecanismo da plataforma.

## 5. Gere e confira o primeiro dashboard

1. Escreva: **“Mostre a receita e a meta por mês e por região.”**
2. Selecione **Sugerir modelos**.
3. Escolha um dos três formatos e clique em **Gerar dashboard**.
4. Confira a origem **Dados Databricks · Genie**.
5. Compare alguns números com a tabela original.
6. Abra o SQL e verifique se a consulta corresponde ao pedido.
7. Teste uma continuação: **“Agora mostre somente uma região.”**
8. Baixe o HTML interativo e confira gráficos, filtro e pesquisa na tabela.

Se houver erro de permissão, não tente contorná-lo. Revise o acesso ao Genie, warehouse e tabela com o administrador.

## Limites do teste

- O Free Edition possui recursos e limites específicos; consulte a documentação vigente antes de usar.
- Na documentação consultada, o Free Edition prevê um SQL warehouse serverless 2X-Small e até três Apps; os Apps podem parar após 24 horas e exigir reinício manual.
- O HTML exportado é uma cópia offline dos dados exibidos. Ele não atualiza números nem aplica autenticação a quem recebe o arquivo.
- Sessões em memória podem perder o contexto da conversa quando o app reinicia; a identidade continua chegando pelos headers do Apps.
- A simulação só estará validada após deploy, login, pergunta real, conferência dos números e teste de permissões.

## Referências oficiais

- Free Edition: https://docs.databricks.com/aws/en/getting-started/free-edition
- Limitações do Free Edition: https://docs.databricks.com/aws/en/getting-started/free-edition-limitations
- Autenticação e autorização em Databricks Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/auth
- Headers encaminhados: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/http-headers
- Variáveis do runtime: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/system-env
- Recursos de apps em bundles: https://docs.databricks.com/aws/en/dev-tools/bundles/resources
