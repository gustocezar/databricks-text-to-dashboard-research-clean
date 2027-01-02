# Databricks Text-to-Dashboard

**Da pergunta ao painel, do Power BI ao Databricks, com cada número conferido.**

Versão `0.2.0` · [Como instalar](#modelos-de-instalação) · [Apresentação do projeto](apresentacoes/README.md) · [Notas da versão](CHANGELOG.md) · [O que falta](TODO.md) · [Licença MIT](LICENSE)

## Resumo

O projeto resolve duas situações:

- **Tenho uma pergunta.** A pessoa escreve o que quer saber e escolhe um entre três modelos sugeridos. O Databricks Genie consulta os dados com o login dela, e sai um painel em React, um HTML que abre sem internet ou uma apresentação.
- **Tenho um relatório no Power BI.** O arquivo é lido, convertido para SQL e metric views e recriado em Power BI, HTML e React. Cada visual só é aprovado quando os números do Databricks são iguais aos do Power BI e o HTML é igual ao original.

| O que já foi provado, com dados fictícios ou públicos | Resultado |
|---|---|
| Consultas SQL convertidas, no Databricks gratuito | 68 de 68 iguais ao Power BI |
| Consultas comparadas com o Power BI Desktop | 4.053 de 4.057 iguais; 4 recusadas com motivo |
| Respostas da Genie, depois de ajustar a instrução | 24 de 24 certas |
| Situações de teste do kit, no Linux e no Windows | 44 de 44 |
| Testes do aplicativo | 349 aprovados e 1 pulado fora do Windows |

**O que falta:** rodar o kit com um relatório real da empresa. É um MVP controlado, ainda não aprovado para produção nem para uso por várias pessoas.

## O que o framework entrega

São nove entregas, e a pessoa escolhe quais quer.

| | Entrega | O que é |
|---|---|---|
| **Para usar** | App | Pergunta em texto vira painel, com o login da pessoa |
| | Power BI | Cópia editável do relatório |
| | HTML | Painel, relatório ou catálogo em um arquivo, sem internet |
| | React | O mesmo relatório ou catálogo como projeto, para a equipe continuar |
| | Apresentação | Cinco narrativas do mesmo resultado, em HTML ou PDF |
| **Para sustentar** | Camada de dados | Visões SQL, metric views, acesso por linha e mapa de tabelas |
| | Genie | Espaço com perguntas já conferidas e selo nas respostas |
| **Para confiar** | Prova por visual | Mostra, gráfico por gráfico, se o número bate com o Power BI |
| | Método com agentes | Sete skills, roteiro, gates, comandos e memória de erros |

**Ainda não entrega:** pipeline de dados (ingestão, agenda e camadas bronze, prata e ouro), que é a próxima evolução sugerida; painel nativo AI/BI, que sai só como plano; e dados vivos no HTML e no React que vêm do Power BI. O cartão para o Teams está pronto, mas nunca rodou em um Teams real.

## Macro fluxo

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/macro-fluxo-escuro.svg">
  <img src="docs/assets/macro-fluxo-claro.svg" width="100%" alt="Fluxo animado com dois caminhos. A pergunta em texto passa pela escolha do modelo, pelo Databricks e pela conferência, e vira painel. O relatório do Power BI é convertido e recriado, passa pela prova visual por visual e vira um relatório novo. A consulta aprovada na prova vira selo nas respostas.">
</picture>

O caminho verde parte de uma pergunta; o laranja, de um relatório. A animação para quando o sistema pede movimento reduzido. Há também um [fluxograma técnico detalhado](docs/DETALHES-DO-PROJETO.md#fluxograma-técnico).

## Fluxo agêntico

A pessoa pede e aceita. O agente de código, como o Copilot ou o Claude, carrega uma skill por etapa, segue o [roteiro](docs/ROTEIRO-COPILOT-ENTREGA.md) e roda os comandos. Cada etapa termina em um gate: passou, segue; não passou, corrige e repete.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/fluxo-agentico-escuro.svg">
  <img src="docs/assets/fluxo-agentico-claro.svg" width="100%" alt="Fluxo agêntico animado. A pessoa responsável pede ao agente de código, que usa a memória de erros e aciona cinco etapas: preparar, entender, converter, provar e entregar. Cada etapa tem skill, comandos, saída e um gate. Quando o gate não passa, o agente consulta a memória, corrige e repete a etapa.">
</picture>

| Gate | Skill e comandos | Quando usar | O que esperar | Para ir ao próximo |
|---|---|---|---|---|
| 1. Preparar | [`preparar-ambiente`](.claude/skills/preparar-ambiente/SKILL.md): `setup`, `npm test` | No primeiro dia e depois de mudar o código | App aberto e testes verdes | Para só converter, cópia na `main` sem mudanças; para mudar código, testes, lint e build sem erro |
| 2. Entender | [`entender-relatorio`](.claude/skills/entender-relatorio/SKILL.md): `powerbi:mapa` | Antes de converter | Tabelas, ligações e a origem de cada uma | A pessoa confirma o arquivo que vale e o piloto |
| 3. Converter | [`converter-relatorio`](.claude/skills/converter-relatorio/SKILL.md): kit, `powerbi:databricks`, `powerbi:extrair` | Com a origem conhecida | SQL, metric views, réplica, HTML e React | Cada medida convertida, ou fora do escopo com motivo |
| 4. Provar | [`provar-numeros`](.claude/skills/provar-numeros/SKILL.md): `powerbi:comparar`, `powerbi:conferir` | Depois de converter | Prova por visual e a lista do que falta | Números e tela iguais, visual por visual |
| 5. Entregar | [`entregar-relatorio`](.claude/skills/entregar-relatorio/SKILL.md): `setup:apps`, `powerbi:alterar` | Com a prova completa | Pacote escolhido e Genie com selo | A pessoa responsável aceita por escrito |

Duas skills servem a todos os gates: [`conduzir-entrega`](.claude/skills/conduzir-entrega/SKILL.md) descobre a etapa atual e chama a skill certa, e [`corrigir-erro`](.claude/skills/corrigir-erro/SKILL.md) busca na memória de erros, corrige com teste e registra. O kit faz converter, recriar e comparar pelas telas, sem comandos.

**Modo autônomo:** para não aprovar cada passo, a pessoa autoriza uma vez com `npm run entrega:autorizar`, e o agente repete converter, comparar e corrigir até ficar pronto para o aceite ou até sobrar só o que depende dela. Login, criar no Databricks, publicar e aceitar continuam com a pessoa. Veja o [roteiro](docs/ROTEIRO-COPILOT-ENTREGA.md#modo-autônomo-você-autoriza-uma-vez). Testado com dados fictícios.

**Como usar as skills:** abra o Copilot CLI ou o Claude Code na pasta do repositório e peça `Use a skill /conduzir-entrega`, ou descreva o que precisa. Os dois leem `.claude/skills`, sem instalar nada; no Copilot, `/skills list` mostra a lista. Nenhuma skill libera permissões sozinha. Uma [proteção](docs/PROTECAO-DOS-AGENTES.md) bloqueia ou pergunta antes de ações perigosas e anota um rastro local, sem nomes nem valores; `npm run agentes:protecao`, na pasta `app`, troca ou desliga. As duas ferramentas encontraram as sete skills em teste; falta usá-las com um relatório real.

| Time | Papel | Comece por | Gate |
|---|---|---|---|
| Engenheiro de dados | Confere a origem, revisa SQL e metric views, define o acesso | [Linhagem, SQL e Genie](docs/POWERBI-LINHAGEM-SQL-E-GENIE.md) | 2 e 3 |
| Analista de dados | Roda o kit e confere números e tela | [Guia do kit](kit-databricks/LEIA-ME.md) | 4 |
| Engenheiro de IA | Ensina a Genie, acompanha o selo, mantém skills, regras e memória dos agentes | [AGENTS.md](AGENTS.md) e [memória de erros](melhoria-continua/README.md) | 4, na Genie |
| FDE, que implanta junto com a área | Escolhe o piloto, resolve acesso e TI, conduz ao aceite | [Roteiro de entrega](docs/ROTEIRO-COPILOT-ENTREGA.md) | 1 e 5 |

## Apresentação

Todo o projeto está em uma apresentação só, com um índice central que leva a cada parte.

| Abrir | Como funciona |
|---|---|
| [PDF](apresentacoes/apresentacao-unica/apresentacao-unica.pdf) | Abre aqui mesmo, no GitHub. No leitor de PDF, os links do índice funcionam. |
| [HTML animado](apresentacoes/apresentacao-unica/apresentacao-unica.html) | Baixe o arquivo e abra no navegador. Não precisa de internet. Setas avançam, `I` volta ao índice e `1` a `5` abrem as partes. |

| Parte | Para quem | O que mostra | Versão separada |
|---|---|---|---|
| 1. Entregas e agentes | Times de dados, análise, IA e FDE | O que o framework entrega, os módulos, o fluxo agêntico e os gates | Só na apresentação única |
| 2. Conceitos | Quem decide | O valor do projeto, sem termos técnicos | [HTML](apresentacoes/conceitos-executivo/conceitos-executivo.html) |
| 3. Módulos e comandos | Quem usa ou mantém | O que cada parte faz e o que esperar de cada comando | [PowerPoint](apresentacoes/modulos-e-comandos/modulos-e-comandos.pptx) |
| 4. Estado e provas | Quem aprova | O que foi provado e o que falta | [PowerPoint](apresentacoes/text-to-dashboard-v020/text-to-dashboard-v020.pptx) |
| 5. Tempo e commits | Quem acompanha | Horas e entregas de 15 a 27/12/2026 | [PowerPoint](apresentacoes/esforco-tempo-e-commits/esforco-tempo-e-commits.pptx) |

## Modelos de instalação

São seis formas de instalar. Escolha pelo que você precisa fazer; dá para usar mais de uma.

| Modelo | Use quando | O que exige | O que já foi provado | O que falta |
|---|---|---|---|---|
| **1. Demonstração** | Quer conhecer o projeto | Node 22.12 ou mais novo | Abriu no Windows e no Linux | Nada: os dados são inventados |
| **2. Kit no Windows** | Tem um relatório do Power BI para converter | Windows com Edge e acesso ao relatório. Não pede administrador nem Node | 44 de 44 situações de teste, com serviços simulados | Rodar com um relatório real |
| **3. Databricks Apps** | A área vai perguntar em texto e receber painéis | Workspace com Apps, Databricks CLI e espaço da Genie | Publicado; 4 de 4 perguntas reais certas, com uma pessoa | Testar com várias pessoas |
| **4. App no seu computador** | Vai desenvolver ou testar com o seu login | Node, espaço da Genie e um OAuth App, criado por administrador da conta | Testes automáticos | Um login real |
| **5. Servidor próprio, com Docker** | A empresa não usa Databricks Apps | Docker, HTTPS, OAuth App e, para várias pessoas, Redis | A imagem abriu no Linux | Publicar em um servidor real |
| **6. Agentes de código** | O Copilot ou o Claude vai conduzir a migração | Copilot CLI ou Claude Code e a cópia do repositório; Node para os comandos | As duas ferramentas encontraram as sete skills | Usar com um relatório real |

**Por onde começar:** para conhecer, o modelo 1. Para o relatório da empresa, o 2, com o 6 se o Copilot for conduzir. Para levar o app à área, o 3: é o único já publicado e conferido no Databricks.

### Como instalar cada um

Baixe o repositório em ZIP ou com `git clone`. Os comandos rodam na pasta `app`.

**1. Demonstração**

```bash
npm ci
npm run setup:auto -- --demo
```

**2. Kit no Windows:** extraia o ZIP e abra `kit-databricks/INICIAR.cmd`. Siga o [guia do kit](kit-databricks/LEIA-ME.md). Se a empresa só aceita scripts assinados, a TI segue o [guia para a TI](kit-databricks/PARA-A-TI.md).

**3. Databricks Apps**, também no Databricks gratuito:

```bash
npm ci
npm run setup:apps
```

O login é no navegador, e nada é criado antes de a pessoa digitar `CRIAR`. Veja o [roteiro do Free Edition](docs/SIMULACAO-FREE-EDITION.md).

**4. App no seu computador**

```bash
npm ci
npm run setup:local
npm run dev
```

**5. Servidor próprio, com Docker**

```bash
docker build -t text-to-dashboard .
```

Para executar a imagem com HTTPS, sessão e login, siga as [instruções do contêiner](app/README.md#executar-em-contêiner-docker). Para só ver a demonstração em Docker, use `--target local`.

**6. Agentes de código:** abra o Copilot CLI ou o Claude Code na raiz do repositório e peça `Use a skill /conduzir-entrega`. Nada mais é instalado.

**Não sabe qual modo do app usar?** Rode `npm run setup`: ele consulta o seu Databricks só para leitura e recomenda um. Se o app já estiver publicado, `npm run setup:no-cli` guarda o endereço e não instala nada no Databricks. Os detalhes estão na [configuração assistida](docs/CONFIGURACAO-ASSISTIDA.md).

O Teams não é uma instalação separada: é um cartão com link que se soma ao modelo 5 e ainda não rodou em um Teams real. Veja [Entrega e Teams](docs/ENTREGA-E-TEAMS.md).

## Índice

### Usar

| Quero | Abrir |
|---|---|
| Escolher como instalar | [Modelos de instalação](#modelos-de-instalação) |
| Perguntar, escolher um modelo e exportar | [Playbook do usuário](docs/PLAYBOOK-USUARIO.md) |
| Levar um relatório do Power BI para o Databricks | [Kit do trabalho](kit-databricks/LEIA-ME.md) |
| Revisar e assinar o kit, na TI | [Guia para a TI](kit-databricks/PARA-A-TI.md) |
| Acompanhar os quatro relatórios com o Copilot | [Roteiro do Copilot](docs/ROTEIRO-COPILOT-ENTREGA.md) |
| Comparar modelos de painel | [Galeria de modelos](galeria-modelos/README.md) |
| Testar no Databricks gratuito | [Roteiro do Free Edition](docs/SIMULACAO-FREE-EDITION.md) |
| Entregar por Teams, link ou arquivo | [Entrega e Teams](docs/ENTREGA-E-TEAMS.md) |

### Entender e manter

| Assunto | Abrir |
|---|---|
| Aplicativo: código, rotas e comandos | [app/README.md](app/README.md) |
| Arquitetura e contratos completos | [Especificação de reconstrução](docs/ESPECIFICACAO-RECONSTRUCAO.md) |
| DAX para SQL, metric views, comparação e Genie | [Linhagem, SQL e Genie](docs/POWERBI-LINHAGEM-SQL-E-GENIE.md) |
| Recriar e homologar a partir do PBIX | [Recriar e homologar](docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md) |
| As sete rotas de migração | [Power BI para Databricks](docs/POWERBI-PARA-DATABRICKS.md) |
| Alterar um relatório por código | [Power BI as Code](docs/POWERBI-AS-CODE-EVIDENCIAS.md) |
| Decisões de arquitetura | [docs/adr](docs/adr) |
| Erros já resolvidos | [Memória de erros](melhoria-continua/README.md) |
| Regras para agentes de IA | [AGENTS.md](AGENTS.md) |

### Acompanhar

| Assunto | Abrir |
|---|---|
| Pendências e próximo passo | [TODO.md](TODO.md) |
| Mudanças por versão | [CHANGELOG.md](CHANGELOG.md) |
| Provas e aceite | [Aceite funcional e de governança](docs/ACEITE-FUNCIONAL-GOVERNANCA.md) |
| Plano até a versão madura | [Plano de evolução](docs/PLANO-EVOLUCAO-VERSAO-MADURA.md) |
| Testes que dependem de outras máquinas e pessoas | [Validação externa](docs/ROTEIRO-VALIDACAO-EXTERNA.md) |
| Cada entrega em detalhe e histórico das evidências | [Detalhes do projeto](docs/DETALHES-DO-PROJETO.md) |

### Pesquisa de origem

| Assunto | Abrir |
|---|---|
| Comparação de alternativas e arquiteturas | [Relatório completo](relatorio-dashboards-html-databricks.md) |
| O que fazem os 205 repositórios analisados | [Catálogo funcional](catalogo-funcional-repositorios-databricks.md) |
| Ferramentas do ecossistema | [Análise de melhorias](docs/ANALISE-MELHORIAS-ECOSSISTEMA-2026-12.md) |

## Pastas

| Pasta | Conteúdo |
|---|---|
| `.claude/skills/` | Skills para o Copilot e o Claude |
| `.claude/hooks/` | Proteção e rastro dos agentes |
| `app/` | Aplicativo React, servidor e comandos `powerbi:*` |
| `kit-databricks/` | Kit para o Windows do trabalho |
| `apresentacoes/` | Apresentação única e versões separadas |
| `docs/` | Guias, especificação, decisões e provas |
| `galeria-modelos/` | Seis modelos com 18 gráficos de exemplo |
| `melhoria-continua/` | Erros, causas e soluções registradas |
| `experimentos/` | Comparação Graphify e Whyloom, ainda não executada |
| `powerbi-models/` | Conferência de prontidão do experimento |

## Segurança

Senhas e tokens do Databricks ficam no servidor e não chegam ao navegador. Cada consulta usa o login da pessoa, e o Unity Catalog decide o que ela pode ver. O HTML exportado é uma cópia dos dados daquele momento: não pede login, não atualiza e não pode ser revogado depois de baixado.

## Licença

O código e os documentos deste repositório estão sob a [licença MIT](LICENSE). Componentes de terceiros mantêm as próprias licenças:

- ECharts: Apache 2.0 ([texto](galeria-modelos/public/vendor/echarts.LICENSE));
- cliente do Power BI, da Microsoft: MIT ([texto](kit-databricks/painel/powerbi-client-LICENSE.txt));
- Xpress9, da Microsoft: MIT ([texto](app/server/vendor/xpress9/LICENSE)).
