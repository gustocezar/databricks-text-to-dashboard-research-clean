---
name: entregar-relatorio
description: Gate 5. Prepara o pacote escolhido, conduz o aceite da pessoa responsável e cuida de mudanças pedidas ou de versão nova. Use com a prova completa, quando pedirem para entregar, publicar, acrescentar medida ou gráfico, ou atualizar um relatório já aceito.
---

# Gate 5: entregar

## Aceite

1. Na pasta `app`, rode `npm run powerbi:conferir`. Com pendência, volte à skill `provar-numeros`.
2. Peça à pessoa responsável que siga o passo 8 de `docs/ROTEIRO-COPILOT-ENTREGA.md`: original, réplica, HTML e React lado a lado, com os mesmos filtros e regras de acesso.
3. Registre em `artifacts/entrega/estado.md` a data, o código do plano, as exceções e quem aceitou.

## O que pode ser entregue

| Entrega | Onde está | Cuidado |
|---|---|---|
| Power BI | `replica-power-bi.zip`, do kit | A pessoa publica, com outro nome |
| HTML | `relatorio-em-html.html`, do kit | Leva os números dentro; não atualiza |
| React | `projeto-react.zip`, do kit | Leva os números em `dados/numeros.json` |
| Camada de dados | Arquivos `.sql` do kit | Criar visões exige autorização |
| Genie | `genie-espaco.json` e `genie-selo.json` | Só com respostas iguais |
| App | `npm run setup:apps` | Cria recurso: a pessoa digita `CRIAR` |

Quem recebe o HTML ou o React vê os dados, mesmo sem acesso ao Databricks. Diga isso antes do envio. Para Teams e links, leia `docs/ENTREGA-E-TEAMS.md`.

## Medida ou gráfico novo

Só depois de a réplica estar igual, e sempre em outra pasta:

```bash
npm run powerbi:alterar -- --projeto <replica> --mudancas mudancas.json --saida <pasta-nova>
```

O formato de `mudancas.json` está em `docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md`. A pessoa aprova a definição e confere o número com uma consulta independente.

## Versão nova do relatório

Se o arquivo mudou, o aceite anterior não vale. Siga o passo 9 do roteiro.

## Gate

Passa quando a pessoa responsável aceita **por escrito**. Você nunca declara homologado nem publica por ela.

**Próximo:** outro relatório, com a skill `entender-relatorio`.
