---
name: corrigir-erro
description: Investiga e corrige falhas do aplicativo, do conversor ou do kit usando a memória de erros do projeto. Use quando um teste, comando ou build falhar, uma função DAX não converter, a tradução der número errado ou um problema antigo voltar.
---

# Corrigir um erro

Serve a qualquer gate.

## Passos

1. **Procure antes de investigar.** Na pasta `app`: `npm run history:search -- "<sintoma ou função>"`. Abra o registro com `npm run history -- show <ID>`. É uma hipótese: confirme que o contexto é o mesmo.
2. **Veja se já foi decidido:** `docs/DECISOES-REVISOES-EXTERNAS.md` e, para conversão, as recusas de propósito em `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md`.
3. **Reproduza com dados inventados** em um teste que falha. Calcule o resultado esperado à mão ou no Power BI Desktop, e nunca o copie do conversor.
4. **Corrija a causa.** Sem tradução segura, mantenha a recusa com um motivo claro.
5. **Teste os vizinhos:** total, uma linha, filtro ativo, valor vazio, código sem cadastro e empate.
6. **Registre** em `melhoria-continua/registros.json`, conforme `melhoria-continua/README.md`. Erro que voltou usa o mesmo ID. Atualize o guia da área e o `CHANGELOG.md`.
7. **Confira tudo**, na pasta `app`: `npm test`, `npm run lint` e `npm run build`. Se mudou `app/server` ou o kit, rode na raiz `node kit-databricks/fonte/montar.mjs`.
8. **Mostre a mudança à pessoa.** No modo autônomo, rode `npm run entrega:ciclo` e mostre todas no fim. Commit e push só com pedido dela.

## Regras

- Nada de relatório real no teste, no registro, no commit ou no PR: arquivo, nome, medida, valor ou print.
- Não edite à mão `app/offline-runtime/`, `kit-databricks/painel/` nem `INTEGRIDADE.json`: eles são gerados.
- Não pule nem enfraqueça um teste para ele passar.

## Quando parar

Depois de três tentativas na mesma forma, pare. Mostre o caso fictício, o que tentou e as opções: pedir ajuda, calcular a medida no Databricks com o dono do número ou retirar do escopo.

**Depois:** volte ao gate em que estava. Se a correção muda a conversão, o kit precisa rodar de novo: pela pessoa, ou pelo ciclo autônomo.
