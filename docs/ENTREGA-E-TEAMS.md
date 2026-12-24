# Entrega de dashboards e integração com Microsoft Teams

Este guia compara as formas de apresentar o resultado e descreve o recorte implementado para o Teams. A regra central é preservar autenticação e permissões no acesso online; o HTML exportado é uma cópia offline, não uma sessão governada.

## 1. Opções de entrega, prós e contras

As modalidades são complementares. A escolha recomendada depende do ambiente, das permissões e da experiência desejada; ela não substitui a escolha do layout visual depois da pergunta.

| Modalidade | Melhor ambiente/necessidade | Prós | Contras e limites |
|---|---|---|---|
| **Genie One oficial — web, desktop ou mobile** | Usuário de negócio que quer perguntar, explorar ativos compartilhados e usar dashboards/apps já disponíveis | Interface oficial simplificada; pesquisa em linguagem natural; fontes citadas; consultas com a identidade e permissões do usuário; não exige manter front-end ou bot próprio | Não usa os seis layouts nem os 14 gráficos deste projeto; personalização e fluxo dependem do produto oficial; não gera o HTML offline deste MVP |
| **Databricks Genie app oficial no Microsoft Teams** | Organização que prioriza perguntas e respostas no Teams com a menor quantidade de código próprio | App oficial do marketplace; DM, canal e grupo; Genie One ou Agent fixado; OBO por usuário e Unity Catalog; fontes e follow-ups; visualizações como imagem; auditoria com `source=teams`; documentos em PDF e tarefas agendadas em cenários documentados | Exige instalação/consentimento de administradores Microsoft e, conforme o caso, configuração de rede/workspace; e-mails Teams e Databricks devem coincidir; o tráfego passa pelo serviço central Databricks em East US 2; não entrega nossa biblioteca de layouts, React customizado ou HTML interativo |
| **React + BFF local** | Desenvolvimento, avaliação individual ou demonstração controlada | Experiência customizada completa; OAuth/OBO; portabilidade entre workspaces; escolha de modelos e exportação HTML | Exige processo local e OAuth App; `localhost` não é link compartilhável; troca de porta pode exigir novo redirect OAuth |
| **React + BFF externo** | Portal analítico próprio, link compartilhável e bot customizado do Teams | Experiência React completa; hospeda o webhook do bot; controle de marca, layouts e integrações | Exige hospedagem HTTPS, gestão de segredos, OAuth, store persistente e operação de produção |
| **Databricks Apps + React** | Workspace com Apps, inclusive avaliação no Free Edition | Login e token do usuário gerenciados pela plataforma; menor configuração de identidade; mesma biblioteca visual do MVP | Exige Apps, permissões e deploy; o proxy autenticado não deve hospedar o webhook público do bot; embedding em terceiros exige aceite específico |
| **HTML interativo** | Snapshot, apresentação offline e arquivo controlado | Arquivo autocontido, sem servidor nem CDN; gráficos, filtros, tabela e marca; fácil distribuição controlada | Contém dados copiáveis; não autentica, não atualiza e não pode ser revogado; dados reais exigem geração prévia por Apps ou React+BFF |
| **Teams Adaptive Card customizado + link** | Pergunta no Teams que deve abrir nossa experiência com escolha de layout | Reaproveita Apps ou React; mantém escolha humana; cartão e deep link já implementados; permite direcionar para modalidades diferentes | Não executa HTML/React na mensagem; nesta fase não consulta Genie nem gera dados reais no webhook; registro no tenant ainda pendente |
| **Teams Tab/dialog com React** | Experiência rica sem sair da interface do Teams | Pode incorporar toda a experiência React e manter o contexto de trabalho | Não implementado; exige TeamsJS, manifesto, SSO/vínculo de identidade, `validDomains`, CSP e testes Web/desktop/mobile |
| **Databricks Apps em iframe** | Portal que já incorpora aplicativos Databricks | Reutiliza o App publicado e sua autorização | Usuário precisa estar autenticado/autorizado e o app ativo; cookies, CSP e login podem bloquear; compatibilidade com Teams não validada |
| **AI/BI publicado ou incorporado** | Dashboard AI/BI já existente, com consumo governado | Produto nativo de dashboards; embedding externo e contexto de usuário/RLS conforme configuração | Não gera um dashboard novo a partir do texto neste projeto; exige publicação/configuração; Ask Genie não é suportado no embedding externo com service principal, cenário em que se usa a Conversation API |

### 1.1 Recomendação por situação, sem retirar a escolha

- **“Quero somente perguntar e receber resposta no Teams”:** testar primeiro o **Databricks Genie app oficial**. Ele elimina a necessidade de hospedar e operar um bot próprio para esse recorte.
- **“Quero escolher layouts e gerar meu dashboard no Teams”:** usar o **bot customizado com Adaptive Card + link**; adicionar Teams Tab somente se a experiência incorporada for requisito.
- **“Tenho Databricks Apps”:** preferir **Apps + React** para a experiência customizada, mantendo React+BFF externo quando o bot ou um portal independente exigir.
- **“Não tenho Apps ou preciso de front-end independente”:** usar **React+BFF local/externo** com OAuth/OBO.
- **“Preciso trabalhar offline”:** exportar **HTML**, com classificação e política de compartilhamento.
- **“Já existe um AI/BI aprovado”:** incorporar ou compartilhar o **AI/BI**, sem reconstruir a visualização.

O comando `npm run setup` continua apresentando **Apps, React+BFF e HTML em todos os casos**, mesmo quando um deles é recomendado. As opções oficiais Genie e as modalidades Teams são decisões de canal/entrega e não exigem alterar esse assistente neste incremento documental. A detecção consulta somente:

- `databricks apps list`;
- `/api/2.0/genie/spaces?page_size=100`;
- `/api/2.0/sql/warehouses`.

A recomendação segue esta regra:

1. Apps com leitura confirmada → recomenda **Databricks Apps + React**.
2. Apps não confirmado, mas ao menos um Genie Space/Agent ou warehouse encontrado → recomenda **React+BFF**.
3. Nenhum desses recursos confirmado → recomenda **HTML/demonstração**.

Falha de leitura significa **não confirmado**, não “recurso inexistente”. Listar Apps não comprova permissão para criar ou atualizar um app. Criar recursos continua dependendo do resumo e da confirmação `CRIAR`. Permissões de account admin/OAuth são verificadas somente se o usuário escolher React+BFF e precisar criar o OAuth App.

Quando o Databricks CLI não estiver disponível ou não puder ser instalado, `npm run setup` entra no caminho **Sem CLI** e `npm run setup:no-cli` o seleciona diretamente. A recomendação passa a usar somente evidências locais: URL HTTPS publicada → OAuth local completo → HTML/demonstração. A primeira opção reutiliza Apps/BFF publicado por outra máquina ou CI/CD; a segunda não provisiona OAuth nem Genie; a terceira usa dados sintéticos. Nenhuma chama Azure CLI ou Teams CLI, cria recursos ou declara conexão validada. As três opções continuam disponíveis para o usuário. `npm run setup:auto` percorre essas rotas sem perguntas, testa saúde, reutiliza servidor local existente, aplica fallback técnico explícito e abre o navegador; 401/403 são tratados como autenticação/autorização, nunca como motivo para contornar acesso.

### 1.2 Genie oficial no Teams versus bot customizado

| Critério | Databricks Genie app oficial | Nosso bot customizado |
|---|---|---|
| Objetivo | Perguntas analíticas, respostas, fontes, follow-ups e recursos do Genie no Teams | Entrada em texto para nossa experiência de layouts, React, Apps e HTML |
| Identidade | OBO oficial; identidade Databricks vinculada à conta Teams e permissões Unity Catalog | Fase 1 usa somente link autenticado; geração direta exige vínculo/OAuth próprio e store persistente |
| Instalação | Marketplace Microsoft, consentimento e configuração de workspace/administradores | Registro de app/bot, BFF externo HTTPS, manifesto e credenciais próprias |
| Resultado visual | Texto/cartões e visualização como imagem; PDF em cenários documentados | Adaptive Card + link; React/HTML após abrir a interface |
| Personalização analítica | Controlada pelo Genie e pelas configurações oficiais | Seis modelos, gráficos, marca e contratos próprios |
| Operação | Menor código e infraestrutura próprios; dependência do serviço central e das políticas Microsoft/Databricks | Maior controle, mas também maior custo de segurança, hospedagem, observabilidade e manutenção |
| Melhor decisão | Padrão inicial para Q&A governado no Teams | Complemento quando a biblioteca visual e os formatos customizados forem necessários |

A existência do app oficial **não torna o nosso projeto redundante**: ele cobre a conversa oficial, enquanto nosso diferencial é transformar a pergunta em uma experiência visual escolhida pelo usuário e exportável. Os dois caminhos podem conviver no mesmo tenant e usar o mesmo Genie Agent, sujeitos às permissões e ao aceite de cada canal.

## 2. Porta local sem conflito

Antes de abrir a página local, o servidor testa a porta solicitada. Se ela estiver ocupada:

- procura a próxima livre em uma faixa de até 20 tentativas;
- em desenvolvimento, também evita a porta HMR correspondente (`porta + 10000`);
- informa no terminal a porta e a URL realmente usadas;
- ajusta `APP_BASE_URL` quando ela for loopback e corresponder à porta original, preservando a proteção de origem das mutações;
- trata uma corrida de ocupação com mensagem `EADDRINUSE` compreensível.

Exemplo:

```bash
npm run dev -- --host 127.0.0.1 --port 7100
```

Se `7100` já estiver em uso, o servidor poderá escolher `7101`. Abra o endereço exibido no terminal, não o endereço antigo.

**OAuth:** trocar a porta não altera o cadastro do OAuth App. Se houver conexão real, cadastre também `http://localhost:<nova-porta>/api/auth/callback` antes do login ou libere a porta original. Para uma URL externa, o servidor não reescreve o domínio.

No **Databricks Apps**, a porta fornecida pela plataforma é preservada e nunca substituída pela busca local.

## 3. Teams — fluxo implementado nesta fase

```text
Usuário escreve no Teams
        ↓
Azure Bot / Teams → POST /api/messages no React+BFF externo
        ↓
Teams SDK valida a mensagem
        ↓
Adaptive Card com a pergunta + botão “Revisar e gerar dashboard”
        ↓
React+BFF externo OU Databricks Apps, conforme TEAMS_DASHBOARD_URL
        ↓
Login Databricks → pergunta preenchida → três modelos → escolha humana
        ↓
Dashboard React → opção de baixar HTML interativo
```

O cartão **não declara que o dashboard já foi gerado**. A pessoa revisa a pergunta, entra com sua identidade, escolhe o modelo e confirma a geração na interface. Se for necessário login no modo React+BFF, a pergunta fica temporariamente em `sessionStorage` no navegador para sobreviver ao redirect OAuth; não vai para o bot nem para um banco do Teams.

### O que está incluído

- `server/teams.ts`: integração com `@microsoft/teams.apps` e cartões com `@microsoft/teams.cards`.
- `POST /api/messages`: montado no mesmo Express do BFF somente quando as credenciais do Teams estão completas.
- `teams/manifest.template.json`, `teams/color.png` e `teams/outline.png`.
- `npm run teams:setup`: assistente que chama um CLI oficial instalado separadamente, abre login e pede `CRIAR` antes do registro.
- `npm run teams:package`: gera `teams/dist/text-to-dashboard.zip` com manifesto e ícones, sem segredos.
- Deep link `?question=...&source=teams`, validação de 3 a 1.500 caracteres (link final de até 4.096), com aviso claro quando o pedido é maior, e preservação da pergunta no login.

### O que não está incluído

- Geração automática de dados reais pelo bot sem abrir a interface.
- Upload do HTML como anexo do bot; o manifesto declara `supportsFiles: false`.
- Teams Tab, dialog React, SSO Teams↔Databricks ou incorporação validada do Apps.
- Registro real no tenant Microsoft, instalação no Teams ou teste de mensagem real.
- Armazenamento persistente de vínculo entre identidades Microsoft e Databricks.

## 4. Por que o bot fica no React+BFF externo

O `x-forwarded-access-token` do Databricks Apps chega somente às requisições web autenticadas encaminhadas pela plataforma. Esse token **não é enviado ao webhook do bot**. Além disso, a identidade Microsoft do remetente não é automaticamente uma identidade Databricks.

Por isso:

- o endpoint `/api/messages` deve ficar no BFF externo com HTTPS público;
- `TEAMS_DASHBOARD_URL` pode apontar para o próprio BFF **ou para um Databricks App**;
- não configure credenciais do Teams no modo Apps; o servidor rejeita essa combinação para evitar expor um webhook atrás do proxy errado;
- nunca use PAT ou service principal compartilhado para simular a identidade do usuário.

## 5. Databricks Genie app oficial no Microsoft Teams

Esta modalidade é externa ao código deste repositório e foi confirmada na documentação oficial vigente em 16 de dezembro de 2026. Ela deve ser avaliada antes de desenvolver uma geração direta pelo bot customizado quando o requisito for somente Q&A governado no Teams.

### Arquitetura e governança

```text
Usuário no Teams
        ↓
Databricks Genie app oficial
        ↓
Serviço central Databricks no plano de controle (East US 2)
        ↓ OAuth/OBO com a identidade vinculada
Genie One ou Genie Agent fixado no workspace
        ↓
SQL warehouse + Unity Catalog
        ↓
Texto/fontes/follow-ups; visualização como imagem; PDF quando aplicável
```

- O administrador Teams instala **Databricks Genie** pelo marketplace e aprova as permissões solicitadas.
- O primeiro acesso vincula a conta Microsoft à identidade Databricks; os e-mails devem coincidir, salvo tratamento especial pelo suporte Databricks.
- O workspace admin controla **Settings → Security → External access → Allowed collaboration platforms** e a possibilidade de respostas públicas em canais.
- O comando `config` permite selecionar workspace, visibilidade e Genie One/Agent. Em canal, o comportamento do Agent fixado depende da configuração do canal, não apenas da preferência pessoal.
- Cada pergunta usa OBO e as permissões do usuário. A auditoria oficial registra `createGenieChatResponse` no serviço `genieChat` com `request_params.source=teams`.
- IP access list e Private Link exigem configuração específica. Não se deve abrir a rede irrestritamente para fazer o teste.
- A central de roteamento fica em East US 2; a documentação afirma que ela não persiste nem registra o conteúdo das perguntas/respostas, mas guarda dados de roteamento e login. Essa rota precisa ser revisada pela segurança da organização.
- Visualizações chegam como **imagem**, não como React/HTML executável. Upload de arquivos e PDF têm regras, limites e dependência de OneDrive; esses recursos não equivalem ao HTML deste projeto.

Nenhuma instalação, mudança de configuração, tarefa agendada ou consentimento deve ser executada pelo agente sem resumo prévio e confirmação humana. O teste inicial deve usar DM, uma pergunta controlada e o Agent Bakehouse já existente; agendamento, upload, PDF e ferramentas externas são testes separados.

## 6. Configuração assistida do Teams customizado

### Pré-requisitos

1. React+BFF externo acessível por HTTPS e configurado com OAuth Databricks.
2. Conta Microsoft 365 com permissão para registrar o agente e instalar apps personalizados; o administrador pode precisar habilitar sideloading.
3. CLI oficial `teams` instalado separadamente. O projeto não o fixa como dependência porque as versões avaliadas durante este incremento introduziram alertas de segurança no `npm audit`; o agente deve revisar a versão vigente e seus advisories antes de instalar, com confirmação do usuário.
4. Para teste local, um dev tunnel HTTPS apontando para o BFF. O endpoint registrado precisa mudar se a URL do tunnel mudar.

### Executar

```bash
cd app
npm run teams:setup
```

O assistente pede:

- origem HTTPS pública do BFF;
- URL que o cartão abrirá, podendo ser o BFF ou o Databricks App;
- login Microsoft no navegador;
- confirmação `CRIAR` com o endpoint exibido.

Ele chama o equivalente a:

```bash
teams login
teams app create \
  --endpoint https://SEU-DOMINIO/api/messages \
  --name text-to-dashboard \
  --env .env.teams
```

O CLI grava `CLIENT_ID`, `CLIENT_SECRET` e `TENANT_ID` em `app/.env.teams`. O assistente aplica permissão local `0600`, cria um `TEAMS_APP_ID` UUID em `.env` e gera o ZIP. `.env` e `.env.teams` são ignorados pelo Git. Nenhum segredo deve aparecer no terminal do assistente, no manifesto ou no chat.

Se o CLI oferecer instalação no Teams, a instalação e o consentimento continuam sendo uma escolha humana no navegador.

### Gerar o pacote novamente

Depois que `.env` e `.env.teams` existirem:

```bash
npm run teams:package
```

Também é possível usar variáveis de ambiente em vez dos arquivos:

```dotenv
APP_BASE_URL=https://bot-e-react.seu-dominio
TEAMS_APP_ID=uuid-proprio-do-manifesto
TEAMS_DASHBOARD_URL=https://seu-app.databricksapps.com
TEAMS_CLIENT_ID=uuid-do-registro-microsoft
TEAMS_CLIENT_SECRET=segredo-somente-no-servidor
TEAMS_TENANT_ID=uuid-do-tenant
```

As variantes `CLIENT_ID`, `CLIENT_SECRET` e `TENANT_ID` do arquivo `.env.teams` são aceitas; as variáveis prefixadas `TEAMS_` têm precedência. `TEAMS_ENV_FILE` pode indicar outro caminho local de configuração.

O manifesto usa a página inicial como website/privacidade/termos somente para o pacote de desenvolvimento. Antes de distribuição organizacional, substitua esses campos por páginas reais de privacidade e termos e revise nome/desenvolvedor.

## 7. Opções de retorno no Teams customizado

### Cartão + link React+BFF

Melhor caminho para o primeiro aceite. O usuário abre o React externo, entra com Databricks e gera. Requer hospedagem externa, mas é o único caminho desta fase que também hospeda o webhook do bot.

### Cartão + link Databricks Apps

O bot continua externo; somente o destino `TEAMS_DASHBOARD_URL` muda para o App. O usuário abre a URL Databricks, autoriza `genie` e gera. Não implica que o Apps receba mensagens do bot.

### HTML no Teams

Não é incorporado como dashboard executável na mensagem. O usuário baixa o HTML depois de gerar na interface. Um fluxo futuro de envio de arquivo exigiria consentimento, escopos e integração OneDrive/SharePoint, além de política para a cópia de dados. Não foi habilitado nesta fase.

### React incorporado no Teams

Uma Teams Tab ou dialog pode carregar a experiência React. Isso exige manifesto com `staticTabs`/dialog, `validDomains`, TeamsJS, autenticação SSO/vínculo de identidade e revisão de CSP `frame-ancestors`. A CSP de produção atual usa `frameAncestors: ["'none'"]`; portanto, a aplicação **não está pronta para enquadramento** e essa proteção não deve ser removida sem uma implementação específica e testada.

### Databricks Apps incorporado no Teams

A documentação Databricks permite incorporação por iframe sob condições de autenticação, permissão e app ativo. Isso não comprova compatibilidade com o Teams. É necessário um teste real de cookies, login, CSP e superfícies permitidas antes de oferecer essa modalidade como incorporada.

## 8. Fase 2 — geração direta pelo bot customizado

Para transformar “texto no Teams” em “dashboard real devolvido pelo bot”, sem abrir a interface, será necessário:

1. BFF externo persistente e HTTPS.
2. Vínculo seguro entre o usuário Teams e sua identidade Databricks.
3. OAuth Databricks por usuário, consentimento e refresh tokens protegidos no BFF.
4. Store persistente para sessões e vínculos; o `MemoryStore` atual não atende a esse desenho.
5. Autorização para gerar e armazenar o resultado, controle de expiração e revogação.
6. Link autenticado para React/Apps e política específica para qualquer HTML compartilhado.
7. Testes com duas identidades e permissões diferentes, logs sem segredos e revisão de segurança.

Não substituir esses requisitos por token de serviço compartilhado, PAT no manifesto ou dados incorporados em um cartão público.

## 9. Plano de teste comparativo de todas as modalidades

“Testar todas” significa produzir evidência por modalidade, não afirmar que todas já funcionam. Algumas estão implementadas e aguardam aceite real; outras dependem de configuração de administradores ou ainda não foram implementadas. Nenhum recurso será criado ou alterado sem a confirmação exigida pelo projeto.

### 9.1 Massa de teste comum

Usar o workspace e o Agent Bakehouse já adotados no aceite funcional, com as mesmas quatro perguntas de `docs/ACEITE-FUNCIONAL-GOVERNANCA.md`:

1. cinco produtos por receita;
2. cinco franquias por receita;
3. cinco clientes por receita;
4. receita trimestral por produto.

Em cada canal, registrar:

- pergunta, data/hora, usuário, workspace, Agent e versão do app;
- formato recebido e tempo até a resposta;
- SQL/fontes e números, quando disponíveis;
- coerência com o pedido e com os demais canais, sem exigir o mesmo SQL ou layout;
- tratamento de resultado vazio, truncamento, timeout e acesso negado;
- comportamento com usuário 1 e usuário 2, sem compartilhar sessão/conversa;
- evidências sem tokens, cookies, segredos ou dados pessoais desnecessários.

Os problemas AF-01 a AF-06 do aceite atual devem permanecer visíveis na comparação: um canal diferente não corrige automaticamente ID tratado como medida, KPI da primeira linha ou eixo temporal inadequado.

### 9.2 Matriz de execução e critérios

| Modalidade | Teste principal | Critério de aceite específico | Estado antes desta rodada |
|---|---|---|---|
| **Genie One oficial web/desktop/mobile** | Perguntar no Genie One, fixar/abrir o Agent quando aplicável e revisar fontes, tabela e visualização | Resposta governada, fontes identificáveis, follow-up e números coerentes; registrar separadamente cada superfície disponível | **Pendente**; nenhum aceite deste projeto nessas superfícies |
| **Databricks Genie app oficial no Teams** | Admin instala do marketplace; usuário entra na DM, seleciona workspace/Agent e pergunta; depois testa canal privado/público | OBO e e-mail vinculado; resposta/fontes/follow-up; imagem da visualização quando oferecida; isolamento do usuário 2; auditoria `source=teams` conferida pelo admin | **Bloqueado para aceite até instalação/consentimento**; nenhuma instalação tentada |
| **React + BFF local** | Login OAuth real, quatro perguntas, follow-up, logout e porta ocupada | Redirect/escopos válidos, números coerentes, token somente no BFF, segunda porta tratada sem quebrar segurança | Automatizado para contratos/segurança/porta; **OAuth real pendente** |
| **React + BFF externo** | Publicar em HTTPS de teste e repetir o fluxo com duas identidades | Sessão segura, store persistente, refresh e autorização; nenhum segredo no cliente | **Não implantado neste projeto** |
| **Databricks Apps + React** | Repetir as quatro perguntas no app publicado e testar usuário 2/acesso negado | App ativo, escopo `genie`, números e visual coerentes, permissões efetivas e sessões isoladas | Usuário 1: **apto com restrições**; usuário 2 e falhas reais pendentes |
| **HTML interativo** | Baixar resultado atual, desconectar rede/servidor, abrir o arquivo e usar filtro/pesquisa | Funciona offline; conteúdo confere com React; CSP sem rede; nenhum token; cópia contém somente dados autorizados | Automatizado para estrutura/segurança; **exportação do resultado real atual pendente** |
| **Teams customizado: cartão + link Apps/React** | Mensagem real na DM/canal, abrir link, entrar e gerar | JWT válido; pergunta preservada no login; três layouts; destino correto; segunda identidade isolada | Testes locais de cartão/manifesto/401; **tenant e mensagem real pendentes** |
| **Teams Tab/dialog React** | Abrir a pergunta e o dashboard incorporados em Web, desktop e mobile | Login/SSO e CSP funcionam; navegação, download e autorização preservados | **Não implementado**; teste só após incremento específico |
| **Databricks Apps em iframe/Teams** | Abrir app incorporado com usuário autenticado e com sessão expirada | Login/cookies/CSP funcionam ou limitação é documentada; sem bypass de autenticação | **Não implementado/validado**; CSP atual proíbe framing |
| **AI/BI publicado/incorporado** | Abrir um dashboard AI/BI previamente publicado com usuários de permissões diferentes | RLS nativa/externa e identidade corretas; números autorizados; limitações do Ask Genie respeitadas | **Não implementado/validado**; requer dashboard/configuração de teste |

“Bloqueado” indica dependência externa ou implementação ausente, não falha do produto. “Pendente” não deve ser convertido em “aprovado” sem evidência.

A primeira execução está registrada em `docs/ACEITE-FUNCIONAL-GOVERNANCA.md`, seção 8: baseline automatizado aprovado, um caso Genie One web aprovado com Agent explícito e HTML real parcialmente verificado. As demais modalidades mantêm suas dependências e pendências.

No preflight posterior do Genie oficial no Teams, o workspace já estava com **Allowed collaboration platforms = Allow all**; não houve alteração de configuração. As respostas públicas estavam permitidas no workspace, mas o recorte autorizado continua limitado a DM.

O primeiro login concluído usou uma conta **Personal** em `teams.live.com`, sem o catálogo **Apps** exigido pelo procedimento oficial e com e-mail diferente da identidade Databricks. O teste ficou bloqueado antes do vínculo OAuth/OBO: é necessário um tenant Microsoft 365 corporativo ou de estudante, instalação/consentimento pelo administrador e correspondência entre os e-mails Teams e Databricks. Não se deve contornar essa exigência com PAT ou identidade compartilhada.

### 9.3 Sequência segura de execução

1. **Baseline automatizado:** testes, lint, build e auditoria do código atual.
2. **Sem novos recursos:** Genie One web, Apps publicado, HTML do resultado atual e React local se o OAuth já estiver configurado.
3. **Com administradores:** Genie oficial no Teams e bot customizado, começando em tenant/canal de teste e DM.
4. **Com novos incrementos:** React+BFF externo persistente, Teams Tab, Apps iframe e AI/BI embedding.
5. **Governança cruzada:** repetir os casos aplicáveis com usuário 2 e acesso negado antes de recomendar produção.

Para o Genie oficial no Teams, o primeiro teste deve ser somente leitura analítica em DM. Upload, PDF, agendamento, ações de ferramentas, alterações de visibilidade e regras Private Link exigem casos e confirmações próprios. O administrador deve consultar a auditoria pelos meios aprovados; este projeto não executará SQL arbitrário fora do Genie para contornar essa validação.

### 9.4 Checklist mínimo do Teams customizado

- [ ] Endpoint HTTPS alcança `/api/messages` e requisições sem JWT válido retornam 401.
- [ ] Registro e manifesto são aceitos no tenant de teste.
- [ ] Uma pergunta real no chat pessoal devolve o Adaptive Card.
- [ ] Menção em canal remove o nome do bot e preserva a pergunta.
- [ ] O botão abre a modalidade escolhida com o texto preenchido.
- [ ] O login Databricks conserva a pergunta.
- [ ] Três modelos aparecem e uma consulta controlada é concluída.
- [ ] O HTML baixado contém somente os dados autorizados.
- [ ] Uma segunda identidade não herda sessão, conversa ou dados da primeira.
- [ ] Teams Web, desktop e mobile têm comportamento registrado; Teams Tab/iframe não são prometidos sem aceite específico.

## 10. Referências oficiais

- Databricks Genie app oficial no Microsoft Teams: https://docs.databricks.com/aws/en/integrations/msft-teams
- Visão geral das integrações Microsoft + Genie: https://docs.databricks.com/aws/en/integrations/msft-genie
- Genie One e superfícies oficiais: https://docs.databricks.com/aws/en/genie-one/
- Teams SDK — quickstart: https://learn.microsoft.com/en-us/microsoftteams/platform/teams-sdk/get-started/quickstart-build
- Teams SDK com servidor Express próprio: https://learn.microsoft.com/en-us/microsoftteams/platform/agents-in-teams/host-agent-server
- Adaptive Cards com Teams SDK: https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/cards/build-with-teams-sdk
- Ações de cartões: https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/cards/cards-actions
- Formatação e limites de texto/HTML: https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/cards/cards-format
- Tabs e dialogs: https://learn.microsoft.com/en-us/microsoftteams/platform/task-modules-and-cards/what-are-task-modules
- Arquivos em bots: https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/bots-filesv4
- OAuth em bots Teams: https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/authentication/add-authentication
- Incorporação de Databricks Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/embed
- Headers do Databricks Apps: https://docs.databricks.com/aws/en/dev-tools/databricks-apps/http-headers
- AI/BI embedding: https://docs.databricks.com/aws/en/dashboards/share/embedding/
