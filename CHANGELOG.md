# Changelog

Todas as mudanças relevantes deste projeto são registradas aqui. O versionamento reflete o estado do MVP e não representa certificação de produção.

## [Não versionado] — 2026-12-23

### Adicionado

- Candidato local de sessões Redis com TTL de oito horas, TLS fora de loopback, conexão antes do listen, health degradado e nenhum fallback para memória; nenhum provedor ou recurso foi provisionado.
- Testes de duas instâncias compartilhando sessão, recriação do BFF, expiração e logout distribuído, além de falha de conexão sem credenciais em erro/log.
- Fixtures de aceite isoladas fora de produção para 500 sanitizado e timeout HTTP real do `fetch`, sem dashboard parcial.
- Comparador `IndependentTableEvidence` e comando `reconcile:table` para exports independentes, com contexto, schema, multiplicidade, chaves opcionais e tolerâncias; não executa SQL nem adquire dados.
- Power BI as Code P0 com contrato `PowerBIChangeSet`, fixture PBIP sintética e escritor local em cópia para adicionar/atualizar medidas TMDL e criar cartão PBIR, sem MCP, Desktop ou endpoint público.
- Harness `test:powerbi:as-code` com preflight dos ponteiros PBIP/PBIR/PBISM, baseline/fingerprint, manifesto e hashes, escrita atômica, leitura de retorno TMDL/PBIR, diff restrito, idempotência e rollback; o cartão inclui referência `field.Measure` e a atualização de indicador original em linha única preserva propriedades não relacionadas.
- Assistente Power BI em etapas com progresso, navegação por etapas visitadas, resumo de dependências e revisão obrigatória antes da geração; qualquer mudança invalida a confirmação.
- Rascunho guiado JSON para download e retomada explícitos, com validação de baseline/fingerprint, seleção, etapas e aprimoramentos. Contém escolhas e DAX, sem relatório ou dados de origem, e não é persistido ou enviado automaticamente.
- Harness `test:powerbi:guided:chrome` com PBIT sintético para navegação, gates, rascunho, geração, console/HTTP e responsividade em 1440/375 px.
- Seleção explícita e validada de `POWERBI_AS_CODE_SCENARIO` para ENV-01/Windows, ENV-03/macOS e ENV-09/Docker Linux, evitando que a evidência Windows seja rotulada como macOS.
- Roteiro externo com comandos PowerShell para ENV-01, procedimento ENV-06/Desktop e protocolo formativo de usabilidade com tarefas, registro anônimo e critérios de correção/reteste; ENV-06 e usabilidade continuam `not-run`.

- Workflow `powerbi-windows.yml`, que repete regressão, lint, build, auditoria e o P0 sintético em runner Windows sem MCP ou Desktop. ENV-01 passou no run `51461070692`, com **216/216 testes** e 35 registros de histórico.

- `app/Dockerfile` com destinos `producao` (padrão) e `local`, sem root, com verificação de saúde e `.dockerignore` que exclui segredos e relatórios.

- Recriação a partir só do PBIX: o app lê o modelo comprimido, mostra os filtros ativos e entrega um projeto PBIP editável com o layout original. Comandos `powerbi:extrair`, `powerbi:alterar`, `powerbi:modelos` e `powerbi:homologar`; decisão em `docs/adr/PBI-013-leitura-do-modelo-no-pbix.md`. No Desktop, a réplica fictícia ficou visualmente idêntica ao original nas três páginas, e o script comparou no Windows os 11 visuais com valores iguais. Falta repetir com relatório real.

- Do Power BI ao Databricks: linhagem de medidas e visuais até a coluna física, conversão de DAX para SQL e metric views com motivo para o que não converte, comparação com o Power BI e espaço da Genie só com consultas aprovadas. Comandos `powerbi:databricks`, `powerbi:consultar` e `powerbi:comparar`; guia em `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md`. Inclui acumulado, ano anterior, % do total e posição, e o selo das respostas da Genie no app e no HTML exportado (`GENIE_CERTIFICATION_FILE`). Conferido com a Loja Fictícia: Power BI Desktop contra Spark local; Databricks e Genie reais não foram testados.

- Mapa de tabelas do Power BI ligado ao Unity Catalog (`powerbi:mapa` e `mapa-de-tabelas.html` no kit): modelo de entidade e relacionamento, situação de cada tabela, caminho dos dados até as páginas e conferência de existência, colunas, chaves e origem no Unity Catalog. Testado com modelos fictícios e respostas simuladas; falta um Databricks real.

- Kit para o computador do trabalho em `kit-databricks`: a pessoa escolhe o PBIX na tela, entra com a própria conta e recebe a conversão para SQL e metric views e a comparação com o Power BI e a Genie. Só PowerShell e Edge, só leitura por padrão, com o que a TI precisa para revisar e assinar. Testado com a Loja Fictícia e serviços simulados; Fabric, Databricks e Genie reais não foram testados.

- O kit também recria o relatório a partir do PBIX: réplica para o Power BI Desktop, versão em HTML em um arquivo só e comparação da tela das duas com o original publicado, por consultas, texto, exportação, filtros, posição e imagem. Nove erros plantados são detectados com serviços simulados; o Power BI real não foi testado.

- O kit entrega também o relatório como projeto React (`projeto-react.zip`), com o mesmo código e os mesmos números da versão em HTML. Um teste compila o projeto e confere que cada página mostra o mesmo que o HTML.

- Power BI as Code P2: tabela nova com linhas digitadas, coluna calculada, relacionamento e visuais de barras, colunas, linhas, tabela, matriz e segmentação, com bloqueios antes da escrita e cenário sintético próprio. Conferido no Desktop em ENV-06.

- Modo autônomo da entrega: a pessoa autoriza uma vez (`entrega:autorizar`) e `entrega:ciclo` reconverte, abre o kit com as últimas respostas (`INICIAR.cmd -Automatico`), confere e diz ao agente o próximo caso, com nomes, textos e números trocados por apelidos. Para depois de três tentativas por caso ou no limite de rodadas, e junta em uma lista o que depende da pessoa. Criar no Databricks, publicar e aceitar continuam com ela. Testado com a Loja Fictícia e serviços simulados; falta um relatório real e um agente real no trabalho.

- Catálogo de relatórios no kit: oito modelos modernos e animados (ECharts e React), do executivo ao operacional, abertos com os totais do modelo publicado, em HTML e como projeto React. A pessoa indica os campos na tela, e uma medida cuja soma não bate com o total do Power BI é recusada. Não substitui a versão fiel. Testado só com a Loja Fictícia e Power BI simulado.

- Roteiro para o Copilot CLI levar relatórios reais até a entrega (`docs/ROTEIRO-COPILOT-ENTREGA.md`) e comando `powerbi:conferir`, que lê os resultados do kit e diz o próximo passo de cada relatório, sem mostrar nomes nem valores. Testado com a Loja Fictícia e serviços simulados.

- README refeito, com resumo, macro fluxo animado em versão clara e escura, índice dos arquivos e das apresentações. O conteúdo longo que estava nele foi para `docs/DETALHES-DO-PROJETO.md`.
- Entregas do framework e fluxo agêntico com cinco gates, no README e em uma parte nova da apresentação única, para os times de dados, análise, IA e FDE. Pipeline de dados aparece como ainda não entregue.
- Sete skills para o Copilot e o Claude em `.claude/skills`: uma por gate, `conduzir-entrega` para saber a etapa atual e `corrigir-erro` para usar a memória de erros. Um teste confere se os comandos e arquivos que elas citam existem. O Copilot CLI e o Claude Code encontram as sete; o uso com um relatório real não foi testado.
- Proteção e rastro dos agentes (`.claude/hooks`, comando `agentes:protecao` e `docs/PROTECAO-DOS-AGENTES.md`): hooks que bloqueiam ou perguntam antes de ações perigosas e um rastro local sem pedidos, nomes ou valores. Vem ligado, com opção só de proteção ou sem nada. Testado no Copilot CLI e no Claude Code reais, no Linux, com um modelo simulado; o uso no computador do trabalho não foi testado.
- Seis modelos de instalação no README e na apresentação única, com quando usar, o que cada um exige, o que já foi provado e o que falta.
- Apresentação única em `apresentacoes/apresentacao-unica`: um índice central leva às partes (entregas e agentes, conceitos, módulos e comandos, estado e provas, tempo e commits), em HTML animado que abre sem internet e em PDF com links. As versões separadas continuam.
- Apresentações e guias atualizados em 01/01/2027, com o catálogo de relatórios, o `powerbi:conferir` e os resultados dos PRs #36 a #41: estado do projeto (12 lâminas), módulos e comandos (21) e conceitos para executivos (22).

- Licença MIT na raiz do repositório (`LICENSE`), com a lista das licenças de terceiros no README.

### Corrigido e limites

- PBI-045: `SELECTEDVALUE` ou `HASONEVALUE` da coluna que separa o visual derrubava a conversão dele inteiro. Agora o visual lista todos os itens, como no Power BI. Conferido em Spark local; falta comparar com o Power BI Desktop.
- PBI-046: no kit, data relativa segue o dia em UTC, como o relatório publicado, e fica fixa durante a execução. Os comandos que usam o Power BI Desktop continuam no relógio do computador.
- PBI-047: o motivo de um modelo não lido em PBIX grande, como criptografia, aparece na análise.
- KIT-013: o catálogo mostra, na tela de escolha, no resumo e no topo, os filtros gravados no relatório que não valem nele.
- AGT-001: a proteção dos agentes reconhece caminho relativo sem a pasta e `agentes:protecao -- sem` seguido de redirecionamento; o rastro anota `npm --prefix`.
- AGT-002: `npm test` não falha mais no Windows sem o PowerShell 7; esse teste aparece como pulado. Quem só vai converter pelo kit não precisa rodar a suíte, e `powerbi:conferir` explica que a falta de resultados é esperada antes da primeira execução.
- SETUP-002: `setup:auto` não desiste mais com o servidor pronto, avisa quando a abertura demora e diz em que etapa parou. Teams e Redis só carregam quando configurados. Os testes do Windows rodam também no Node 26.
- PBI-048: o prazo da análise do Power BI conta só a análise, e interrompê-la não derruba mais o servidor.
- CI-003: os testes do Windows e do kit rodam também quando algo chega à `main`.
- PBI-039: mais formas de DAX convertidas: `DATEADD` em dias, meses, trimestres e anos, `PARALLELPERIOD`, `PREVIOUSMONTH` e parecidas, `DATESINPERIOD`, `ALLEXCEPT`, `TREATAS` com valores de outra tabela, `SUMX` e `AVERAGEX` sobre uma lista, `FORMAT` de números e junção de textos. De 3.073 consultas feitas no Power BI Desktop com dados fictícios, 3.069 deram igual ao SQL convertido em Spark local, nenhuma deu diferente e 4 foram recusadas. As formas comprovadas perderam a marca de tradução sem prova.
- PBI-040: medida que ignora uma coluna somava itens que outro filtro da mesma tabela já tinha retirado. Agora vale a combinação que a tela deixou, como no Power BI.
- PBI-041: N maiores junto com outros filtros, e filtro de medida em matriz, cartão e tabela só com medidas, seguem a ordem e o nível das consultas do Power BI Desktop. Matriz com vários níveis de coluna abertos também é conferida, no total de cada linha.
- PBI-042: calendário criado com `List.Dates` ou `CALENDAR` é refeito no Databricks, e filtro de data relativa é fixado no dia da leitura, com o período no relatório. Semana do calendário continua recusada.
- PBI-044: `SAMEPERIODLASTYEAR` parava com 29 de fevereiro no recorte, e lista calculada junto com medida que ignora filtro era recusada. As duas formas foram comparadas com o Power BI Desktop em mais 984 consultas com dados fictícios, todas iguais.
- KIT-011: consulta que passa de 10 minutos é cancelada pelo relógio, e o resultado avisa se o Databricks não aceitou o cancelamento. Testado com o serviço simulado.
- KIT-012: o kit aceita PBIX acima de 300 MB: lê só as páginas e pede o modelo ao serviço. A réplica desse relatório sai pelo comando `powerbi:extrair` do app.
- PBI-043: os comandos leem PBIX acima de 512 MB por trechos, sem carregar os dados das tabelas. Testado com um arquivo fictício de 5 GB.
- PBI-037: visuais com N maiores ou com filtro sobre o valor de uma medida ficavam sem conferência. Agora os itens são calculados antes e filtram o visual e o Total dele. Empate com número aproximado para a consulta, e combinações de filtros sem ordem comprovada continuam pendentes, com o motivo.
- PBI-038: `ALLSELECTED`, `SELECTEDVALUE` e `HASONEVALUE` passam a ser convertidos em cada consulta, com a marca de que ainda não foram provados contra um Power BI de verdade.
- PBI-034: `IN` com zero, texto vazio ou falso na lista também contava as linhas sem valor, e `BLANK()` na lista era tratado como zero. Agora a lista segue a regra do Power BI, em que só `BLANK()` encontra o vazio.
- PBI-035: um relacionamento muitos-para-muitos ou nos dois sentidos bloqueava todas as medidas ligadas, mesmo sem ser usado. Agora só bloqueia a consulta que passa por ele. `SWITCH`, `ISINSCOPE`, `USERELATIONSHIP`, `TREATAS` com valores, variável com tabela, divisão com `/` e colunas calculadas de calendário no Power Query passam a ser convertidos, com a marca de que ainda não foram provados contra um Power BI de verdade.
- PBI-036: o plano identifica o relatório e o modelo pelo conteúdo, lista os campos do relatório que o modelo não tem e recusa resultado gerado com outro plano.
- KIT-010: uma parada no meio perdia as consultas já feitas. O kit guarda o que leu, continua depois, segue adiante quando só uma consulta é recusada e cancela a que passa de 10 minutos.
- Dependências indiretas com falhas de segurança publicadas (`ws`, `minimatch` e `@isaacs/nonrecursive-glob-match`) foram atualizadas para as versões corrigidas.
- PBI-033: a apresentação impressa ou salva em PDF perdia o selo da Genie, o aviso de resultado cortado e o de dados sintéticos. Agora os avisos aparecem em cada lâmina, na tela e no papel, e a impressão termina com a página de limites e origem.
- KIT-007: a prova por visual podia aprovar uma matriz sem conferir no Databricks os totais, os subtotais e os níveis que se abrem. Agora cada nível vira uma consulta própria, e a matriz só é aprovada com todos iguais. `docs/DECISOES-REVISOES-EXTERNAS.md` guarda os apontamentos de revisões que já têm decisão.

- KIT-008: a tabela do HTML saía sem a linha de Total que o Power BI mostra. Agora o Total é desenhado, tem consulta própria e precisa bater no Power BI, no Databricks e na tela.
- Documentação e apresentação revistas em 28/12/2026: README, guia do app, playbook (seção 17, kit do trabalho), especificação (seção 28, conversão, kit e prova por visual), guias do Power BI e as 11 lâminas de `apresentacoes/text-to-dashboard-v020`. Evidências antigas continuam com a data em que foram obtidas.
- Apresentação `apresentacoes/modulos-e-comandos`, com 20 lâminas: os módulos, por que existem, como se conversam, os comandos e o resultado esperado de cada um. Só dados fictícios.
- Apresentação `apresentacoes/conceitos-executivo`, com 21 lâminas animadas para executivos e pessoas não técnicas: objetivo, intenção e ganho de cada módulo e de cada passo, sem código, em um HTML que abre sem internet. O fluxo animado do README passou a mostrar a conversão, o kit do trabalho e a prova por visual.
- TEST-002: `test:variants:chrome` esperava o número sem separador de milhar, que a tela não mostra mais desde a UX-004. O teste agora usa a mesma regra de formato da tela e confere também a tabela inteira do HTML aberto sem internet.
- KIT-009: o kit confere também o conteúdo das visões que cria: só consulta, sem função externa, e cada fórmula da metric view. No modo técnico, o PDF da apresentação não repete mais a página de limites.
- KIT-006: a comparação com o Databricks e a da tela saíam em páginas separadas, sem dizer quais visuais passaram nas duas. Quando rodam juntas, o kit grava `prova-por-visual.html`, com um resultado por visual, e confirma que as duas usaram os mesmos números do Power BI.
- PBI-032: resposta da Genie que chega em partes ou por links aparecia como completa, e o indicador somava só a primeira parte. Agora sai como resultado cortado. As outras partes ainda não são buscadas. A regra de acesso entre três crases passa a ser lida com qualquer recuo.
- PBI-029: linha desconhecida no arquivo do papel, ou filtro escrito como propriedade, deixava o papel sem regra e o grupo dele via todas as linhas. Agora a visão não é gerada. A regra cercada por três crases, que é válida, passa a ser lida.
- PBI-030: o painel da Genie somava médias, contagens distintas e índices cujo nome não estava em uma lista. Agora só soma quando a conta da consulta permite; na dúvida, mostra a primeira linha. O `genie-selo.json` gerado antes desta versão não traz as medidas que podem ser somadas: gere de novo.
- PBI-031: fórmula que compara com um texto terminado em espaço é recusada com motivo, em vez de gerar uma comparação que nunca bate. Metric view só com medidas sai sem a seção de campos vazia.
- Primeira execução em um Databricks real, com dados fictícios: a comparação passou a reconhecer a coluna `measure(medida)` que a Genie devolve sem apelido (PBI-027), e o espaço da Genie ganhou uma exceção clara e um exemplo para perguntas sem nenhum filtro (PBI-028).
- PBI-024: papel do Power BI que não podia ser lido por inteiro sumia, e a visão do Databricks saía sem a regra de acesso. Agora a visão não é gerada, com o arquivo no motivo. Vale também para papel fora da pasta `roles`, regra lida pela metade, relacionamento ilegível e regra de outra tabela de fatos que chega pela dimensão em comum.
- PBI-025: textos são comparados e contados sem os espaços do fim, como no Power BI; antes, uma regra como `[Região] <> "Sul"` liberaria o texto gravado como `Sul` com espaço no fim. Na comparação, texto vazio e sem valor passam a ser chaves diferentes.
- PBI-026: PBIX cortado dá erro claro, e o modelo dentro do arquivo respeita o limite de tamanho ao gerar o projeto.
- KIT-005: o kit renova sozinho o acesso ao Databricks e ao Fabric, que dura cerca de uma hora. O login passa a pedir também `offline_access`; o código de renovação fica só na memória. Falta provar nos serviços de verdade.
- Os commits citados nos documentos foram atualizados para os identificadores atuais, depois da reorganização do histórico do Git em 26/12/2026.
- Critério de encerramento: por decisão do proprietário em 25/12/2026, a versão madura termina com um relatório piloto aprovado. `TODO.md` e os planos separam o que é exigido do que vem depois.
- KIT-004: o kit configura o proxy da empresa antes do login, avisa quando está em pasta de rede, só de leitura ou dentro do ZIP e lê respostas grandes no PowerShell 5.1. Falta testar em uma rede com proxy de verdade.
- PBI-022: `powerbi:consultar`, `powerbi:modelos` e `powerbi:homologar` respeitam a regra de scripts do Windows, sem `Bypass`.
- PBI-023: o selo da Genie reconhece o exemplo ensinado com outro filtro como recorte novo e é rebaixado quando o resultado vem cortado.
- PBI-020: tabela ou coluna bloqueada para um papel no Power BI era ignorada, e a visão do Databricks a entregaria. Agora a visão não é gerada, com o motivo.
- PBI-021: comparação sem nenhuma linha dos dois lados deixa de contar como igual; troca de tipo com formato de país bloqueia a origem; total de outra tabela filtrado por dimensão não gera mais SQL inválido; chaves de texto se ligam sem diferenciar maiúsculas.
- KIT-003: a comparação visual do kit só aprova o que foi visto por inteiro. Rótulo trocado sai como diferente; exportação parcial, filtro ilegível e réplica sem foto saem como não conferidos.
- O endereço de workspace usado em um teste e em um documento foi trocado por um fictício.
- GOV-002: retiradas de `powerbi-models/analysis` as análises de relatórios reais, com nomes de tabelas, medidas e páginas. Os documentos deixaram de citar nomes, contagens e fingerprints deles.
- KIT-002: o kit pedia para editar `config.json`. Agora tudo é pedido em tela, com listas do que a conta vê no Databricks, e as respostas ficam guardadas para a próxima vez. Permissão para gravar no Databricks é pedida a cada execução. Nomes de catálogo e esquema com hífen, antes recusados, são aceitos.
- KIT-001: o `INICIAR.cmd`, aberto pelo PowerShell 7, ignorava a exigência de assinatura; agora para quando não consegue ler a regra.
- PBI-017: a origem de uma tabela escrita na mesma linha do TMDL era perdida sem aviso; agora é lida.
- PBI-016: relatórios ligados a um modelo publicado agora geram réplica apontada para o mesmo modelo, com aviso de que tabelas e medidas não vêm no arquivo.
- PBI-014: a réplica de um PBIX salvo pelo Desktop perdia as tabelas calculadas, e a biblioteca oficial não acusava; os testes agora comparam a lista de tabelas.
- PBI-015: a segmentação de datas do exemplo gerado perdia o período ao atualizar; agora grava também as datas inicial e final, e o Desktop 2.161.851.0 manteve o período.
- PBI-012: a fixture Power BI abria no Desktop, mas não atualizava os dados. O modelo agora declara `powerBI_V3` e a fonte declara o tipo da coluna; projeto sem essa declaração de versão gera aviso na evidência. ENV-06 passou no Desktop 2.161.851.0 com a fixture corrigida.
- PBI-010: repetir um changeset com várias medidas na mesma tabela acusava conflito falso; agora a cópia é comparada com o resultado do changeset inteiro.
- PBI-009: o escritor Power BI as Code gerava TMDL que a biblioteca oficial da Microsoft recusava. Nomes com espaço agora recebem aspas, a descrição usa `///` e a expressão multilinha ganhou o recuo correto; a fixture também foi corrigida.
- CI-002: o harness deixou de presumir LF e sinais POSIX no Windows e trata a corrida do `taskkill` (código 128) verificando se o assistente saiu e se a porta fechou; nenhum código do produto foi alterado e nenhum teste foi pulado.
- `GENIE_REQUEST_TIMEOUT_MS` separa o timeout por chamada HTTP do timeout total do Genie.
- Nova recorrência do 503 foi diagnosticada somente por leitura: deployment íntegro e compute parado pela condição do workspace/conta. Nenhum restart foi executado sem autorização.
- Regressão com **215/215 testes**, 34 registros de histórico, lint, build e `npm audit` com **0 vulnerabilidades conhecidas**. O aceite Chrome do assistente passou em 1440/375 px, com navegação, gates, retomada, geração sintética e alvos mínimos de 44 px; o overflow móvel encontrado durante o harness foi corrigido e registrado em PBI-003. O P0 passou estruturalmente em ENV-01/runner Windows, ENV-03/macOS e ENV-09/Docker Linux/arm64; teste de usabilidade com pessoas, Desktop, execução DAX, números, RLS, demais visuais e relatórios reais permanecem `not-run`. GOV-001, PBI-005 e os aceites reais P1 bloqueados permanecem abertos.
- AUD-05: a leitura de arquivos Power BI saiu da thread principal do servidor e ganhou limite de tempo, memória e concorrência. Não foi medida com relatório real nem no Databricks Apps.
- AUD-10: a tela e a apresentação mostram a narrativa formatada; tabelas e indicadores usam números no padrão brasileiro; logo removido não volta; endereços desconhecidos levam ao início.
- AUD-11: perguntas longas no Teams recebem orientação em vez de um link que pode não abrir; o assistente chama o npm corretamente no Windows e prepara o runtime do HTML quando falta. Falta executar em Windows e em um tenant real.
- AUD-12: removidos componentes de interface e 43 dependências diretas sem uso, sem mudança de aparência.

## [Não versionado] — 2026-12-21

### Adicionado

- Classificação das respostas Genie como `query`, `text-only` ou `empty`, com estados vazios específicos e sem tabela fictícia para esclarecimentos.
- Contrato de rastreabilidade com IDs técnicos, descrições e contagens de anexos/consultas, além de referências determinísticas de `FROM`/`JOIN` no SQL; a extração é auxiliar e não representa linhagem oficial.
- Painel **Fontes e rastreabilidade**, recolhido por padrão no React e no HTML offline, com IDs, descrições, fontes e SQL sob demanda.
- Download **eval JSON** com pergunta, narrativa, colunas, contagens, SQL, fontes e IDs, sem linhas nem valores de KPIs; o conteúdo ainda exige revisão antes de compartilhamento.
- Harness `test:genie-trace:chrome` e bateria sanitizada GA-01 a GA-08 para aceite real, incluindo esclarecimento, consulta simples, outlier, fonte conhecida, vazio, continuação, nova análise e permissão negada, além de reconciliação independente.

### Corrigido

- Esclarecimentos e respostas somente textuais não são mais apresentados como se devessem conter resultado tabular; consulta sem linhas e resposta vazia têm estados distintos.
- O harness de rastreabilidade aguarda o encerramento do Chrome antes de remover o perfil temporário, eliminando a falha de limpeza `ENOTEMPTY` observada na primeira execução.
- TEST-001 separa o teste real de “próxima porta livre” do caso determinístico `+1`, eliminando a presunção de que a porta adjacente permaneceria livre durante a suíte paralela; o seletor do produto não foi alterado.

### Validação local, conectada e limites

- Regressão final com **167/167 testes aprovados**, 29 registros de histórico válidos, lint, TypeScript/build e `npm audit` com **0 vulnerabilidades conhecidas**; permanece somente o aviso conhecido de chunk ECharts. Bateria focada com **17/17 testes aprovados**. O aceite Chrome final interceptou três respostas Genie simuladas — texto, consulta vazia e consulta com dados — sem conexão Databricks: estados vazios corretos, descrição original marcada como não validada no React/offline, SQL/fontes sob demanda, valor-armadilha ausente do eval, HTML sem rede e mobile sem overflow. Quatro capturas foram revisadas em `artifacts/genie-trace-validation-7766Wd/`.
- O deployment `deployment-da-matriz` ficou `RUNNING`/`ACTIVE`/`SUCCEEDED`, com uma réplica, sete variáveis, recurso Genie e escopo `genie` preservados. O aceite real GA-01 a GA-08 aprovou sete casos; GA-08 ficou `blocked` por não haver segunda identidade controlada, sem alteração de permissões ou bypass.
- GA-02 foi reconciliado por SQL independente no warehouse existente: cinco linhas, mesma ordem/valores e soma **55.713**. GA-05 preservou duas formulações que produziram uma linha com zero e só foi aprovado na consulta que realmente retornou zero linhas. Evidências em `artifacts/acceptance/deploy-genie-trace-2026-12-21/`.
- O aceite encontrou uma descrição original divergente da pergunta/SQL/dados e uma mensagem genérica para consulta sem linhas. A causa upstream da descrição não foi estabelecida; o app passou a rotulá-la como metadado não validado e a distinguir explicitamente zero linhas de valor zero.
- O deployment final `deployment-final` ficou `RUNNING`/`ACTIVE`/`SUCCEEDED`. GA-02 confirmou o aviso de descrição não validada; GA-05 confirmou zero linhas/KPIs, SQL com predicado e eval coerente. Uma tentativa intermediária de GA-05 retornou seis linhas porque o Genie omitiu o filtro e foi rejeitada/preservada antes da formulação aprovada. GENIE-003, GENIE-004 e DEPLOY-006 estão `published`.
- MemoryStore volátil com uma réplica é aceite de piloto, não persistência nem governança multiusuário; GOV-001 permanece aberto. Não houve criação de recursos, alteração de permissões, commit ou push.

## [Não versionado] — 2026-12-20

### Adicionado

- Estúdio local com cinco narrativas derivadas do mesmo `DashboardSpec`: **Números & indicadores**, **Storytelling técnico**, **Mista**, **Diretoria/executiva** e **Defesa de indicador**, esta última com os tons **Exaltar avanço** e **Sinalizar risco**.
- Detecção determinística de outliers por **1,5 × IQR**, com mínimo de quatro valores e exclusão de boxplot, waterfall e gauge; cada ponto é apresentado para investigação, sem presumir erro, causa ou impacto.
- Comparações aritméticas entre campos explícitos de realizado e meta, sem inferir favorabilidade; defesa de indicador sem alegações automáticas de causalidade, meta atingida ou dano certo.
- Prévia paginada e download de apresentação HTML autocontida, navegável por botões/teclado e imprimível em PDF pelo navegador, sem nova consulta, nova dependência ou chamada de LLM. Não é PPTX.
- Onze regressões e o harness `test:presentations:chrome`, cobrindo os cinco modos, defesa de risco, download, offline, rede e responsividade.

- Parser restrito para narrativa HTML offline, com negrito, itálico, código inline, quebras de linha e links HTTPS sem credenciais; HTML bruto, delimitadores incompletos e esquemas inseguros permanecem como texto, sem `innerHTML`.
- Aceites Chrome separados para massa sintética e cópia do HTML real v0.2.0, com narrativa, pesquisa, filtro, rede e viewport móvel sincronizado; o HTML real anterior é preservado.
- ADRs propostos para aquisição/reconciliação Power BI e sessões multiusuário, acompanhados de matrizes de suporte e de 14 casos de governança real.
- Seletor com seis versões do mesmo relatório após a geração, derivado localmente do `DashboardSpec` sem repetir Genie ou `POST /api/dashboards/generate`; dados, KPIs, narrativa, SQL, data e conversa permanecem preservados.
- Regras de compatibilidade para dispersão, gauge, radar, heatmap, treemap e fallbacks, preservando boxplot/waterfall e evitando interpretar receita como percentual apenas pela faixa numérica.
- Download da apresentação selecionada com o ID do modelo no nome e no payload, além do harness `test:variants:chrome` para rede, exportação, offline e responsividade.
- Harness `test:variants:real:chrome` para aplicar a interface local a um `DashboardSpec` real exportado, interceptando somente a geração inicial e verificando as seis versões sem novas consultas.
- Análise de adequação para D3, Netdata, Grafana, Rill, Lightdash, Evidence, Bruin, Superset, Metabase, frameworks Python e BI agêntico; nenhuma dependência ou integração externa foi adicionada.

### Corrigido

- Marcadores `**` da narrativa real são renderizados como negrito no runtime local, sem abrir execução de HTML ou rede.
- Parser puro e adaptador DOM separados para preservar os builds TypeScript de cliente e servidor.
- Harness do assistente de configuração sincroniza cada resposta com o prompt correspondente e fecha `stdin` somente ao final, eliminando a intermitência de `readline was closed` sem alterar as regras do produto.
- O pré-build do Apps não exige mais o histórico da raiz quando recebe somente o pacote `app/`; a validação continua obrigatória no repositório completo e no comando estrito `history:validate`. DEPLOY-005 cobre a falha inicial e suas regressões.

### Validação local, conectada e limites

- **131 testes aprovados** na regressão final, incluindo 11 de apresentações; lint, TypeScript/build e `npm audit` com 0 vulnerabilidades conhecidas. O aviso conhecido de chunk acima de 500 kB permanece.
- O aceite Chrome das apresentações percorreu os cinco modos (5, 7, 6, 5 e 5 lâminas), defesa de risco sem causalidade, download executivo com cinco lâminas e HTML offline com zero requisições externas. Desktop/mobile de 375 px não tiveram overflow e quatro capturas foram revisadas em `artifacts/presentation-validation-s0Pxoz/`.
- **120 testes aprovados** na regressão anterior de variantes, lint, TypeScript/build, `npm audit` com 0 vulnerabilidades conhecidas e Chrome sintético/real em 1440/375 px, sem requisições HTTP/HTTPS.
- O aceite local das variantes percorreu as seis apresentações com zero novas gerações, manteve os campos canônicos, baixou a versão analítica e abriu três gráficos offline sem rede; desktop/mobile e quatro capturas foram revisados.
- Após uma indisponibilidade inicial 503, o app existente foi iniciado com autorização, o login gerenciado foi concluído e a nova consulta Bakehouse respondeu HTTP 200, com cinco linhas e KPI 55.713. DEPLOY-004 foi encerrado como `published`; nenhum deployment ou configuração foi alterado nessa etapa.
- O HTML publicado das 15:05 passou em dados, pesquisa, filtro, responsividade e isolamento de rede, mantendo naquele snapshot a limitação conhecida de marcadores `**` na narrativa.
- O harness das variantes foi repetido com esse novo snapshot real: preservou os cinco produtos e o KPI 55.713 nas seis versões; o treemap analítico abriu offline com cinco linhas, narrativa em negrito e zero rede.
- A primeira publicação falhou no build por `ENOENT` do histórico fora do pacote, sem derrubar o deployment anterior. Após a correção, o deployment `01f1fca3fd961d048448c173fab4636f` ficou `RUNNING`/`ACTIVE`/`SUCCEEDED`; recursos, escopo `genie` e variáveis foram preservados.
- A consulta das 15:38 respondeu HTTP 200 com cinco linhas e KPI 55.713. As seis variantes publicadas preservaram o snapshot e executaram somente uma geração; o HTML analítico publicado passou sem rede e com cinco negritos, sem `**` visíveis. O smoke de importação do Power BI gerou prévia sintética sem regressão.
- O deployment `01f1fcd050ae1e6ebf4df5a6866fbb33` publicou as apresentações no app existente, com o mesmo Genie, escopo `genie`, cinco variáveis, quatro perguntas e marca pública. A consulta real das 20:55 respondeu HTTP 200 com cinco produtos e KPI 55.713; as cinco narrativas e os dois tons executaram somente uma geração, e o download não chamou o runtime do dashboard.
- O HTML executivo real abriu offline com cinco lâminas, navegação, valores do recorte, zero requisições externas e sem overflow em 1440/375 px; duas capturas foram revisadas. O estúdio conectado apresentou um outlier IQR em Golden Gate Ginger e manteve a defesa de risco condicional. Evidências em `artifacts/acceptance/deploy-presentations-2026-12-20/`.
- UX-001, UX-002, UX-003 e DEPLOY-005 estão `published`. As apresentações não geram PPTX. Não houve commit ou push. O aceite conectado usa uma identidade e não comprova segunda identidade, permissões diferentes ou reconciliação independente. Aquisição autônoma, OAuth Microsoft, store externo e réplicas continuam bloqueados e PBI-005/GOV-001 permanecem abertos.

## [Não versionado] — 2026-12-18

### Adicionado

- Inventário **Nomes completos dos visuais** no React e no blueprint Power BI, preservando títulos integrais fora do canvas; quebra responsiva de KPIs, títulos, valores e categorias longas e espaço dinâmico para rótulos de barras horizontais.
- Regressões de integridade visual para React, blueprint e ECharts, com aceite em desktop de 1440 px e celular de 375 px.
- Caminho `npm run setup:no-cli` com recomendação da melhor rota localmente configurada: Apps/BFF HTTPS já publicado, React+BFF com OAuth pronto ou HTML/demonstração. As alternativas permanecem disponíveis e nenhum recurso é criado.
- Fallback automático para o caminho Sem CLI quando `npm run setup` não encontra o Databricks CLI; `setup:html` agora também independe desse executável. Azure CLI e Teams CLI não são chamados.
- `npm run setup:auto`: orquestração sem perguntas com health check publicado/local, fallback técnico explícito, abertura do navegador, reutilização de instância saudável e servidor local vinculado ao assistente. `setup:auto -- --demo` força a demonstração sintética; 401/403 nunca acionam bypass de permissões.
- Testes de recomendação, escolha manual, validação HTTPS e execução real dos fluxos HTML/fallback com `PATH` sem o Databricks CLI.

- Laboratório **Importar Power BI** na fábrica agêntica, com upload autenticado de PBIX, PBIT e ZIP de PBIP.
- Importação em lote por múltiplos arquivos ou pasta PBIP, com até 12 relatórios/projetos, agrupamento de possíveis versões, observabilidade agregada e falhas isoladas por item.
- `PowerBIMigrationAssessment` v2 com baseline/fingerprint SHA-256, métricas de tabelas, joins, regras, indicadores e big numbers, além de partições, RLS, linhagem e objetos Databricks com nome triplo.
- Mapa Power BI ↔ Databricks por tabela, com caminho completo/incompleto e estado explícito `not-verified` para o Unity Catalog; nenhuma existência ou permissão é presumida.
- Recomendações determinísticas de performance, governança, ontologia e segurança, priorizadas por evidências e acompanhadas de referências oficiais.
- `PowerBIPerformanceEvidence` e comparativo por baseline para abertura do relatório e visuais, durações DAX opcionais, tolerâncias, ganhos/regressões/equivalências/pendências e download do resultado; o JSON bruto do Performance Analyzer ainda não é importado diretamente.
- Tempo real da análise estrutural no BFF, apresentado separadamente do tempo de abertura do Power BI e do destino.
- Matriz de homologação com evidências Power BI/destino, tolerâncias, diagnóstico de divergências, até três ciclos de correção estrutural e histórico de até 20 tentativas no download; números ausentes nunca viram zero e divergências não são mascaradas copiando o original.
- Contrato `PowerBIReportSpec` para páginas, visuais, posições, campos, filtros, tema, tabelas, colunas, medidas DAX, partições, relacionamentos, RLS e linhagem quando legíveis.
- Leitura seletiva em memória com limites de arquivo/ZIP, sem descompactar dados ou `DataModel` binário e sem persistir o arquivo.
- Estúdio **Planejar e simular** para Power BI sem acesso às origens: quatro modos de acesso declarados, estratégias as-is/seletiva/aprimoramento/redesenho e destinos React Apps, React+BFF, HTML, AI/BI e cópia PBIP/TMDL.
- Seleção de páginas, visuais e medidas com fechamento de dependências DAX, filtros, tabelas, colunas, joins e RLS; novas medidas/colunas planejadas sem mutar a baseline nem regravar PBIX.
- Gêmeo sintético local reproduzível, amostra JSON, seis layouts, prévia React e HTML interativo, integridade referencial e observabilidade de medidas avaliadas/não avaliadas. DAX simples é calculado apenas sobre a massa fictícia; expressões não suportadas permanecem sem valor.
- Script Python para `databrickslabs/dbldatagen`, com volume de carga separado da amostra, PK/FK e `WRITE_TO_UC = False`; nenhuma execução Spark ou gravação UC faz parte deste incremento.
- Matriz com **sete rotas**: manter Power BI + Databricks SQL, AI/BI + metric views, AI/BI publicado/incorporado, React + BFF, HTML offline, Genie + ontologia Power BI e transição híbrida.
- Endpoint de link Power BI/Fabric com validação e resposta explícita `501 POWERBI_ONLINE_NOT_CONFIGURED`; OAuth Microsoft não é simulado.
- Documento `docs/POWERBI-PARA-DATABRICKS.md` com projetos reutilizáveis, arquitetura, matriz, limites e referências; especificação e playbook atualizados.
- Revisão dos aceleradores `power-bi-on-databricks-quickstarts`, `databrickslabs/kasal` e `databricks-forge`, além das ideias de revisão humana e evidências de `gustocezar/fabrica-agentica-databricks`.
- Inventário GitHub atualizado para **205 repositórios** (194 ativos e 11 arquivados), incluindo `databricks-solutions/unity-gateway-budgets`; a triagem documental original de 204 projetos foi preservada e o novo README foi lido.
- Testes de PBIT/PBIR, PBIX legado, PBIP/TMDL, DAX, RLS, linhagem, API, blueprint, CSP e escape; validação local dos fixtures públicos Bakehouse.

### Corrigido

- Nomes longos não são mais truncados por reticências nos KPIs, títulos e metadados das prévias migradas; cabeçalho móvel, cartões e gráficos mantêm alinhamento e quebra de linha.
- O blueprint síncrono usa `try/catch` em vez de encadear `.catch()` em um retorno indefinido, eliminando o erro de execução detectado no Chrome.
- O assessment permanece montado quando sua aba está oculta; tempos importados e estado da homologação não são mais descartados ao alternar para modelo/linhagem e voltar.
- O blueprint offline remove URLs das referências de recomendações na cópia incorporada, preservando a política sem rede.
- O React e o runtime HTML distinguem amostra sintética limitada de resultado real limitado pelo BFF; seleção com páginas conserva filtros do relatório e colunas calculadas entre tabelas fecham os joins necessários.

### Validação local

- **106 testes aprovados** na regressão que inclui o laboratório Power BI, o comparativo de desempenho, o estúdio de migração/gêmeo sintético, a integridade visual e os fluxos Sem CLI/automáticos; lint, build e `npm audit` com 0 vulnerabilidades conhecidas. O `setup:auto --demo` foi executado sem Databricks CLI, respondeu HTTP 200 no health check e encerrou sem servidor remanescente.
- Aceite com PBIT de nomes longos e 11 visuais: React estrutural, dashboard React, blueprint e HTML offline verificados em 1440/375 px, sem overflow horizontal nem erros de console. Nomes completos ficam disponíveis no inventário e o blueprint não apresenta mais o erro de `.catch()` síncrono. Detalhes na seção 18 do aceite.
- Chrome offline: três canvas, pesquisa `1 de 5 linha(s) incorporadas`, filtro aplicado/restaurado e nenhuma requisição HTTP/HTTPS.
- Aceite do estúdio com PBIT: migração completa, seletiva, aprimoramento, redesenho e performance; downloads de plano/amostra/script/HTML, sintaxe Python aprovada e HTML sintético aberto offline. Desktop 1440 px e mobile 375 px sem overflow da página, console e HTTP sem erros. Detalhes na seção 15 do aceite.
- Aceite local do assessment v2 com PBIT e PBIP: seis recomendações, seis linhagens Databricks e 12 observações de performance por arquivo; evidência sintética com 2 ganhos, 1 regressão, 1 equivalência e 8 pendências, preservada ao alternar abas. Viewports 1440/375 px sem overflow da página, importação HTTP 200 e console sem erros. Detalhes na seção 14 do aceite.
- Aceite visual local anterior dos fixtures PBIT/PBIP, sete destinos, downloads e quatro viewports sem overflow horizontal; assessment com oito cartões, divergência numérica sintética diagnosticada, reconciliação em três tentativas, lote com versões e pasta PBIP sem falhas. Detalhes nas seções 11 e 12 do aceite.

### Validação no Databricks Apps

- Bundle validado e incremento publicado no app `text-to-dashboard` existente em 17 de dezembro de 2026; 26 arquivos enviados, nenhum removido e nenhum recurso de nuvem criado, alterado ou removido.
- App iniciado e tráfego comutado com sucesso. Workspace, Genie Space, escopo `genie`, marca padrão e quatro perguntas Bakehouse preservados.
- Fixture PBIT público importado pela interface publicada: baseline `5b1633268bcb97b8`, 1 página, 11 visuais, 6 tabelas, 51 colunas, 1 medida, 5 relacionamentos e 0 papéis RLS; assessment com oito cartões, 3 indicadores, 2 big numbers, 6 partições e 6 fontes Databricks.
- Evidência sintética importada no Apps resultou em **Escopo homologado**, comprovando o comportamento da matriz nessa massa de teste, não a reconciliação de valores reais.
- Lote PBIT + PBIP: duas baselines (`5b1633268bcb97b8` e `11a3d43a1cfbcad5`), zero grupos de versões e zero falhas, com ambos os relatórios sem dados. Evidências detalhadas na seção 13 do aceite.

### Limites explícitos

- O laboratório não estava no deploy v0.2.0; seu incremento posterior foi publicado e verificado no Databricks Apps em 17 de dezembro de 2026, com uma identidade e fixtures públicos.
- O incremento de recomendações, linhagem ampliada e comparativo de performance é local e ainda não foi publicado no Databricks Apps.
- Recomendações são propostas determinísticas, não mudanças executadas. O mapa Databricks não consulta o Unity Catalog e permanece `not-verified` até validação autenticada.
- O comparativo de performance depende de tempos fornecidos para origem e destino. O export bruto do Performance Analyzer ainda exige transcrição para o modelo canônico; tempo de análise estrutural não é tempo de abertura e ganho de performance não homologa valores.
- Não há dados reais conectados, tradução DAX completa/Power Query, publicação AI/BI ou migração de permissões. A avaliação local limita-se a agregações DAX simples sobre dados fictícios e não homologa produção. A reconciliação numérica usa evidências fornecidas; ainda não busca valores autonomamente no Power BI/DataModel e não persiste tentativas em banco.
- PBIX binário exige PBIT/PBIP, `pbixray` ou API para ampliar a extração; link privado exige OAuth Microsoft/consentimento.
- `@pbip-tools/tmdl-parser` é usado somente para leitura; seus serializers não são utilizados.

## [0.2.0] — 2026-12-17

### Corrigido

- IDs e colunas de ranking não são mais selecionados como medidas ou KPIs nos resultados do Genie.
- Rankings com “maior”, “maiores”, “top” ou “ranking” são ordenados no BFF pela primeira medida válida, sem depender de `ORDER BY` final no SQL.
- KPIs de medidas aditivas mostram soma das linhas retornadas e quantidade de linhas; medidas não aditivas informam “primeira linha” e “valor não agregado”.
- Dimensões múltiplas formam rótulos compostos, evitando ambiguidade entre pessoas ou categorias com o mesmo primeiro nome.
- Ano e trimestre formam um eixo completo, como `Q2/2024`; múltiplos períodos usam `seriesField` para separar categorias.
- Resultados com um único período usam barras por categoria, em vez de uma linha sem evolução temporal interpretável.
- O React apresenta `chart.note`, mantendo a explicação visual alinhada ao HTML offline.

### Adicionado

- Campo opcional `seriesField` em `ChartSpec`, compartilhado pelo React e pelo runtime HTML.
- Cinco regressões de apresentação Genie para AF-01 a AF-04.
- Script `npm run test:offline:chrome`, que abre o HTML automaticamente no Google Chrome via DevTools, valida três gráficos, pesquisa, filtro e ausência de rede externa e gera captura local.
- Seção de validação local v0.2.0 no aceite, sem apagar as evidências da rodada real anterior.
- Fluxograma Mermaid no README, apresentação técnica/gerencial da v0.2.0 e atualização da especificação e do playbook.

### Validação local

- 56 testes aprovados.
- Lint e build aprovados na regressão final; o build mantém o aviso conhecido de chunk ECharts acima de 500 kB.
- `npm audit`: 0 vulnerabilidades conhecidas nas dependências instaladas.
- HTML sintético aberto automaticamente no Chrome headless, com três canvas, pesquisa `1 de 5 linha(s) incorporadas`, filtro aplicado/restaurado e nenhuma requisição HTTP/HTTPS.
- Cenário trimestral sintético: seis produtos em Q2/2024, soma 66.471 e gráfico `bar-horizontal`.

### Validação real no Databricks Apps

- Build v0.2.0 publicado no mesmo app, com o mesmo Genie Space e escopo `genie`; as quatro perguntas Bakehouse foram restauradas como sugestões iniciais.
- Quatro gerações reais concluídas com HTTP 200, sem truncamento: produtos 55.713 em cinco linhas, franquias 18.960 em cinco, clientes 2.634 em cinco e trimestre 66.471 em seis.
- IDs fora das medidas/KPIs, rankings ordenados, clientes com nome composto e trimestre de período único com barras por produto confirmados no Apps.
- HTML real baixado e aberto automaticamente no Chrome headless: um canvas, seis linhas, pesquisa `1 de 6 linha(s) incorporadas`, filtro `Tokyo Tidbits` aplicado/restaurado e nenhuma requisição HTTP/HTTPS.

### Pendente e não validado por este release

- Segunda identidade, acesso negado controlado, isolamento real de sessões/conversas, 401/403/429, timeout e resultado vazio reais.
- Auditoria persistente, store externo de sessões, ontologia formal e demais requisitos de produção distribuída.
- Revisão do calendário fiscal (AF-06), melhoria da recomendação por intenção (AF-05), renderização de Markdown da narrativa no HTML e aceites pendentes dos canais Teams/AI/BI.

## [0.1.0] — 2026-12-16

### Adicionado

- Pesquisa e catálogo funcional de 204 repositórios das organizações `databrickslabs` e `databricks-solutions`.
- Galeria com seis modelos e 18 gráficos sintéticos.
- MVP React + BFF com texto livre, três recomendações, seis modelos, Genie, OAuth/OBO, Databricks Apps e HTML interativo offline.
- Personalização de marca, perguntas iniciais configuráveis, seleção assistida de modalidade e busca de porta livre.
- Teams fase 1 com Adaptive Card + link autenticado e documentação comparativa dos canais oficiais/customizados.
- Especificação de reconstrução, playbook do usuário e roteiros de configuração/aceite.

### Evidência real histórica

- Deploy no Databricks Apps e quatro perguntas Bakehouse executadas com uma identidade.
- As quatro respostas retornaram dados, SQL, narrativa, tabela e gráfico sem truncamento, classificadas como **aptas com restrições** devido a AF-01 a AF-04 e demais limites registrados no aceite.
