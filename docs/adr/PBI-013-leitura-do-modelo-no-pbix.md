# ADR PBI-013 — ler o modelo dentro do PBIX e homologar a réplica por código

**Status:** proposto; implementado e validado localmente com dados fictícios
**Data:** 2026-12-24
**Relaciona-se com:** `PBI-005-aquisicao-reconciliacao.md`, que exige um ADR próprio para estas rotas

## Contexto

Quem usa o app costuma ter só o PBIX e não sabe exportar PBIT ou PBIP. O modelo do PBIX fica comprimido (Xpress9) e o app só lia as páginas. Na tentativa de réplica feita no trabalho, três problemas apareceram: o original filtrava um período e a réplica não; a automação não conseguiu usar o editor DAX com segurança; e o layout ficou diferente.

## Decisão

1. **Ler o modelo no próprio app.** Um decodificador Xpress9 de 30 KB, compilado para WebAssembly do código MIT da Microsoft, abre o modelo dentro do Node. Só o catálogo de metadados é mantido; os blocos com dados das tabelas são descartados durante a leitura. Não há Python nem serviço externo.
2. **Copiar o relatório, não redesenhar.** A réplica leva os arquivos do relatório byte a byte. Posição, cor, fonte, filtro e interação vêm do original.
3. **Escrever o modelo em TMDL** e entregar um projeto PBIP novo. O PBIX nunca é regravado.
4. **Comparar com o mesmo contexto.** Cada visual vira uma consulta DAX com os filtros do original (relatório, página, visual e segmentação). Se os filtros da réplica forem outros, o visual é divergente mesmo que os números coincidam.
5. **Consultar sem usar a tela.** No Windows, um script do PowerShell lê os modelos abertos pelo Power BI Desktop em `localhost` e aceita apenas consultas `EVALUATE`.

## Alternativas descartadas

| Alternativa | Motivo |
|---|---|
| `pbixray` ou `pbix-mcp` como dependência | Exigem Python no servidor e no computador do usuário. Foram usados só para conferir o leitor. |
| Automatizar cliques no editor DAX | Frágil; foi o que falhou no trabalho. |
| Regravar o PBIX | Formato fechado e risco para o original. |

## Limites

- As linhas de dados não são copiadas: é preciso atualizar a réplica com acesso às mesmas fontes.
- Relatório em formato antigo mantém o layout, mas precisa ser aberto, editado e salvo uma vez no Desktop antes de receber gráficos por código.
- PBIX ligado a um modelo publicado no serviço não contém tabelas nem medidas. A réplica aponta para o mesmo modelo: layout e filtros são copiados, mas o modelo não pode ser alterado nem consultado pelo script local.
- PBIX protegido por rótulo de confidencialidade é criptografado e não é lido.
- Data relativa e hierarquia automática de datas ficam como "não conferido"; nunca são aprovados em silêncio.
- Desde 31/12/2026, N maiores e filtro por medida são conferidos quando ficam no próprio visual; as combinações sem ordem comprovada continuam como "não conferido".
- A imagem desenhada na tela não é julgada; a aprovação final é de uma pessoa.
- RLS é copiada como regra, sem membros, e não é testada na réplica.
