---
name: entender-relatorio
description: Gate 2. Mostra tabelas, relacionamentos e a origem de cada uma, e confirma com a pessoa qual arquivo vale e qual será o piloto. Use antes de converter, ou quando perguntarem de onde vêm os dados de um Power BI ou o que já está no Unity Catalog.
---

# Gate 2: entender o relatório

## Quem roda

- **Relatório real:** a pessoa roda o kit, que já entrega `mapa-de-tabelas.html`. O comando abaixo mostra nomes de tabelas no terminal: só o rode se a pessoa responsável disser que a empresa permite.
- **Relatório fictício:** você roda. Há um exemplo em `app/fixtures/powerbi-pbix/LojaFicticia.pbix`.

## Passos

1. Pergunte qual PBIX está publicado e se há um arquivo do modelo à parte. Os dois precisam ser da mesma versão.
2. Ajude a escolher o piloto: origem no Databricks e dono dos números disponível. Os outros relatórios esperam.
3. Gere o mapa, na pasta `app`, sempre em uma pasta de saída nova:

```bash
npm run powerbi:mapa -- --original fixtures/powerbi-pbix/LojaFicticia.pbix --saida ../artifacts/mapa
```

4. Explique o resultado: o que vem do Unity Catalog, o que vem em parte, o que é de fora e o que ficou sem origem. Coluna marcada como provável veio só do nome.
5. Para confirmar no Databricks, a pessoa roda `conferir-no-unity-catalog.sql`. Veja "Mapa de tabelas" em `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md`.
6. Registre a confirmação em `artifacts/entrega/estado.md`, sem nomes.

## Gate

Passa quando a **pessoa** confirma o arquivo de cada relatório e o piloto. Você não confirma por ela.

Tabela vinda do Unity Catalog ainda pode não converter: o mapa só procura a origem.

**Próximo:** `converter-relatorio`.
