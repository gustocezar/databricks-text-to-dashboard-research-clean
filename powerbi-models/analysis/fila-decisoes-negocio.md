# Fila de decisões de negócio — revisão A1

**Estado:** pronto para revisão humana; 20 decisões continuam pendentes. Nenhuma consolidação foi aprovada automaticamente.

Foram preparadas opções para 17 tabelas, duas medidas divergentes e o recorte do piloto. Há 20 direções selecionadas; uma opção escolhida não conclui a decisão sem as evidências exigidas e o aceite do responsável.

## Como conduzir a revisão

1. Revisar primeiro as medidas bloqueantes, a fato de propostas, o calendário e o contêiner de indicadores.
2. Escolher a página piloto por valor de negócio e viabilidade comprovada, não apenas pela contagem de visuais.
3. Registrar `selectedOption` após a escolha humana e manter `decision=null` até que as evidências exigidas sejam aceitas.
4. Manter objetos separados sempre que granularidade, relacionamentos ou significado não estiverem reconciliados.
5. Não interpretar uma opção escolhida como autorização de nuvem, aquisição online, modelo ou deploy.

## Ordem sugerida de revisão

| Ordem | ID | Objeto | Prioridade | Responsável |
|---:|---|---|---|---|
| 1 | MEASURE-018 | Conversão de Valor de Prêmio de Propostas Assinadas em Não Pagas | blocking | `pending-domain-owner` |
| 2 | MEASURE-019 | Data de Atualização | blocking | `pending-domain-owner` |
| 3 | TABLE-017 | fato_propostas_vida | high | `pending-domain-owner` |
| 4 | TABLE-001 | Calendário | high | `pending-domain-owner` |
| 5 | TABLE-007 | Indicadores | high | `pending-domain-owner` |
| 6 | PILOT-001 | RELATORIO-A.pbit | blocking | `pending-product-and-domain-owner` |
| 7 | TABLE-002 | Catálogo | normal | `pending-domain-owner` |
| 8 | TABLE-003 | Corretores | normal | `pending-domain-owner` |
| 9 | TABLE-016 | Produto | normal | `pending-domain-owner` |
| 10 | TABLE-014 | Periodicidade | normal | `pending-domain-owner` |
| 11 | TABLE-006 | Forma de Pagamento | normal | `pending-domain-owner` |
| 12 | TABLE-011 | Parceria | normal | `pending-domain-owner` |
| 13 | TABLE-005 | Filial | normal | `pending-domain-owner` |
| 14 | TABLE-015 | Ponto de Venda | normal | `pending-domain-owner` |
| 15 | TABLE-012 | Parâmetro | normal | `pending-domain-owner` |
| 16 | TABLE-013 | Parâmetro Propostas | normal | `pending-domain-owner` |
| 17 | TABLE-004 | DateTableTemplate_f40777d5-17e0-44b3-94f9-00448fdd7ee7 | normal | `pending-domain-owner` |
| 18 | TABLE-008 | LocalDateTable_215dcac6-9301-402f-9f55-378bfb7863f5 | normal | `pending-domain-owner` |
| 19 | TABLE-009 | LocalDateTable_25ed8b92-24c8-43c1-94ed-197131d0b609 | normal | `pending-domain-owner` |
| 20 | TABLE-010 | LocalDateTable_72b6b4de-d8ac-4003-a96e-a820603a9ada | normal | `pending-domain-owner` |

## Decisões e opções

### 01. MEASURE-018 — Conversão de Valor de Prêmio de Propostas Assinadas em Não Pagas

- **Classificação observada:** `conflict-requires-business-decision`
- **Decisão necessária:** Definir se as variantes permanecem separadas, recebem nomes/versões distintos ou uma será substituída; registrar definição de negócio e valores esperados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="keep-separated-explicit-names"`.
- **Opções para análise:**

#### `keep-separated-explicit-names` — Manter variantes separadas com nomes explícitos

- **Quando cabe:** Quando as regras representam conceitos ou contextos diferentes.
- **Evidência obrigatória:** Definição de negócio, granularidade, contexto de filtro e valores esperados de cada variante.

#### `version-and-migrate-with-deprecation` — Criar versão governada e migrar com descontinuação controlada

- **Quando cabe:** Quando uma nova definição canônica for aprovada e for necessário preservar histórico.
- **Evidência obrigatória:** Owner, versão, prazo, impacto nos relatórios, reconciliação e plano de rollback.

#### `replace-one-after-owner-approval` — Substituir uma variante somente após aceite formal

- **Quando cabe:** Quando o responsável comprovar que uma definição deve prevalecer nos dois relatórios.
- **Evidência obrigatória:** Aceite de domínio, comparação original/destino e registro das divergências resolvidas.

### 02. MEASURE-019 — Data de Atualização

- **Classificação observada:** `conflict-requires-business-decision`
- **Decisão necessária:** Definir se as variantes permanecem separadas, recebem nomes/versões distintos ou uma será substituída; registrar definição de negócio e valores esperados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="keep-separated-explicit-names"`.
- **Opções para análise:**

#### `keep-separated-explicit-names` — Manter variantes separadas com nomes explícitos

- **Quando cabe:** Quando as regras representam conceitos ou contextos diferentes.
- **Evidência obrigatória:** Definição de negócio, granularidade, contexto de filtro e valores esperados de cada variante.

#### `version-and-migrate-with-deprecation` — Criar versão governada e migrar com descontinuação controlada

- **Quando cabe:** Quando uma nova definição canônica for aprovada e for necessário preservar histórico.
- **Evidência obrigatória:** Owner, versão, prazo, impacto nos relatórios, reconciliação e plano de rollback.

#### `replace-one-after-owner-approval` — Substituir uma variante somente após aceite formal

- **Quando cabe:** Quando o responsável comprovar que uma definição deve prevalecer nos dois relatórios.
- **Evidência obrigatória:** Aceite de domínio, comparação original/destino e registro das divergências resolvidas.

### 03. TABLE-017 — fato_propostas_vida

- **Classificação observada:** `canonical-candidate-with-relationship-or-measure-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="separate-until-reconciled"`.
- **Opções para análise:**

#### `canonical-after-grain-and-relationship-approval` — Aprovar objeto canônico após reconciliação

- **Quando cabe:** Quando granularidade, chaves, fontes, relacionamentos e valores forem compatíveis.
- **Evidência obrigatória:** Granularidade, chaves, cardinalidade, direção de filtro e reconciliação no mesmo contexto.

#### `core-with-report-extensions` — Adotar núcleo comum com extensões por relatório

- **Quando cabe:** Quando houver núcleo comum, mas relacionamentos ou atributos específicos.
- **Evidência obrigatória:** Lista do núcleo e das extensões, dependências e testes de regressão por relatório.

#### `separate-until-reconciled` — Manter modelos separados até concluir a reconciliação

- **Quando cabe:** Quando a compatibilidade ainda não estiver comprovada.
- **Evidência obrigatória:** Bloqueios, responsáveis e critérios para uma futura consolidação.

### 04. TABLE-001 — Calendário

- **Classificação observada:** `core-plus-extension-candidate-requires-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="separate-models"`.
- **Opções para análise:**

#### `core-with-report-extensions` — Adotar núcleo comum com extensões por relatório

- **Quando cabe:** Quando o significado compartilhado coexistir com colunas ou relacionamentos específicos.
- **Evidência obrigatória:** Núcleo, extensões, granularidade, chaves, relacionamentos e valores reconciliados.

#### `separate-models` — Preservar estruturas separadas por relatório

- **Quando cabe:** Quando o reuso trouxer risco semântico ou não houver benefício comprovado.
- **Evidência obrigatória:** Justificativa de domínio e dependências que devem permanecer isoladas.

#### `canonical-single-model` — Unificar em um único objeto governado

- **Quando cabe:** Somente quando todas as ocorrências forem semanticamente equivalentes.
- **Evidência obrigatória:** Compatibilidade completa, aceite de domínio e homologação de valores e interações.

### 05. TABLE-007 — Indicadores

- **Classificação observada:** `measure-container-not-a-canonical-dimension`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="reconcile-measure-by-measure"`.
- **Opções para análise:**

#### `reconcile-measure-by-measure` — Reconciliar medida por medida

- **Quando cabe:** Quando o contêiner reunir regras diferentes que não formam uma dimensão.
- **Evidência obrigatória:** Catálogo de medidas, dependências, formatos, granularidade e owners.

#### `separate-measure-containers-by-report` — Manter contêineres separados por relatório

- **Quando cabe:** Quando as regras forem específicas de cada contexto.
- **Evidência obrigatória:** Classificação das medidas e ausência de compartilhamento implícito.

#### `versioned-shared-measure-catalog` — Criar catálogo compartilhado e versionado somente para medidas aprovadas

- **Quando cabe:** Quando houver medidas reutilizáveis já reconciliadas.
- **Evidência obrigatória:** Decisões por medida, versões, testes e plano de descontinuação.

### 06. PILOT-001 — RELATORIO-A.pbit

- **Classificação observada:** `preferred-candidate-not-yet-approved`
- **Decisão necessária:** Escolher uma página e os indicadores essenciais da fatia vertical; confirmar filtros, identidades, interações e exclusões do escopo.
- **Estado:** `pending-product-and-domain-owner`; `decision=null`; `selectedOption="page-ordinal-0"`.
- **Opções para análise:**

#### `page-ordinal-0` — Avaliar a página Implantação como fatia vertical

- **Quando cabe:** A página contém 55 visuais na extração estrutural; prioridade de negócio e dependências precisam ser confirmadas.
- **Evidência obrigatória:** Indicadores, filtros, identidades, interações, dados governados e exclusões aprovados para a página.

#### `page-ordinal-1` — Avaliar a página Ativos & Cancelados como fatia vertical

- **Quando cabe:** A página contém 55 visuais na extração estrutural; prioridade de negócio e dependências precisam ser confirmadas.
- **Evidência obrigatória:** Indicadores, filtros, identidades, interações, dados governados e exclusões aprovados para a página.

#### `page-ordinal-2` — Avaliar a página Perfil como fatia vertical

- **Quando cabe:** A página contém 50 visuais na extração estrutural; prioridade de negócio e dependências precisam ser confirmadas.
- **Evidência obrigatória:** Indicadores, filtros, identidades, interações, dados governados e exclusões aprovados para a página.

### 07. TABLE-002 — Catálogo

- **Classificação observada:** `core-plus-extension-candidate-requires-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="separate-models"`.
- **Opções para análise:**

#### `core-with-report-extensions` — Adotar núcleo comum com extensões por relatório

- **Quando cabe:** Quando o significado compartilhado coexistir com colunas ou relacionamentos específicos.
- **Evidência obrigatória:** Núcleo, extensões, granularidade, chaves, relacionamentos e valores reconciliados.

#### `separate-models` — Preservar estruturas separadas por relatório

- **Quando cabe:** Quando o reuso trouxer risco semântico ou não houver benefício comprovado.
- **Evidência obrigatória:** Justificativa de domínio e dependências que devem permanecer isoladas.

#### `canonical-single-model` — Unificar em um único objeto governado

- **Quando cabe:** Somente quando todas as ocorrências forem semanticamente equivalentes.
- **Evidência obrigatória:** Compatibilidade completa, aceite de domínio e homologação de valores e interações.

### 08. TABLE-003 — Corretores

- **Classificação observada:** `core-plus-extension-candidate-requires-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="separate-models"`.
- **Opções para análise:**

#### `core-with-report-extensions` — Adotar núcleo comum com extensões por relatório

- **Quando cabe:** Quando o significado compartilhado coexistir com colunas ou relacionamentos específicos.
- **Evidência obrigatória:** Núcleo, extensões, granularidade, chaves, relacionamentos e valores reconciliados.

#### `separate-models` — Preservar estruturas separadas por relatório

- **Quando cabe:** Quando o reuso trouxer risco semântico ou não houver benefício comprovado.
- **Evidência obrigatória:** Justificativa de domínio e dependências que devem permanecer isoladas.

#### `canonical-single-model` — Unificar em um único objeto governado

- **Quando cabe:** Somente quando todas as ocorrências forem semanticamente equivalentes.
- **Evidência obrigatória:** Compatibilidade completa, aceite de domínio e homologação de valores e interações.

### 09. TABLE-016 — Produto

- **Classificação observada:** `core-plus-extension-candidate-requires-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="separate-models"`.
- **Opções para análise:**

#### `core-with-report-extensions` — Adotar núcleo comum com extensões por relatório

- **Quando cabe:** Quando o significado compartilhado coexistir com colunas ou relacionamentos específicos.
- **Evidência obrigatória:** Núcleo, extensões, granularidade, chaves, relacionamentos e valores reconciliados.

#### `separate-models` — Preservar estruturas separadas por relatório

- **Quando cabe:** Quando o reuso trouxer risco semântico ou não houver benefício comprovado.
- **Evidência obrigatória:** Justificativa de domínio e dependências que devem permanecer isoladas.

#### `canonical-single-model` — Unificar em um único objeto governado

- **Quando cabe:** Somente quando todas as ocorrências forem semanticamente equivalentes.
- **Evidência obrigatória:** Compatibilidade completa, aceite de domínio e homologação de valores e interações.

### 10. TABLE-014 — Periodicidade

- **Classificação observada:** `core-plus-extension-candidate-requires-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="separate-models"`.
- **Opções para análise:**

#### `core-with-report-extensions` — Adotar núcleo comum com extensões por relatório

- **Quando cabe:** Quando o significado compartilhado coexistir com colunas ou relacionamentos específicos.
- **Evidência obrigatória:** Núcleo, extensões, granularidade, chaves, relacionamentos e valores reconciliados.

#### `separate-models` — Preservar estruturas separadas por relatório

- **Quando cabe:** Quando o reuso trouxer risco semântico ou não houver benefício comprovado.
- **Evidência obrigatória:** Justificativa de domínio e dependências que devem permanecer isoladas.

#### `canonical-single-model` — Unificar em um único objeto governado

- **Quando cabe:** Somente quando todas as ocorrências forem semanticamente equivalentes.
- **Evidência obrigatória:** Compatibilidade completa, aceite de domínio e homologação de valores e interações.

### 11. TABLE-006 — Forma de Pagamento

- **Classificação observada:** `core-plus-extension-candidate-requires-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="separate-models"`.
- **Opções para análise:**

#### `core-with-report-extensions` — Adotar núcleo comum com extensões por relatório

- **Quando cabe:** Quando o significado compartilhado coexistir com colunas ou relacionamentos específicos.
- **Evidência obrigatória:** Núcleo, extensões, granularidade, chaves, relacionamentos e valores reconciliados.

#### `separate-models` — Preservar estruturas separadas por relatório

- **Quando cabe:** Quando o reuso trouxer risco semântico ou não houver benefício comprovado.
- **Evidência obrigatória:** Justificativa de domínio e dependências que devem permanecer isoladas.

#### `canonical-single-model` — Unificar em um único objeto governado

- **Quando cabe:** Somente quando todas as ocorrências forem semanticamente equivalentes.
- **Evidência obrigatória:** Compatibilidade completa, aceite de domínio e homologação de valores e interações.

### 12. TABLE-011 — Parceria

- **Classificação observada:** `core-plus-extension-candidate-requires-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="separate-models"`.
- **Opções para análise:**

#### `core-with-report-extensions` — Adotar núcleo comum com extensões por relatório

- **Quando cabe:** Quando o significado compartilhado coexistir com colunas ou relacionamentos específicos.
- **Evidência obrigatória:** Núcleo, extensões, granularidade, chaves, relacionamentos e valores reconciliados.

#### `separate-models` — Preservar estruturas separadas por relatório

- **Quando cabe:** Quando o reuso trouxer risco semântico ou não houver benefício comprovado.
- **Evidência obrigatória:** Justificativa de domínio e dependências que devem permanecer isoladas.

#### `canonical-single-model` — Unificar em um único objeto governado

- **Quando cabe:** Somente quando todas as ocorrências forem semanticamente equivalentes.
- **Evidência obrigatória:** Compatibilidade completa, aceite de domínio e homologação de valores e interações.

### 13. TABLE-005 — Filial

- **Classificação observada:** `canonical-candidate-with-relationship-or-measure-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="separate-until-reconciled"`.
- **Opções para análise:**

#### `canonical-after-grain-and-relationship-approval` — Aprovar objeto canônico após reconciliação

- **Quando cabe:** Quando granularidade, chaves, fontes, relacionamentos e valores forem compatíveis.
- **Evidência obrigatória:** Granularidade, chaves, cardinalidade, direção de filtro e reconciliação no mesmo contexto.

#### `core-with-report-extensions` — Adotar núcleo comum com extensões por relatório

- **Quando cabe:** Quando houver núcleo comum, mas relacionamentos ou atributos específicos.
- **Evidência obrigatória:** Lista do núcleo e das extensões, dependências e testes de regressão por relatório.

#### `separate-until-reconciled` — Manter modelos separados até concluir a reconciliação

- **Quando cabe:** Quando a compatibilidade ainda não estiver comprovada.
- **Evidência obrigatória:** Bloqueios, responsáveis e critérios para uma futura consolidação.

### 14. TABLE-015 — Ponto de Venda

- **Classificação observada:** `canonical-candidate-with-relationship-or-measure-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="separate-until-reconciled"`.
- **Opções para análise:**

#### `canonical-after-grain-and-relationship-approval` — Aprovar objeto canônico após reconciliação

- **Quando cabe:** Quando granularidade, chaves, fontes, relacionamentos e valores forem compatíveis.
- **Evidência obrigatória:** Granularidade, chaves, cardinalidade, direção de filtro e reconciliação no mesmo contexto.

#### `core-with-report-extensions` — Adotar núcleo comum com extensões por relatório

- **Quando cabe:** Quando houver núcleo comum, mas relacionamentos ou atributos específicos.
- **Evidência obrigatória:** Lista do núcleo e das extensões, dependências e testes de regressão por relatório.

#### `separate-until-reconciled` — Manter modelos separados até concluir a reconciliação

- **Quando cabe:** Quando a compatibilidade ainda não estiver comprovada.
- **Evidência obrigatória:** Bloqueios, responsáveis e critérios para uma futura consolidação.

### 15. TABLE-012 — Parâmetro

- **Classificação observada:** `core-plus-extension-candidate-requires-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="preserve-per-report"`.
- **Opções para análise:**

#### `preserve-per-report` — Preservar parâmetros por relatório

- **Quando cabe:** Quando comportamento, campos ou interações dependerem do contexto local.
- **Evidência obrigatória:** Dependências, visuais afetados e testes das interações.

#### `shared-definition-with-local-behavior` — Compartilhar definição e preservar comportamento local

- **Quando cabe:** Quando a estrutura for comum, mas o uso variar por relatório.
- **Evidência obrigatória:** Contrato comum, comportamento local e homologação das interações.

#### `replace-after-interaction-equivalence` — Substituir por componente governado após equivalência

- **Quando cabe:** Quando um componente comum reproduzir todo o comportamento necessário.
- **Evidência obrigatória:** Matriz de interações, valores e regressão nos relatórios afetados.

### 16. TABLE-013 — Parâmetro Propostas

- **Classificação observada:** `core-plus-extension-candidate-requires-review`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="preserve-per-report"`.
- **Opções para análise:**

#### `preserve-per-report` — Preservar parâmetros por relatório

- **Quando cabe:** Quando comportamento, campos ou interações dependerem do contexto local.
- **Evidência obrigatória:** Dependências, visuais afetados e testes das interações.

#### `shared-definition-with-local-behavior` — Compartilhar definição e preservar comportamento local

- **Quando cabe:** Quando a estrutura for comum, mas o uso variar por relatório.
- **Evidência obrigatória:** Contrato comum, comportamento local e homologação das interações.

#### `replace-after-interaction-equivalence` — Substituir por componente governado após equivalência

- **Quando cabe:** Quando um componente comum reproduzir todo o comportamento necessário.
- **Evidência obrigatória:** Matriz de interações, valores e regressão nos relatórios afetados.

### 17. TABLE-004 — DateTableTemplate_f40777d5-17e0-44b3-94f9-00448fdd7ee7

- **Classificação observada:** `technical-hidden`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="preserve-technical-per-report"`.
- **Opções para análise:**

#### `preserve-technical-per-report` — Preservar a estrutura técnica por relatório

- **Quando cabe:** Quando dependências ou resultados ainda exigirem a tabela técnica.
- **Evidência obrigatória:** Dependências, interações e comprovação de que ela não será exposta como dimensão de negócio.

#### `replace-with-governed-calendar-after-equivalence` — Substituir pelo calendário governado após equivalência

- **Quando cabe:** Quando todas as dependências puderem usar o calendário comum sem alterar resultados.
- **Evidência obrigatória:** Mapa de dependências, relacionamentos, valores e interações antes/depois.

#### `exclude-from-business-layer` — Excluir da camada semântica de negócio, preservando dependências necessárias

- **Quando cabe:** Quando a tabela for somente técnica e não precisar aparecer ao usuário.
- **Evidência obrigatória:** Confirmação de uso técnico e ausência de perda funcional.

### 18. TABLE-008 — LocalDateTable_215dcac6-9301-402f-9f55-378bfb7863f5

- **Classificação observada:** `technical-hidden`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="preserve-technical-per-report"`.
- **Opções para análise:**

#### `preserve-technical-per-report` — Preservar a estrutura técnica por relatório

- **Quando cabe:** Quando dependências ou resultados ainda exigirem a tabela técnica.
- **Evidência obrigatória:** Dependências, interações e comprovação de que ela não será exposta como dimensão de negócio.

#### `replace-with-governed-calendar-after-equivalence` — Substituir pelo calendário governado após equivalência

- **Quando cabe:** Quando todas as dependências puderem usar o calendário comum sem alterar resultados.
- **Evidência obrigatória:** Mapa de dependências, relacionamentos, valores e interações antes/depois.

#### `exclude-from-business-layer` — Excluir da camada semântica de negócio, preservando dependências necessárias

- **Quando cabe:** Quando a tabela for somente técnica e não precisar aparecer ao usuário.
- **Evidência obrigatória:** Confirmação de uso técnico e ausência de perda funcional.

### 19. TABLE-009 — LocalDateTable_25ed8b92-24c8-43c1-94ed-197131d0b609

- **Classificação observada:** `technical-hidden`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="preserve-technical-per-report"`.
- **Opções para análise:**

#### `preserve-technical-per-report` — Preservar a estrutura técnica por relatório

- **Quando cabe:** Quando dependências ou resultados ainda exigirem a tabela técnica.
- **Evidência obrigatória:** Dependências, interações e comprovação de que ela não será exposta como dimensão de negócio.

#### `replace-with-governed-calendar-after-equivalence` — Substituir pelo calendário governado após equivalência

- **Quando cabe:** Quando todas as dependências puderem usar o calendário comum sem alterar resultados.
- **Evidência obrigatória:** Mapa de dependências, relacionamentos, valores e interações antes/depois.

#### `exclude-from-business-layer` — Excluir da camada semântica de negócio, preservando dependências necessárias

- **Quando cabe:** Quando a tabela for somente técnica e não precisar aparecer ao usuário.
- **Evidência obrigatória:** Confirmação de uso técnico e ausência de perda funcional.

### 20. TABLE-010 — LocalDateTable_72b6b4de-d8ac-4003-a96e-a820603a9ada

- **Classificação observada:** `technical-hidden`
- **Decisão necessária:** Confirmar significado, granularidade, chaves, relacionamentos e se haverá núcleo comum, extensões ou modelos separados.
- **Estado:** `pending-domain-owner`; `decision=null`; `selectedOption="preserve-technical-per-report"`.
- **Opções para análise:**

#### `preserve-technical-per-report` — Preservar a estrutura técnica por relatório

- **Quando cabe:** Quando dependências ou resultados ainda exigirem a tabela técnica.
- **Evidência obrigatória:** Dependências, interações e comprovação de que ela não será exposta como dimensão de negócio.

#### `replace-with-governed-calendar-after-equivalence` — Substituir pelo calendário governado após equivalência

- **Quando cabe:** Quando todas as dependências puderem usar o calendário comum sem alterar resultados.
- **Evidência obrigatória:** Mapa de dependências, relacionamentos, valores e interações antes/depois.

#### `exclude-from-business-layer` — Excluir da camada semântica de negócio, preservando dependências necessárias

- **Quando cabe:** Quando a tabela for somente técnica e não precisar aparecer ao usuário.
- **Evidência obrigatória:** Confirmação de uso técnico e ausência de perda funcional.
