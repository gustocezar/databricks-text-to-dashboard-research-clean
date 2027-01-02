# Memória de erros e melhoria contínua

Esta pasta é a memória operacional do projeto. Ela evita repetir investigações e soluções já testadas, preserva o raciocínio e transforma cada correção em prevenção verificável.

Ela **não substitui** testes automatizados, aceite funcional, changelog ou observabilidade. Cada mecanismo tem um papel:

| Mecanismo | Pergunta respondida |
|---|---|
| `registros.json` | O que aconteceu, por quê, o que foi tentado e como evitar repetição? |
| Testes automatizados | A mesma falha técnica voltou? |
| `docs/ACEITE-FUNCIONAL-GOVERNANCA.md` | Qual evidência comprova o comportamento no ambiente? |
| `CHANGELOG.md` | O que mudou em cada versão? |
| Telemetria e futuros alertas | O problema está ocorrendo agora, com qual frequência e impacto? |

## Duplo diamante obrigatório

Cada registro percorre quatro fases. É permitido voltar uma etapa quando uma hipótese falha; não é permitido apagar a tentativa frustrada.

1. **Descobrir — divergir:** sintomas, ambiente, identidade sem dados pessoais desnecessários, versão, evidências, impacto e hipóteses alternativas.
2. **Definir — convergir:** reprodução mínima, causa raiz, fatores contribuintes e diferença entre sintoma, causa e consequência.
3. **Desenvolver — divergir:** opções consideradas, tentativas que falharam, solução escolhida, trade-offs e teste preventivo.
4. **Entregar — convergir:** validação local, deploy quando houver, smoke test, documentação, monitoramento e critério de encerramento.

## Como consultar antes de trabalhar

Na raiz do repositório:

```bash
cd app
npm run history:search -- "nomes truncados"
npm run history:search -- "deploy variáveis perguntas genéricas"
npm run history:search -- "readline CLI"
```

Também é possível listar ou abrir um registro:

```bash
npm run history -- list
npm run history -- show DEPLOY-002
npm run history:validate
```

A busca ignora maiúsculas e acentos e procura em sintomas, causa, solução, fases, evidências e histórico. Um resultado é uma **hipótese priorizada**, não autorização para aplicar uma correção sem confirmar que o contexto é o mesmo.

## Regras para não errar duas vezes

1. Pesquise por sintoma, mensagem de erro, área e causa suspeita antes de investigar do zero.
2. Se o problema já existir, **reabra ou complemente o mesmo ID**. Não crie duplicata apenas porque aconteceu em outra data.
3. Registre tentativas rejeitadas e o motivo. Isso evita repetir uma solução que parece óbvia, mas já falhou.
4. Em reincidência, incremente `occurrences`, acrescente um item em `history`, registre o novo contexto e revise a causa raiz; não finja que a solução anterior nunca existiu.
5. Toda correção definitiva precisa de teste automatizado ou aceite reproduzível. “Funcionou na minha tela” não encerra o problema.
6. Não registre tokens, segredos, conteúdo de `.env`, dados empresariais ou informações pessoais. Use IDs técnicos somente quando necessários para reproduzir o ambiente.
7. Evidências devem usar caminhos relativos do repositório. Artefatos locais podem ser citados, mas não são versionados.
8. Uma limitação conhecida permanece `open` até existir implementação e evidência. Documentação não conta como correção.

## Estados

- `open`: problema ou limitação confirmada, ainda sem correção completa.
- `investigating`: reprodução e definição da causa em andamento.
- `validated-local`: correção validada localmente, ainda não publicada.
- `published`: correção publicada e verificada no ambiente previsto.
- `monitoring`: entrega concluída, aguardando janela de observação.
- `resolved`: encerrado com evidência e prevenção; pode ser reaberto.
- `reopened`: o mesmo problema reapareceu; o histórico anterior deve ser conservado.

## Formato e manutenção

O arquivo `registros.json` é a fonte de verdade legível por pessoas e agentes. Cada item contém:

- `id`, `title`, `status`, `areas`, `symptoms` e `occurrences`;
- `root_cause` e as quatro fases de `double_diamond`;
- `solution`, `prevention`, `evidence` e `regression`;
- `history`, uma linha do tempo imutável de eventos relevantes.

`npm test` e `npm run build` validam automaticamente o esquema, IDs duplicados, estados, fases e histórico. Ao adicionar um registro, execute também uma busca para confirmar que ele pode ser encontrado pelos sintomas prováveis.

## Índice — 96 registros

| ID | Problema | Estado |
|---|---|---|
| GENIE-001 | IDs, medidas, rankings, categorias e períodos apresentados incorretamente | validated-local |
| GENIE-002 | Recomendação genérica, limites dispersos e calendário fiscal sem validação | open |
| GENIE-003 | Resposta textual parecia resultado tabular e não havia rastreabilidade/exportação de eval | published |
| GENIE-004 | Descrição original do Genie divergia da pergunta, do SQL e dos dados | published |
| PBI-001 | Assessment perdia estado ao alternar abas | validated-local |
| PBI-002 | Mensagem de truncamento confundia amostra sintética e limite do BFF | validated-local |
| PBI-003 | Nomes truncados e desalinhamento nas prévias | validated-local |
| PBI-004 | Blueprint chamava `.catch()` em função síncrona | validated-local |
| PBI-005 | Aquisição autônoma de valores e reconciliação completa ainda ausentes | open |
| SETUP-001 | Ausência do Databricks CLI bloqueava a configuração | validated-local |
| DEPLOY-001 | Perfil padrão apontava para outro workspace | published |
| DEPLOY-002 | Código enviado sem ativação e deploy direto sem variáveis | published |
| DEPLOY-003 | JSON com vírgulas rejeitado por `--var` do bundle | published |
| DEPLOY-004 | Aplicativo publicado parado impedia o login gerenciado | reopened |
| DEPLOY-005 | Build do Apps exigia histórico fora do pacote do aplicativo | published |
| DEPLOY-006 | Bundle do Apps não declarava o aceite obrigatório de sessão volátil | published |
| GOV-001 | Governança multiusuário e persistência de sessões incompletas | open |
| UX-001 | Narrativa HTML exibe marcadores Markdown | validated-local |
| UX-002 | Resultado ficava limitado ao modelo escolhido antes da consulta | published |
| UX-003 | Resultado não oferecia narrativas para diferentes públicos e decisões | published |
| HISTORY-001 | Busca do histórico apontava para o diretório errado | validated-local |
| TEST-001 | Teste real de porta presumia que a porta seguinte estaria sempre livre | validated-local |
| EXP-001 | Dimensionamento da campanha subestimou a matriz de harnesses | validated-local |
| EXP-002 | Verificação G02 rejeitava links legítimos do cache e do interpretador | validated-local |
| EXP-003 | Datas YAML sem aspas impediam a validação dos registros Whyloom | validated-local |
| EXP-004 | Verificação G03 classificava stubs externos como nós semânticos | validated-local |
| EXP-005 | Aceite Whyloom produzia YAML inválido ao verificar lista vazia | validated-local |
| EXP-006 | Validação do manifesto não detectava troca de ordem entre execuções | validated-local |
| EXP-007 | Quoting inválido no workflow impedia a execução correta do Python | published |
| CI-001 | Alterações do aplicativo não acionavam uma cadeia completa de CI | published |
| PBI-007 | Gerador dbldatagen produzia SQL e Python inseguros para nomes e valores especiais | validated-local |
| PBI-008 | Blueprint Power BI expunha código do modelo no HTML | validated-local |
| PBI-011 | Análise de arquivo Power BI bloqueava o servidor para as demais pessoas | validated-local |
| UX-004 | Tela React divergia do HTML em números, logo e rotas | validated-local |
| TEAMS-001 | Pergunta longa no Teams gerava link que podia não abrir | validated-local |
| DEPS-001 | Componentes e dependências sem uso inflavam a instalação | validated-local |
| CI-002 | Harness Windows falhava por CRLF e encerramento de processo específico do SO | validated-local |
| PBI-009 | TMDL gerado era recusado pela biblioteca oficial da Microsoft | validated-local |
| PBI-010 | Repetir changeset com várias medidas na mesma tabela acusava conflito falso | validated-local |
| PBI-012 | Projeto Power BI sintético abria no Desktop, mas não atualizava os dados | validated-local |
| PBI-013 | Réplica de Power BI sem o período, sem DAX e com layout diferente | validated-local |
| PBI-014 | Réplica do PBIX perdia as tabelas calculadas | validated-local |
| PBI-015 | Segmentação de datas gerada por código perdia o período ao atualizar | validated-local |
| PBI-016 | Relatório ligado a modelo publicado não gerava réplica | validated-local |
| PBI-017 | Origem de tabela escrita em uma linha era perdida na leitura do TMDL | validated-local |
| PBI-018 | Divisão de moeda saía com mais casas no SQL do que no Power BI | validated-local |
| PBI-019 | Regra de acesso por linha sumia ao ler o modelo em TMSL | validated-local |
| OPS-001 | Contratos 413 ambíguos e logs 500 podiam expor detalhes internos | validated-local |
| VIS-001 | Gráficos perdiam valores duplicados e heatmap dependia de posições fixas | validated-local |
| KIT-001 | INICIAR.cmd aberto pelo PowerShell 7 ignorava a exigência de assinatura | validated-local |
| GOV-002 | Análises de relatórios reais estavam versionadas | validated-local |
| PBI-020 | Tabela ou coluna bloqueada para um papel aparecia na visão do Databricks | validated-local |
| PBI-021 | Conversão aprovava comparação vazia e gerava SQL que podia mudar o número | validated-local |
| KIT-003 | Comparação visual aprovava o que não tinha sido visto por inteiro | validated-local |
| KIT-004 | Kit não explicava rede com proxy, pasta de rede e pasta só de leitura | validated-local |
| PBI-022 | Consulta ao Power BI Desktop ignorava a regra de scripts do computador | validated-local |
| PBI-023 | Selo da Genie caía ao trocar o filtro e se mantinha com resultado cortado | validated-local |
| PBI-024 | Papel que não podia ser lido sumia e a visão saía sem regra de acesso | validated-local |
| PBI-025 | Espaço no fim do texto e texto vazio eram tratados de forma diferente do Power BI | validated-local |
| PBI-026 | PBIX cortado dava erro interno e o modelo aberto não tinha limite | validated-local |
| KIT-005 | Execução longa do kit parava para outro login | validated-local |
| PBI-027 | Resposta certa da Genie ficava sem conferência pelo nome da coluna | validated-local |
| PBI-028 | Genie aplicava o filtro do relatório em pergunta sem nenhum filtro | validated-local |
| PBI-029 | Linha não reconhecida no papel TMDL abria todas as linhas | validated-local |
| PBI-030 | Painel da Genie somava médias e contagens distintas | validated-local |
| PBI-031 | Texto terminado em espaço na fórmula nunca batia no Databricks | validated-local |
| PBI-032 | Resposta da Genie em partes aparecia como completa | validated-local |
| KIT-006 | Kit sem resultado único por visual | validated-local |
| PBI-033 | Apresentação em PDF perdia os avisos | validated-local |
| KIT-007 | Matriz aprovada sem conferir os totais no Databricks | validated-local |
| KIT-008 | Tabela do HTML saía sem a linha de Total | validated-local |
| KIT-009 | Conteúdo da visão criada pelo kit não era conferido | validated-local |
| TEST-002 | Teste das versões no Chrome esperava número sem separador de milhar | validated-local |
| PBI-034 | Lista com zero contava também as linhas sem valor | validated-local |
| PBI-035 | Relacionamento sem tradução bloqueava medidas que não o usavam | validated-local |
| PBI-036 | Relatório e modelo de versões diferentes não eram avisados | validated-local |
| PBI-037 | Visuais com N maiores ou filtro sobre medida ficavam sem conferência | validated-local |
| PBI-038 | ALLSELECTED, SELECTEDVALUE e HASONEVALUE eram recusados | validated-local |
| PBI-039 | Formas comuns de DAX continuavam recusadas | validated-local |
| PBI-040 | Filtros da tela sobre a mesma tabela eram tratados separados | validated-local |
| PBI-041 | Filtro de medida e N maiores no mesmo visual ficavam pendentes | validated-local |
| PBI-042 | Calendário por fórmula e data relativa bloqueavam o relatório | validated-local |
| PBI-043 | PBIX grande não podia ser lido pelos comandos | validated-local |
| PBI-044 | 29 de fevereiro e lista calculada paravam ou eram recusados | validated-local |
| KIT-011 | Cancelamento de consulta longa não era testado | validated-local |
| KIT-012 | Kit recusava PBIX acima de 300 MB | validated-local |
| KIT-010 | Parada no meio perdia as consultas já feitas | validated-local |
| PBI-045 | Medida que repete a linha do visual derrubava o visual inteiro | validated-local |
| PBI-046 | Data relativa usava o fuso do computador contra relatório publicado | validated-local |
| PBI-047 | Motivo da falha ao ler o modelo de PBIX grande se perdia | validated-local |
| KIT-013 | Catálogo não destacava os filtros gravados no relatório | validated-local |
| CI-003 | Testes do Windows e do kit não rodavam na main | validated-local |
| AGT-001 | Proteção dos agentes deixava passar duas formas de comando | validated-local |
| AGT-002 | Teste exigia o PowerShell 7 e prendia o gate 1 | validated-local |
| SETUP-002 | setup:auto desistia com o servidor já pronto | validated-local |
| PBI-048 | Prazo da análise contava a abertura da thread e podia derrubar o servidor | validated-local |
