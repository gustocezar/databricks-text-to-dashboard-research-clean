# Recriar, alterar e homologar um Power BI a partir do PBIX

Basta o arquivo `.pbix`. Não é preciso exportar TMDL, PBIT ou PBIP.

## Pelo app

1. Em **Importar Power BI**, envie o PBIX.
2. Confira **Filtros que o original aplica ao abrir**. Sem esses mesmos filtros, os totais não são comparáveis.
3. Clique em **Baixar projeto editável** e extraia o ZIP em uma pasta curta, como `C:\tmp\replica`.
4. Abra o `.pbip` no Power BI Desktop e clique em **Atualizar**.

## Pelo terminal (Windows, VS Code e Copilot)

Requisitos: Node 22.12 ou mais novo e o Power BI Desktop. Na pasta `app`, rode `npm ci` uma vez.

```powershell
# 1. Criar a réplica
npm run powerbi:extrair -- C:\tmp\vendas.pbix --saida C:\tmp\replica

# 2. Opcional: alterar por código, sempre em outra pasta
npm run powerbi:alterar -- --projeto C:\tmp\replica --mudancas C:\tmp\mudancas.json --saida C:\tmp\alterada

# 3. Com o PBIX original e a réplica abertos e atualizados no Desktop, comparar
npm run powerbi:homologar -- --original C:\tmp\vendas.pbix --replica C:\tmp\replica --saida C:\tmp\resultado
```

O passo 3 grava `relatorio.md`, para leitura, e `evidencia.json`, com as consultas usadas. Se o script não achar a janela certa, `npm run powerbi:modelos` lista as portas; informe `--porta-original` e `--porta-replica`. Com `--so-definicao`, ele compara layout e filtros sem o Desktop, em qualquer sistema.

Compare a réplica **antes** de alterar. Depois da alteração, as diferenças pedidas aparecem no relatório, como esperado.

### Exemplo de `mudancas.json`

```json
[
  { "op": "add-measure", "table": "Vendas", "name": "Maior Venda", "expression": "MAX(Vendas[Valor])", "formatString": "#,0.00" },
  { "op": "add-visual", "page": "Produtos", "name": "maiorVenda", "title": "Maior venda por categoria",
    "position": { "x": 24, "y": 500, "width": 300, "height": 196 },
    "visual": { "type": "bar", "category": "Produtos[Categoria]", "values": ["Vendas[Maior Venda]"] } }
]
```

### Pedido pronto para o Copilot

> Use os comandos `powerbi:extrair` e `powerbi:homologar` da pasta `app`. Não opere o editor DAX pela tela e não recrie o layout à mão. Não altere o PBIX original. Se algum visual ficar "DIFERENTE" ou "não conferido", mostre a linha do relatório e pare; não mude filtros para fazer os números baterem.

## Como ler o resultado

| Resultado | Significado |
|---|---|
| igual | A mesma consulta, com os mesmos filtros, deu os mesmos valores nos dois modelos |
| DIFERENTE | Valor, filtro ou campo diferente; o motivo aparece na observação |
| não conferido | O script não soube montar ou executar a consulta; confira à mão |

A comparação cobre definição, filtros e números. A aparência final precisa de aceite humano.

## Segurança

- O arquivo é lido em memória. Só a definição do modelo é aproveitada; as linhas de dados são descartadas.
- O script usa apenas o Power BI Desktop aberto no mesmo computador e só aceita consultas `EVALUATE`.
- `evidencia.json` e `relatorio.md` contêm nomes, filtros e, nas diferenças, valores do relatório. Não os envie para o repositório.
- Se a empresa bloqueia scripts do PowerShell, peça a liberação de `app/scripts/powerbi-desktop.ps1`; não contorne a política. O comando lê a regra do computador e a respeita; só quando nenhuma foi definida usa `RemoteSigned`, e só naquela execução.

## Arquivo grande

Acima de 512 MB, os comandos leem o PBIX por trechos: só o relatório e a descrição do modelo, sem carregar os dados das tabelas. O app na tela continua limitado a 100 MB. Foi testado com um arquivo fictício de 5 GB; com um relatório real, a leitura do modelo pode levar alguns minutos.

## Limites

Veja `docs/adr/PBI-013-leitura-do-modelo-no-pbix.md`.

## Exemplo fictício

`npm run powerbi:exemplo` cria o projeto "Loja Fictícia", só com dados inventados. O PBIX salvo a partir dele está em `app/fixtures/powerbi-pbix/`.
