---
name: preparar-ambiente
description: Gate 1. Confere a cópia do repositório, roda testes, lint e build e abre o aplicativo. Use no primeiro dia, depois de baixar ou mudar o código, ou quando pedirem para instalar, configurar, ligar ao Databricks ou ver a demonstração.
---

# Gate 1: preparar o ambiente

## Só ver a demonstração

Na pasta `app`, com Node 22.12 ou mais novo: `npm ci` e depois `npm run setup:auto -- --demo`. Usa dados inventados, sem login. O comando continua rodando enquanto o app está aberto. Informe a URL e encerre o servidor depois da validação.

## Só converter pelo kit, sem mudar código

O kit usa o Windows PowerShell 5.1 e o Edge. Não precisa de Node, `npm` nem PowerShell 7 (`pwsh`).

1. Siga o passo 0 de `docs/ROTEIRO-COPILOT-ENTREGA.md`: cópia própria, na `main` atual e sem mudança local. Essa versão já passou pelos testes do GitHub.
2. Não rode a suíte. Se ela já rodou e falhou, anote os testes que falharam em `artifacts/entrega/estado.md` e siga.

## Mudar código

1. Siga os passos 0 e 1 de `docs/ROTEIRO-COPILOT-ENTREGA.md`: cópia própria, na `main` atual, sem descartar mudanças locais.
2. Na pasta `app`: `npm ci`, `npm test`, `npm run lint` e `npm run build`.
3. Na raiz: `node kit-databricks/fonte/montar.mjs` e `git diff --stat -- kit-databricks`. Sem mudança sua no código, a lista tem que sair vazia.
4. Se um teste falhar, use a skill `corrigir-erro` e repita só o que falhou. Teste do `pwsh` pulado não é falha: o PowerShell 7 é opcional.

## Ligar ao Databricks

1. Leia `docs/CONFIGURACAO-ASSISTIDA.md`.
2. Na pasta `app`, rode `npm run setup`. Ele consulta o ambiente só para leitura e recomenda um modo; a pessoa escolhe.
3. A pessoa faz o login no navegador. Nunca peça nem mostre senha, token ou o conteúdo do `.env`.
4. Só a pessoa digita `CRIAR`, depois de ler o resumo do recurso.

## Gate

Para só converter, passa com a cópia na `main` atual, sem mudança local. Para mudar código, passa quando testes, lint e build terminam sem erro e o kit é igual ao código. Arquivo `.env` criado não prova conexão: isso exige login, uma pergunta simples e a conferência dos números.

Isso não libera o resto: a pessoa ainda confirma se a empresa permite ler o relatório, e o `INICIAR.cmd` respeita a regra de scripts. Sem os testes, nenhuma correção de código fica pronta.

**Próximo:** `entender-relatorio`.
