---
name: converter-relatorio
description: Gate 3. Converte as medidas do Power BI (DAX) em SQL e metric views e recria o relatório em Power BI, HTML e React. Use com o arquivo já confirmado, quando pedirem para converter, migrar, recriar ou gerar o SQL de um relatório.
---

# Gate 3: converter o relatório

## Relatório real: a pessoa roda o kit

O kit é o caminho que converte e já compara. Peça que ela siga `kit-databricks/LEIA-ME.md` e o passo 4 de `docs/ROTEIRO-COPILOT-ENTREGA.md`:

1. Abrir `kit-databricks/INICIAR.cmd` no Windows, logo depois de uma atualização dos dados.
2. Escolher só o piloto e marcar converter e recriar.
3. Na primeira vez, deixar desligado criar visões e criar Genie.

No modo autônomo, `npm run entrega:ciclo` repete essas respostas e abre o kit. Fora dele, você não abre o kit. Em nenhum caso você digita na tela de login ou muda a política de scripts do Windows. Se só scripts assinados forem aceitos, o caminho é `kit-databricks/PARA-A-TI.md`.

## Relatório fictício ou autorizado: comandos

Os comandos mostram nomes de medidas no terminal. Com relatório real, só os rode se a pessoa responsável disser que a empresa permite. Na pasta `app`, com pastas de saída novas:

```bash
npm run powerbi:databricks -- --original fixtures/powerbi-pbix/LojaFicticia.pbix --catalogo meu_catalogo --esquema power_bi --saida ../artifacts/conversao
npm run powerbi:extrair -- fixtures/powerbi-pbix/LojaFicticia.pbix --saida ../artifacts/replica
```

O primeiro gera cinco arquivos SQL, o plano e o relatório. Nada é enviado ao Databricks. Neste exemplo nenhuma medida converte, e está certo: os dados da Loja Fictícia estão digitados no Power BI, sem tabela de origem. O segundo gera a réplica editável. HTML e React saem só pelo kit.

## Medida que não converteu

1. Rode `npm run powerbi:conferir` e veja as funções citadas.
2. Confira em `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md` se a recusa é proposital.
3. Para corrigir, use a skill `corrigir-erro`. Depois, a pessoa roda o kit de novo, ou o ciclo autônomo roda.
4. Sem tradução segura, a pessoa decide se a medida sai do escopo, por escrito.

Não simplifique a medida, não crie relacionamento e não troque um campo por outro de nome parecido.

## Gate

Passa quando cada medida está convertida, ou fora do escopo com motivo e aceite da pessoa. Convertida ainda não é conferida.

**Próximo:** `provar-numeros`.
