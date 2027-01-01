# Databricks Text-to-Dashboard

**Da pergunta ao painel, do Power BI ao Databricks, com cada número conferido.**

Versão `0.2.0` · [Apresentação do projeto](apresentacoes/README.md) · [Notas da versão](CHANGELOG.md) · [O que falta](TODO.md) · [Licença MIT](LICENSE)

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
| Testes do aplicativo | 347 aprovados e 1 pulado fora do Windows |

**O que falta:** rodar o kit com um relatório real da empresa. É um MVP controlado, ainda não aprovado para produção nem para uso por várias pessoas.

## Macro fluxo

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/macro-fluxo-escuro.svg">
  <img src="docs/assets/macro-fluxo-claro.svg" width="100%" alt="Fluxo animado com dois caminhos. A pergunta em texto passa pela escolha do modelo, pelo Databricks e pela conferência, e vira painel. O relatório do Power BI é convertido e recriado, passa pela prova visual por visual e vira um relatório novo. A consulta aprovada na prova vira selo nas respostas.">
</picture>

O caminho verde parte de uma pergunta; o laranja, de um relatório. A animação para quando o sistema pede movimento reduzido. Há também um [fluxograma técnico detalhado](docs/DETALHES-DO-PROJETO.md#fluxograma-técnico).

## Apresentação

As quatro apresentações do projeto agora estão em uma só, com um índice central que leva a cada parte.

| Abrir | Como funciona |
|---|---|
| [PDF](apresentacoes/apresentacao-unica/apresentacao-unica.pdf) | Abre aqui mesmo, no GitHub. No leitor de PDF, os links do índice funcionam. |
| [HTML animado](apresentacoes/apresentacao-unica/apresentacao-unica.html) | Baixe o arquivo e abra no navegador. Não precisa de internet. Setas avançam, `I` volta ao índice e `1` a `4` abrem as partes. |

| Parte | Para quem | O que mostra | Versão separada |
|---|---|---|---|
| 1. Conceitos | Quem decide | O valor do projeto, sem termos técnicos | [HTML](apresentacoes/conceitos-executivo/conceitos-executivo.html) |
| 2. Módulos e comandos | Quem usa ou mantém | O que cada parte faz e o que esperar de cada comando | [PowerPoint](apresentacoes/modulos-e-comandos/modulos-e-comandos.pptx) |
| 3. Estado e provas | Quem aprova | O que foi provado e o que falta | [PowerPoint](apresentacoes/text-to-dashboard-v020/text-to-dashboard-v020.pptx) |
| 4. Tempo e commits | Quem acompanha | Horas e entregas de 15 a 27/12/2026 | [PowerPoint](apresentacoes/esforco-tempo-e-commits/esforco-tempo-e-commits.pptx) |

## Começar

**Ver a demonstração, com dados inventados e sem Databricks** (Node 22.12 ou mais novo):

```bash
cd app
npm ci
npm run setup:auto -- --demo
```

**Converter um relatório do Power BI no trabalho:** baixe o repositório em ZIP, extraia e abra `kit-databricks/INICIAR.cmd`. O kit roda no Windows, sem instalar nada. Siga o [guia do kit](kit-databricks/LEIA-ME.md).

**Ligar ao Databricks:** rode `npm run setup`, na pasta `app`, e siga a [configuração assistida](docs/CONFIGURACAO-ASSISTIDA.md).

## Índice

### Usar

| Quero | Abrir |
|---|---|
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
