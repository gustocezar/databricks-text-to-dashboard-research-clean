# Proteção e rastro dos agentes

O Copilot CLI e o Claude Code podem rodar um comando seu antes e depois de cada ação. Esse comando se chama hook. Aqui ele faz duas coisas: segura ações perigosas e anota o que aconteceu.

Vem ligado, com proteção e rastro. Para trocar, use um terminal seu, na pasta `app`:

```bash
npm run agentes:protecao
```

O comando mostra o estado e pergunta. Para trocar direto, acrescente `-- sem`, `-- protecao` ou `-- completo`. Depois, feche o agente e abra de novo.

| Opção | O que faz | O que grava |
|---|---|---|
| `sem` | Nenhum hook roda nesta cópia, nem os seus pessoais | Nada |
| `protecao` | Bloqueia ou pergunta | Nada |
| `completo` (padrão) | Bloqueia ou pergunta, e anota | Uma linha por evento |

## O que a proteção faz

| Ação do agente | Resposta |
|---|---|
| Mostrar `.env`, senha ou token | Bloqueia |
| Digitar `CRIAR` no lugar da pessoa | Bloqueia |
| Dar ou mudar a autorização do ciclo autônomo | Bloqueia |
| `git commit`, `git push`, abrir ou mesclar PR | Pergunta |
| Descartar mudanças do Git ou apagar uma pasta | Pergunta |
| Ler PBIX real, `kit-databricks/entrada` ou `resultados` | Pergunta |
| Abrir o kit | Pergunta |
| Criar, mudar ou apagar algo com a Databricks CLI | Pergunta |
| Mudar ou desligar a própria proteção | Pergunta |

`npm run powerbi:conferir` segue livre, porque não mostra nomes nem valores. `npm run entrega:ciclo` também: ele só abre o kit se a pessoa autorizou com `npm run entrega:autorizar`. Quando não há ninguém para responder, como no modo `-p`, a pergunta vira recusa. Nas sessões do Claude na nuvem ficam só os bloqueios, porque lá as aprovações são feitas na conversa.

## O que o rastro guarda

Um arquivo por mês em `artifacts/agentes`, no seu computador e fora do Git:

```json
{"data":"2027-01-01T12:00:00Z","sessao":"a2a7f724","gate":4,"skill":"provar-numeros","acao":"teste","resultado":"passou"}
```

- `sessao` é um código que só separa uma conversa da outra.
- `acao` e `resultado` vêm de listas fixas. Pedido, comando, caminho, nome de relatório, valor e resposta nunca são gravados.
- `nao-confirmado` quer dizer que o código de saída não dava para saber, como em `npm test | tail`.
- `gate` e `skill` ficam vazios quando o agente não carregou uma skill pela ferramenta dele.

O rastro ajuda a entender uma execução. Não é prova de número nem aceite.

## Riscos e limites

- **Perda de arquivos:** o hook não apaga, não altera e não envia nada. Ele só acrescenta linhas ao rastro. O rastro não é apagado sozinho: apague os meses antigos quando quiser.
- **Vazamento:** a proteção reduz, mas não elimina. Um comando escrito de outro jeito, ou um script que lê a pasta por dentro, pode passar. Permissões, `--deny-tool` e as regras da empresa continuam valendo.
- **Tempo esgotado:** se o hook passar de 30 segundos, os dois agentes deixam a ação seguir o caminho normal de permissão.
- **Pasta:** abra o agente na raiz do projeto e confie na pasta. Aberto em `app`, o Copilot pode ignorar os hooks do repositório.

## Se der problema

Se o agente recusar tudo com `hook errored`, o Node não foi encontrado ou o arquivo do hook sumiu. Para desligar sem o Node, crie `.claude/settings.local.json` com:

```json
{ "disableAllHooks": true }
```

Se a empresa não permite hooks, faça isso **antes** de abrir o agente. A administração também pode bloquear hooks de repositório, e aí eles simplesmente não rodam.

Pergunta para a TI: "Posso usar hooks do Copilot CLI, que rodam um script local em Node, e guardar um registro local sem dados da empresa?" O script é `.claude/hooks/guarda.cjs`, sem pacotes nem rede.

## Para quem mantém

`.claude/settings.json` serve aos dois agentes. Não crie outro em `.github/hooks`: o Copilot lê os dois lugares e rodaria tudo em dobro. O comando usa `node -e` e lê `CLAUDE_PROJECT_DIR` por dentro, porque `${CLAUDE_PROJECT_DIR}` no texto fica vazio no PowerShell e a forma com `args` não funciona no Copilot. Nos dois casos, o Copilot recusaria todas as ações. Testes em `app/scripts/agentes-hooks.test.mjs`.

Referências: [hooks no Copilot](https://docs.github.com/en/copilot/reference/hooks-reference) e [hooks no Claude Code](https://code.claude.com/docs/en/hooks).
