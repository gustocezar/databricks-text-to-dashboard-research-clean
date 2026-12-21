# ADR PBI-006 — arquitetura de destino e transição híbrida

**Status:** proposto para o recorte; não aprovado para migração, provisionamento ou deploy  
**Data:** 2026-12-20  
**Backlog:** A2  
**Depende de:** aceite das decisões A1, escopo do piloto, validação autenticada de linhagem/permissões e revisão de segurança

## 1. Contexto

Os quatro PBITs têm 21 páginas, 1.085 visuais, 254 medidas e `containsData=false`. A extração recuperou 47 fontes Databricks candidatas, mas não verificou existência, owners ou privilégios no Unity Catalog. As 20 direções A1 estão selecionadas, porém nenhuma decisão de negócio foi marcada como aprovada. A página **Implantação** de `[Vida] Clientes` é a proposta de piloto, não um escopo homologado.

O produto já oferece React + BFF + Genie, HTML offline e uma baseline estrutural Power BI. Isso não comprova paridade visual, valores, interações, RLS/OLS ou desempenho. Não se deve escolher um destino universal nem desligar os relatórios originais antes das evidências.

## 2. Decisão proposta

Adotar **transição híbrida por recorte**, com três responsabilidades separadas:

1. **Power BI + Databricks SQL** permanece como caminho de continuidade e referência de fidelidade para os relatórios existentes. Nenhum arquivo, dataset, refresh ou relatório original será alterado por esta proposta.
2. **React + BFF no Databricks Apps** permanece como experiência customizada de texto livre, escolha de layout, variantes e apresentações. O BFF usa Genie/OBO e não recebe SQL arbitrário do navegador. React + BFF externo continua disponível quando portal/bot independente for requisito, com os gates de store e operação de GOV-001.
3. **AI/BI + metric views** é rota de avaliação incremental somente para objetos semanticamente aprovados e quando houver benefício demonstrado de governança/reuso. Não haverá núcleo compartilhado nesta fase, pois as direções A1 preservam modelos separados até reconciliação.

O **HTML interativo** continua sendo distribuição/snapshot e blueprint, nunca substituto de uma experiência conectada governada.

Esta é uma direção de arquitetura para preparação do piloto. Não declara vencedor universal, não aprova o recorte e não autoriza mudanças de nuvem.

## 3. Comparação das rotas

| Critério | Power BI + Databricks SQL | AI/BI + metric views | React + BFF | Transição híbrida |
|---|---|---|---|---|
| Fidelidade dos relatórios atuais | Maior ponto de partida; DAX e interações precisam ser medidos | Depende de cobertura de visuais, DAX e interações | Exige reconstrução e equivalência por visual | Preserva referência enquanto recortes são comprovados |
| Texto livre e escolha de layout | Não atende ao fluxo customizado deste projeto | Genie pode complementar; não reproduz automaticamente o estúdio | Já implementado no escopo controlado | React atende sem forçar reconstrução imediata dos quatro relatórios |
| Semântica reutilizável | Depende do modelo existente | Potencial após A1 e reconciliação | Depende do Genie/governança; não cria semântica por inferência | Adota somente objetos aprovados, sem núcleo prematuro |
| Visuais/interações existentes | Referência original | Cobertura a verificar | 14 tipos no contrato; seis mapeamentos Genie atuais; avançados pendentes | Evita promessa de paridade e mantém exclusões explícitas |
| Segurança | Depende de tenant, gateway, identidade e RLS/OLS | UC e identidade precisam ser verificadas | OAuth/OBO; token do Apps somente na requisição | Exige contexto e identidade equivalentes em cada evidência |
| Operação | Refresh/gateway e publicação já exigem operação própria | Refresh, metric views e publicação a definir | BFF, sessões, logs, store e deploy | Coexistência e rollback por recorte |
| Custo/complexidade | Mantém duas plataformas se a origem já for Databricks | Migração e validação semântica | Desenvolvimento e operação customizados | Maior coordenação temporária, menor risco de corte prematuro |

Nenhuma célula representa medição de desempenho ou custo. Esses valores permanecem `null` até observação equivalente.

## 4. Aplicação por relatório

| Relatório | Direção proposta | Condição para avançar |
|---|---|---|
| `[Vida] Clientes` | Power BI como referência; React + BFF para a fatia de texto livre; avaliação nativa somente após A1 | Aprovar página/indicadores, dependências e evidências da baseline `a3fdd0c0353ff3a0` |
| `[Vida] Implantação` | Manter separado de Clientes até reconciliar fato, medidas e relações | Reusar apenas objetos aprovados; sem herdar o aceite do piloto |
| `[Vida] Cotação` | Tratar como contexto próprio, com 140 medidas e seis páginas | Resolver calendário, parâmetros, medidas divergentes e 200 visuais não mapeados |
| `Relatório D` | Domínio de qualidade separado; não tratá-lo como extensão automática de Vida | Verificar fontes de qualidade, data de execução, 31 relacionamentos e regras próprias |

## 5. Linhagem e núcleo semântico

A linhagem candidata está em `powerbi-models/analysis/linhagem-uc-proposta.json`. Todo objeto tem estado `not-verified`, `owner=null` e privilégios desconhecidos. O mapa extraído não é linhagem oficial do Unity Catalog.

Antes de qualquer consulta ou construção real:

1. fixar `baselineId` e `sourceFingerprint` do recorte;
2. verificar existência, tipo, owner, atualidade e privilégios com identidade autorizada;
3. confirmar granularidade, chaves, relacionamentos, direção de filtro e papel ativo/inativo;
4. reconciliar valores origem/destino no mesmo contexto;
5. registrar divergências e objetos fora do escopo sem preencher ausências com zero;
6. somente então propor objetos compartilhados ou metric views, por ADR/incremento próprio.

Como as direções atuais são `separate-models`, `separate-until-reconciled` ou preservação por relatório, o núcleo semântico aprovado desta proposta é **vazio**. Catálogo e definições candidatas não serão expostos como camada de negócio sem revisão de finalidade e conteúdo.

## 6. Segurança RLS/OLS e identidades

O desenho executável está em `powerbi-models/analysis/desenho-seguranca-destino.json`.

- Zero papéis/regras recuperados não comprova ausência de RLS/OLS.
- Power BI e destino precisam usar a mesma identidade e contexto em cada par de evidências.
- São necessárias três identidades reais: usuário autorizado 1, usuário autorizado 2 com permissões distinguíveis e identidade 3 sem acesso a objeto controlado.
- O acesso deve falhar fechado quando a política for desconhecida; nenhuma regra será inferida por nomes de colunas.
- No Apps, `x-forwarded-access-token` permanece somente na requisição e em memória. No React+BFF local/externo, tokens continuam somente no BFF e no store protegido aprovado.
- Não usar PAT, service principal compartilhado ou identidade mais privilegiada para contornar 401/403.
- OLS e metadados de catálogo exigem revisão de exposição, inclusive em erros, logs, HTML e downloads.

## 7. Refresh, observabilidade e limites

O modo `import` recuperado nos PBITs não determina o modo do destino. Refresh, atraso tolerado, modo de consulta e warehouse precisam ser aprovados para o recorte.

O piloto deve medir abertura, consulta e visuais em condições equivalentes, sem somar eventos paralelos como duração total. Também deve registrar resultado vazio, `null`, truncamento, links assinados não incorporados, 401, 403, 429, timeout, 5xx aplicável e indisponibilidade de store.

Logs e auditoria contêm somente metadados aprovados, sem tokens, cookies, segredos, linhas de dados, SQL com dados ou narrativa empresarial desnecessária. HTML exportado é uma cópia não revogável e exige classificação/compartilhamento controlado.

## 8. Coexistência, rollback e corte

1. Congelar baselines, fingerprints, versões e inventário de configuração antes de um incremento real.
2. Manter os relatórios originais e suas configurações inalterados durante o piloto.
3. Construir somente em ambiente/escopo autorizado, com feature flags desabilitadas por padrão.
4. Publicar qualquer candidato separadamente e somente com autorização específica de deploy.
5. Em divergência, desativar o candidato pelo flag/rota de entrega e continuar no original; não “corrigir” evidências nem apagar histórico.
6. Restaurar a versão anterior do app por procedimento operacional aprovado, preservando OAuth/OBO, Genie e dados.
7. Corte/desativação do Power BI somente após A6, aceite de produto/domínio, operação comprovada e autorização separada.

Nenhum rollback desta proposta foi executado, pois nenhuma mudança de nuvem foi realizada.

## 9. Alternativas consideradas

- **Reconstruir tudo em React:** rejeitada como padrão pela cobertura ainda não comprovada de DAX, visuais e interações.
- **Migrar tudo para AI/BI:** rejeitada antes da reconciliação semântica e de uma avaliação por recorte.
- **Manter somente Power BI:** não atende ao diferencial de texto livre, layouts e apresentações do produto.
- **HTML como destino governado:** rejeitado porque é snapshot copiável, sem atualização, autenticação ou revogação.
- **Núcleo canônico imediato:** rejeitado porque as evidências de granularidade, relacionamentos e valores ainda não existem.

## 10. Gates para mudar o status

1. A1 aprovado para o recorte, com owners e critérios de homologação.
2. Piloto e exclusões assinados por produto/domínio.
3. Existência, owners e privilégios UC verificados com autorização no escopo.
4. RLS/OLS, grupos, identidades e falhas de acesso revisados por segurança.
5. Refresh, observabilidade, desempenho, custo e operação medidos/aprovados.
6. Coexistência e rollback testados no ambiente autorizado.
7. Aceite de arquitetura, dados, segurança e produto; deploy continua autorização separada.

Até lá, PBI-006 permanece proposto e A2 não pode ser marcado como concluído.

## 11. Artefatos relacionados

- `powerbi-models/analysis/direcoes-a1-recomendadas.json`
- `powerbi-models/analysis/recorte-piloto-proposto.json`
- `powerbi-models/analysis/linhagem-uc-proposta.json`
- `powerbi-models/analysis/desenho-seguranca-destino.json`
- `docs/adr/PBI-005-aquisicao-reconciliacao.md`
- `docs/adr/GOV-001-sessoes-multiusuario.md`
