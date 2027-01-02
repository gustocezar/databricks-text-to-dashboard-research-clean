---
name: provar-numeros
description: Gate 4. Confere se números e tela são iguais ao Power BI, visual por visual, e investiga diferenças. Use depois de converter, quando um número não bater, ou quando pedirem para comparar, homologar, validar ou liberar a Genie.
---

# Gate 4: provar os números

O Power BI é a referência. "Não conferido" nunca conta como igual.

## Passos

1. Na pasta `app`, rode `npm run powerbi:conferir`. Se o kit estiver em outro lugar, acrescente `-- --resultados <pasta>`.
2. Resolva o primeiro ponto pendente. A ação de cada um está no passo 5 de `docs/ROTEIRO-COPILOT-ENTREGA.md`.
3. Depois de qualquer correção, peça à pessoa que rode o kit de novo. No modo autônomo, rode `npm run entrega:ciclo`. Sem execução nova, o estado não muda.

## Número diferente

Pare na primeira causa confirmada, nesta ordem:

1. Os dados do Power BI são de outra hora?
2. O Databricks é o mesmo ambiente que o modelo usa?
3. Os filtros de relatório, página e visual são os mesmos?
4. Há chave repetida, ou texto que só muda em maiúsculas? Veja `3-verificacoes-dos-dados.sql`.
5. Há regra de acesso por linha?
6. Só então suspeite da tradução e use a skill `corrigir-erro`.

Não mude filtro, data, medida ou relacionamento para o número bater.

## Tela diferente

Siga o passo 7 do roteiro. Peça que a pessoa descreva, sem nomes, o que viu em `comparacao-visual.html`.

## Genie

Resposta diferente impede liberar a Genie. Pergunta não feita é só aviso. O selo vale para a consulta, e não para o texto da resposta.

## Comparar por comando

Serve para dados fictícios ou autorizados, quando os resultados das consultas já estão em arquivos. O formato está em `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md`:

```bash
npm run powerbi:comparar -- --plano conversao/plano.json --powerbi powerbi.json --sql sql.json --saida resultado
```

`npm run powerbi:consultar` e `npm run powerbi:homologar` leem o Power BI Desktop aberto e só funcionam no Windows.

## Gate

Passa quando `powerbi:conferir` não mostra pendência, ou cada exceção saiu do escopo por escrito. Isso quer dizer pronto para o aceite, e não homologado.

**Próximo:** `entregar-relatorio`.
