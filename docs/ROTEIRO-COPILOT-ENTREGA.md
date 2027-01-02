# Roteiro: do estado atual até a entrega dos relatórios

Para o Copilot CLI (ou outro agente) no computador do trabalho. Siga os passos na ordem. Cada passo tem uma saída: se ela não aconteceu, não avance.

O Copilot também carrega as skills de `.claude/skills`, uma por gate, que seguem este roteiro. Se divergirem, vale o roteiro.

O que falta em cada relatório vem de um comando, `npm run powerbi:conferir`, e não da opinião do agente.

## Para o responsável: como começar

1. Baixe a `main` atual em uma pasta nova, como `C:\projetos\text-to-dashboard`. Não aproveite cópias antigas.
2. Abra o PowerShell nessa pasta e inicie o Copilot sem permissão de enviar código: `copilot --deny-tool='shell(git push)'`.
   O projeto traz uma proteção ligada, que roda um script local antes de cada ação do agente. Se a empresa não permite hooks, desligue antes: [Proteção dos agentes](PROTECAO-DOS-AGENTES.md).
3. Cole:

> Leia `AGENTS.md`, `TODO.md` e `docs/ROTEIRO-COPILOT-ENTREGA.md`. Siga o roteiro a partir do passo 0, na ordem, e continue até um ponto que dependa de mim. Use `npm run powerbi:conferir` para decidir o próximo passo de cada relatório. Não abra `kit-databricks/entrada` nem `kit-databricks/resultados`. Não publique nem altere nada no Power BI, não crie nada no Databricks e não faça commit nem push. Ao parar, diga o passo, o que foi provado, o que falta e o que você precisa de mim.

### Modo autônomo: você autoriza uma vez

Para não aprovar cada passo, depois da primeira execução do kit (passo 4), rode no seu terminal, na pasta `app`:

```powershell
npm ci
npm run entrega:autorizar
```

O comando pergunta qual relatório vale, quantas vezes o kit pode rodar e se a empresa permite mostrar ao agente as fórmulas com nomes, textos e números trocados por apelidos. Vale por 7 dias, só para aqueles arquivos. Para cancelar, apague `artifacts/entrega/mandato.json`.

Depois abra o agente na raiz do projeto, já com permissão para editar arquivos e rodar os comandos do projeto:

```powershell
copilot --autopilot --max-autopilot-continues=50 --allow-tool='write' --allow-tool='shell(npm:*)' --allow-tool='shell(node:*)' --deny-tool='shell(git push)' --deny-tool='shell(git commit)'
```

No Claude Code: `claude --permission-mode acceptEdits --allowedTools "Bash(npm *)" "Bash(node *)"`. Liberar `npm` e `node` deixa o agente rodar código deste projeto sem perguntar: use só nesta pasta. Peça:

> Use a skill /conduzir-entrega no modo autônomo. Só pare quando `npm run entrega:ciclo` disser que está pronto para o aceite ou que depende de mim.

| Sem perguntar | Ainda é com você |
|---|---|
| Converter, comparar e repetir, até o limite de rodadas | Entrar com a conta quando a janela de login aparecer, a cada rodada do kit |
| Corrigir o conversor e o kit, com dados fictícios, até 3 tentativas por caso | Criar visões ou Genie no Databricks e publicar a réplica |
| Retomar uma leitura interrompida | Assinatura da TI, se a empresa exigir: cada correção muda o kit, e ele precisa ser assinado de novo |
| Juntar em uma lista só o que depende de você | Commit, push, tirar algo do escopo e o aceite |

Para retomar outro dia, peça `Use a skill /conduzir-entrega` ou cole:

> Leia `docs/ROTEIRO-COPILOT-ENTREGA.md` e `artifacts/entrega/estado.md`. Rode `npm run powerbi:conferir` em `app` e continue do primeiro passo pendente, com as mesmas regras.

## Quem faz o quê

| Só a pessoa responsável | O agente |
|---|---|
| Diz qual arquivo de cada relatório vale | Confere ambiente, testes e código |
| Abre o kit, entra com a conta e responde às telas; ou autoriza o ciclo uma vez | Lê o resultado de `powerbi:conferir`, ou conduz `entrega:ciclo` se autorizado |
| Autoriza criar visões ou Genie e publicar a réplica | Corrige o conversor e o kit, com dados fictícios |
| Diz se a empresa permite o agente ler os resultados | Mantém `artifacts/entrega/estado.md` |
| Retira algo do escopo e dá o aceite | Diz o que falta, sem declarar homologado |

## Regras que valem em todos os passos

1. **Nada dos relatórios reais entra no Git**, seja o repositório público ou privado: arquivo, nome de relatório, medida, tabela, página ou pessoa, endereço, valor, print. Isso inclui testes, mensagens de commit e textos de PR.
2. **Não abra `entrada` nem `resultados`** do kit sem o responsável dizer que a empresa permite. O conteúdo lido por um agente pode sair do computador. `powerbi:conferir` não mostra nomes nem valores.
3. **Não publique, altere ou substitua nada no Power BI.** O original é só lido.
4. **Não mude o relatório para o número bater.** Não crie relacionamento, não troque filtro, não simplifique medida, não fixe data e não troque campo por um de nome parecido.
5. **"Não conferido" não é igual.** Página que abre, consulta planejada e teste com dados fictícios também não provam um número real.
6. **Um relatório por vez.** O piloto vai até o aceite antes do próximo.

## Passo 0. O agente consegue trabalhar?

Na raiz do repositório:

```powershell
git rev-parse --show-toplevel
git status --short --branch
git remote -v
git fetch origin main
git log --oneline -1 origin/main
git merge-base --is-ancestor 634f547 HEAD; $LASTEXITCODE
node --version
```

- **Todos os comandos são recusados:** rode `/sandbox status` no Copilot. No Windows, o isolamento de comandos exige [Windows 11 25H2 com KB5124010 ou 26H1 com KB5124006](https://docs.github.com/en/copilot/how-tos/cloud-and-local-sandboxes/using-local-sandboxing), ou mais novo. Atualizar o Windows, ou desligar o isolamento, é decisão do responsável e da TI. Não contorne uma regra da empresa.
- **A raiz não é a pasta deste repositório** (por exemplo, é a pasta do usuário): pare. Trabalhe em um clone próprio e nunca use `git add .` naquela raiz.
- **O teste do commit `634f547` não deu 0:** a cópia é anterior à limpeza do histórico, ou não tem o histórico completo. Não envie nada a partir dela. Clone de novo.
- **Veio de ZIP, sem Git:** serve para rodar o kit e conferir. Para corrigir código, clone.
- **Há mudanças locais:** não descarte. Mostre a lista ao responsável.
- Node 22.12 ou mais novo.

**Saída:** clone próprio, na `main` atual, limpo.

## Passo 1. O repositório está íntegro?

**Só vai converter pelo kit, sem mudar código?** Pule os comandos abaixo. Basta a cópia do passo 0, na `main` atual e sem mudança local: essa versão já passou pelos testes do GitHub. O kit usa o Windows PowerShell 5.1 e o Edge, e não precisa de Node nem do PowerShell 7 (`pwsh`). Um teste que falhe aqui não impede o kit; anote qual foi.

**Vai mudar código?** Rode tudo:

```powershell
cd app
npm ci
npm test
npm run lint
npm run build
cd ..
node kit-databricks/fonte/montar.mjs
git diff --stat -- kit-databricks
```

O último comando não pode listar nada: se listar, o kit não corresponde ao código. Se um teste falhar, rode só ele, consulte `npm run history:search -- "<sintoma>"` e resolva antes de seguir. Sem o PowerShell 7, o teste dele aparece como pulado, e isso não é falha. Se `npm ci` for bloqueado pela rede, registre: nenhuma correção de código pode ser dada como pronta.

**Saída:** para converter, cópia conferida. Para mudar código, testes, lint e build sem erro, e kit igual ao código.

## Passo 2. O que ficou em outras cópias?

Correções feitas em outro repositório, em outra pasta ou em uma sessão antiga **não estão aqui**. Não copie arquivos de lá.

1. Liste as mudanças da outra cópia por comportamento: "converte tal função", "envia SQL longo sem erro".
2. Procure cada uma em `CHANGELOG.md`, em `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md` e nos testes. Muitas já existem.
3. A que faltar segue o ciclo de correção do passo 6, com um caso fictício.
4. HTML, plano e resultado gerados pela outra ferramenta não contam como prova. Gere de novo com o kit.

**Saída:** cada mudança marcada como "já existe", "a fazer" ou "descartada, com motivo".

## Passo 3. Qual arquivo vale para cada relatório?

O responsável informa, para cada relatório, o PBIX publicado e o arquivo do modelo, se houver. Relatório e modelo de versões diferentes geram erros que parecem defeito do conversor.

Escolham o piloto: um relatório com origem no Databricks e com o dono dos números disponível. Os outros esperam.

Crie `artifacts/entrega/estado.md` com o quadro do fim deste documento. A pasta `artifacts` não vai para o Git. Use "Relatório 1", "Relatório 2", e nunca o nome.

**Saída:** arquivo de cada relatório confirmado pela pessoa, e piloto escolhido.

## Passo 4. Rodar o kit (a pessoa)

Peça ao responsável, logo depois de uma atualização dos dados do modelo:

1. Abrir `kit-databricks\INICIAR.cmd` e entrar com a conta de trabalho.
2. Escolher **só o piloto** e o arquivo confirmado no passo 3.
3. Marcar **as duas primeiras opções**: converter para o Databricks e recriar o relatório. O catálogo de relatórios modernos é opcional e não conta para a homologação.
4. Comparar a tela com o original publicado e comparar com o Databricks.
5. Deixar desligado criar visões e criar Genie na primeira vez.
6. Não fechar as duas janelas até o fim.

As telas estão explicadas em `kit-databricks/LEIA-ME.md`. Se o computador só aceitar scripts assinados, o caminho é `kit-databricks/PARA-A-TI.md`. O agente só abre o kit por `npm run entrega:ciclo`, com a autorização dada. Ele não digita na tela de login e não muda a política de scripts.

**Saída:** a execução terminou e existe uma pasta nova em `resultados`.

## Passo 5. Conferir

```powershell
cd app
npm run powerbi:conferir
```

Se o kit estiver em outra pasta: `npm run powerbi:conferir -- --resultados C:\caminho\resultados`. O comando olha a última execução de cada relatório e para no primeiro ponto pendente.

| Ponto | O que fazer quando não está `[ok]` |
|---|---|
| Modelo lido | O Fabric só entrega o modelo a quem tem leitura e gravação nele. O kit deixa `pedido-ao-administrador.md` pronto. |
| Mesma versão do relatório e do modelo | Voltar ao passo 3. Não mexer no conversor. |
| Tudo convertido | Passo 6. |
| Databricks igual ao Power BI | Diferente: seguir a ordem abaixo. Não conferida: acesso, limite de linhas ou erro; o motivo está em `relatorio.html`. |
| Metric view igual ao Power BI | Só depois do SQL igual. Criar as visões precisa de autorização. Se não houver esquema para isso, o responsável retira do escopo. |
| Genie igual ao Power BI | Diferente impede liberar a Genie. Pergunta não feita é só aviso. |
| Réplica, HTML e React criados | Rodar de novo com "Recriar o relatório" marcado. |
| Tela igual à do original | Passo 7. |
| Prova por visual | Resolver os pontos acima e fazer as duas comparações na mesma execução. |

**Número diferente**, nesta ordem, parando na primeira causa:

1. Os dados do Power BI são de outra hora? Atualizar e rodar de novo.
2. O Databricks aberto é o mesmo ambiente que o modelo usa?
3. Os filtros de relatório, página e visual são os mesmos?
4. Há chave repetida ou texto que só muda em maiúsculas? Ver `3-verificacoes-dos-dados.sql`.
5. Há regra de acesso por linha?
6. Só então suspeitar da tradução: passo 6.

**Saída:** cada relatório com um próximo passo definido pelo comando.

## Passo 6. Corrigir o conversor ou o kit

Para cada forma sem tradução ou traduzida errado:

1. **Entenda o caso.** `powerbi:conferir` mostra as funções citadas nos motivos. Se faltar detalhe, peça ao responsável a fórmula com os nomes trocados.
2. **Procure antes de criar:** `npm run history:search -- "<função ou sintoma>"`, `docs/DECISOES-REVISOES-EXTERNAS.md` e a lista do que é recusado de propósito em `docs/POWERBI-LINHAGEM-SQL-E-GENIE.md`.
3. **Reproduza com dados inventados** em um teste que falha, com o resultado esperado calculado à mão ou no Power BI Desktop, e nunca copiado do próprio conversor.
4. **Corrija a causa** em `app/server`. Se não houver tradução segura, mantenha a recusa com um motivo claro. Recusar é melhor que aproximar.
5. **Teste os vizinhos:** total, uma linha, filtro ativo, valor vazio, código sem cadastro e empate.
6. **Atualize** o registro em `melhoria-continua/registros.json`, o guia da área e o `CHANGELOG.md`.
7. **Repita o passo 1 inteiro.** Se o kit mudou, `montar.mjs` altera arquivos: isso é esperado, e a TI precisa assinar de novo onde há assinatura.
8. **Mostre a mudança ao responsável.** No modo autônomo, mostre todas juntas no fim. Commit e push só com pedido dele. Antes, procure nomes reais no diff.
9. **Volte ao passo 4**, ou rode `npm run entrega:ciclo` no modo autônomo. Correção sem nova execução do kit não muda o estado do relatório.

Se a mesma forma falhar em três tentativas, pare e apresente o caso fictício, o que foi tentado e as opções: pedir ajuda, calcular a medida no Databricks com o dono do número, ou retirar do escopo.

**Saída:** o ponto virou `[ok]` em uma execução nova.

## Passo 7. Tela, réplica e recursos do relatório

- **Visual diferente:** o responsável abre `comparacao-visual.html` e descreve o que mudou, sem nomes. Corrija em `kit-databricks/fonte/visual`, pelo ciclo do passo 6.
- **Visual que o HTML não desenha:** criar o tipo no kit, com teste, ou retirar do escopo. Não troque por outro tipo de gráfico sem o responsável aceitar.
- **Botões e indicadores (bookmarks):** são estados da mesma página, e não páginas novas.
- **Réplica:** comparar a tela dela exige publicá-la, e só o responsável decide isso, sempre com outro nome e nunca sobre o original. Sem publicar, ela é conferida só pela definição, e a parte da tela precisa sair do escopo por escrito.
- **Limites conhecidos:** no HTML, mudar um filtro só mostra combinações já gravadas, e clicar em um gráfico não filtra os outros. Se o relatório depende disso, registre como falta de recurso e leve ao responsável. Não entregue como igual.
- **Indicadores e gráficos novos:** o kit não os cria. Depois da réplica igual, use `npm run powerbi:alterar` em uma cópia (`docs/POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md`). O responsável aprova a definição e confere o número novo com uma consulta independente.

**Saída:** tela e prova por visual em `[ok]`, ou cada exceção retirada do escopo por escrito.

## Passo 8. Aceite do relatório

`powerbi:conferir` sem pendência quer dizer pronto para o aceite, e não homologado. O responsável:

1. Abre original, réplica, HTML e React lado a lado, com os mesmos filtros.
2. Testa filtros, botões e páginas que usa no dia a dia.
3. Testa as regras de acesso com uma pessoa de cada papel, se existirem.
4. Confere as exceções e diz, por escrito, se aceita.

Registre em `estado.md` a data, o código do plano, as exceções e quem aceitou. Guarde a pasta da execução em local autorizado: ela tem números. O HTML e o projeto React também levam números, então quem recebe o arquivo vê os dados.

**Saída:** aceite registrado. Só então vá ao próximo relatório, voltando ao passo 3.

## Passo 9. Quando um relatório entregue é atualizado

O comando mostra um código do relatório e um do modelo. Se o arquivo mudou, o código muda e o aceite anterior não vale para a versão nova.

1. Confirmar o arquivo novo (passo 3) e guardar o anterior, com o código dele.
2. Rodar o kit inteiro (passo 4) e conferir (passo 5).
3. Corrigir só o que apareceu e repetir o aceite (passo 8).
4. Se só os dados mudaram, os códigos ficam iguais. Rode o kit para renovar o HTML e o React, porque eles são uma foto dos números.

## Quando parar e chamar o responsável

- Falta login, permissão, assinatura da TI ou arquivo do modelo.
- É preciso criar algo no Databricks, publicar, fazer commit ou push.
- O número do próprio Power BI parece errado.
- Um recurso do original não existe no kit e tirar do escopo é a saída.
- Apareceu nome ou dado real em um arquivo que iria para o Git.

## Modelo de `artifacts/entrega/estado.md`

```markdown
# Estado da entrega (sem nomes nem valores)

Commit do repositório:            Última conferência:

| Relatório | Arquivo confirmado em | Código do relatório / modelo | Plano | Passo atual | Pendência | Depende de |
|---|---|---|---|---|---|---|
| 1 (piloto) | | | | | | |

## Correções a fazer
- [ ] função ou recurso, caso fictício, registro

## Fora do escopo, com aceite do responsável
- item, motivo, data

## Aceites
- relatório, plano, data, quem aceitou
```
