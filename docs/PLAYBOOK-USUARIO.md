# Playbook do usuário — Databricks Text-to-Dashboard

Um guia para criar, revisar e baixar um dashboard sem precisar programar.

## 1. O que esta ferramenta faz

Você escreve o que quer entender, por exemplo:

> Compare as vendas com a meta por região neste ano.

A ferramenta então:

1. sugere três formas de apresentar a resposta;
2. deixa você escolher a mais adequada;
3. monta um dashboard com números, gráficos, explicação e tabela;
4. permite continuar a análise com outra pergunta;
5. permite baixar uma versão HTML que abre no navegador.

Você não precisa escrever SQL nem montar os gráficos manualmente.

Para explicar o projeto a outras pessoas, abra no navegador a [apresentação de conceitos](../apresentacoes/conceitos-executivo/conceitos-executivo.html). Ela é animada, funciona sem internet e mostra, sem termos técnicos, o objetivo, a intenção e o ganho de cada parte.

### Se você já tem um relatório no Power BI

Na parte superior da tela, escolha **Importar Power BI** em vez de **Pergunta em texto**. Essa opção serve para analisar um relatório existente e planejar sua reconstrução no Databricks, em React ou em HTML.

1. Escolha **Arquivo único** para um PBIX, PBIT ou ZIP de PBIP. Escolha **Vários arquivos ou pasta** para analisar versões diferentes ou um projeto PBIP aberto com as pastas `.Report` e `.SemanticModel`.
2. No lote, use **Escolher arquivos** ou **Escolher pasta**. O limite é 12 relatórios/projetos e 300 MB por vez. Um arquivo com erro não impede os demais; a tela mostrará o problema por item.
3. Selecione **Criar assessment e baseline** ou **Criar baselines do lote**. Os arquivos são lidos em memória e não ficam salvos no aplicativo.
4. No lote, confira quantos relatórios, páginas, visuais, tabelas, indicadores, big numbers, joins e regras foram encontrados. Possíveis versões do mesmo relatório ficam agrupadas, mas cada baseline mantém sua própria impressão digital.
5. Abra um relatório e comece em **Assessment e homologação**. Essa é a fotografia do original antes da migração: revise os big numbers, indicadores, tabelas, joins, regras, RLS, partições e fontes. Leia também as recomendações de performance, governança, ontologia e segurança; elas orientam o trabalho, mas não fazem alterações no ambiente.
6. Abra **Planejar e simular** para escolher como migrar, quais artefatos levar e, se quiser, gerar uma prévia com números fictícios. Essa etapa também funciona quando você não tem acesso às tabelas de origem.
7. Em **Páginas e visuais**, navegue pelo esqueleto recuperado. Os blocos mostram posição e tipo, mas não contêm números.
8. Em **Cobertura e destinos**, veja o que foi extraído, o que está parcial e o que depende de conexão. Compare as sete opções abaixo.
9. Em **Modelo e linhagem**, revise tabelas, medidas, relacionamentos, regras RLS e fontes. Na seção **Power BI ↔ Databricks**, confira o objeto `catalogo.schema.tabela` associado a cada tabela. **Mapeado no arquivo** significa que o caminho foi recuperado; **UC não verificado** significa que a ferramenta ainda não confirmou esse objeto nem suas permissões no Unity Catalog.
10. Em **Performance · baseline × destino**, baixe o modelo de tempos para comparar a abertura do relatório e de cada visual depois da migração.
11. Baixe a **especificação JSON**, o **inventário do lote**, a **matriz de homologação**, o **comparativo de performance** ou o **blueprint HTML**, conforme a revisão desejada.

#### Como homologar os números

1. Em **Assessment e homologação**, selecione **Baixar modelo de valores**. A ferramenta criará uma linha para cada indicador identificado.
2. Abra o JSON em um editor e preencha `sourceValue` com o número mostrado no Power BI e `targetValue` com o número mostrado no novo relatório. Faça isso no mesmo filtro, período, moeda e usuário. Não troque valores ausentes por zero: deixe `null` até ter a evidência.
3. Revise as tolerâncias, se necessário, e escolha **Importar evidências**. A matriz comparará os números e marcará cada item como **Aprovado**, **Divergente**, **Pendente** ou **Não aplicável**.
4. Se houver divergência estrutural, a ferramenta tentará reconstruir essa parte da baseline e repetir a validação, até três ciclos por execução.
5. Se um número divergir, leia o diagnóstico. Ele indicará hipóteses como filtro diferente, join duplicado, perda de registros, escala/proporção ou sinal. Corrija a consulta/regra do destino, gere o relatório novamente e importe uma nova evidência.
6. Use **Revalidar e reconciliar** para registrar outra tentativa e **Baixar matriz** para guardar o resultado. O histórico fica na tela e no download; ainda não fica salvo em um banco.

**Importante:** o app não busca sozinho os números do Power BI. Quem faz isso, com a sua conta de trabalho, é o kit da seção 17. Outra opção no Windows, com o Power BI Desktop aberto, use o [roteiro de homologação por código](POWERBI-PBIX-RECRIAR-E-HOMOLOGAR.md). “Estrutura sem divergências” não significa “valores homologados”. Os números da simulação abaixo não devem ser usados como evidência nessa matriz.

#### Como planejar e simular sem acesso às fontes

1. Abra **Planejar e simular**. O assistente apresenta uma etapa por vez e permite voltar às etapas já visitadas; etapas futuras ficam bloqueadas até a revisão do caminho anterior. Use **Baixar rascunho** para guardar suas escolhas e **Retomar rascunho** para importá-las depois. O JSON é vinculado à baseline e à impressão digital do relatório: um rascunho de outra versão é rejeitado.
2. Em **Acesso**, escolha o modo disponível. **Somente arquivos e metadados** não consulta nenhuma origem. **Tentar dados Import embutidos** apenas registra o candidato: a extração ainda não está implementada. As opções online registram uma necessidade futura e não fazem login automaticamente.
3. Em **Estratégia**, escolha **Migrar como está**, **Migração seletiva**, **Migrar e aprimorar** ou **Redesenhar com modelos** e o destino: React no Apps, React+BFF, HTML, AI/BI ou cópia PBIP/TMDL. Nesta versão, a prévia React e o HTML sintético são gerados; AI/BI e a cópia Power BI continuam como plano. O arquivo original nunca é regravado.
4. Em **Escopo**, na migração seletiva/redesenho, marque páginas, visuais ou medidas. A ferramenta acrescenta dependências necessárias e mostra referências que precisam de revisão.
5. Em **Migrar e aprimorar**, a etapa **Aprimorar** permite declarar uma medida ou coluna nova, por exemplo `SUM(Vendas[Valor])`. A alteração vale para a cópia/destino planejado; não muda seu PBIX.
6. Compare os seis modelos em **Layout**. Isso muda a apresentação da simulação, não a baseline original.
7. Em **Simulação**, deixe **Gerar gêmeo sintético** ligado para criar dados fictícios. Use uma seed para repetir a amostra, revise o período e escolha o perfil funcional ou de carga. O navegador mostra no máximo 200 linhas por tabela; o plano Spark conserva separadamente o volume solicitado.
8. Em **Revisão**, confira destino, quantidades, dependências, aprimoramentos e limites. Marque **Revisei o escopo, os avisos e o uso de dados sintéticos** para liberar a geração. Qualquer alteração posterior exige nova confirmação.
9. Selecione **Gerar plano e prévia sintética**. Confira tabelas, linhas, medidas avaliadas/não avaliadas e joins íntegros. DAX complexo fica sem valor em vez de receber um número inventado.
10. Baixe o **Plano JSON**, a **Amostra sintética**, o **Script dbldatagen** ou o **HTML interativo**. O script não grava nada enquanto `WRITE_TO_UC = False`; peça revisão técnica antes de executá-lo ou alterá-lo.

**Privacidade do rascunho:** o download não é enviado nem salvo automaticamente pelo aplicativo. Ele contém suas escolhas, nomes de artefatos e expressões DAX, embora não contenha o relatório ou os dados de origem. Guarde e compartilhe esse JSON somente em local autorizado. Não há histórico multiusuário ou persistência do relatório no navegador.

O teste de usabilidade com pessoas não técnicas continua pendente. O roteiro de sessões e os procedimentos Windows/Desktop estão em `docs/ROTEIRO-VALIDACAO-EXTERNA.md`; o aceite Chrome automatizado não substitui essa observação humana.

**A prévia é para testar layout, navegação, integridade e carga fictícia.** Ela não comprova os números reais, as permissões nem a velocidade do relatório de produção. A seed é repetível dentro de cada motor, mas a amostra TypeScript e o Spark podem gerar valores diferentes. Para homologar, você ainda precisará das evidências reais descritas acima.

#### Como interpretar as recomendações

As recomendações usam somente o que ficou legível no arquivo. Cada cartão informa categoria, prioridade, motivo, ação sugerida e evidências:

- **Performance:** medir consulta e apresentação antes de otimizar warehouse, layout físico ou quantidade de visuais.
- **Governança:** confirmar objetos e owners no Unity Catalog, completar lacunas de extração e formalizar o aceite por versão.
- **Ontologia:** reconciliar medidas e contexto de filtro antes de criar metric views ou conceitos reutilizáveis no Genie.
- **Segurança:** reprojetar RLS/OLS e identidades, aplicar menor privilégio e testar também um acesso que deve ser negado.

Essas ações são propostas. A ferramenta não cria métricas, não muda permissões e não configura a integração oficial sozinha. A integração de metadados Power BI pode complementar a linhagem no Unity Catalog, mas não substitui a identidade do usuário nas consultas deste aplicativo.

#### Como comparar o desempenho das versões

1. Em **Performance · baseline × destino**, selecione **Baixar modelo de tempos**. O JSON terá uma linha `report:open` para a abertura do relatório e uma linha para cada visual identificado.
2. Meça o Power BI original com o [Performance Analyzer](https://learn.microsoft.com/en-us/power-bi/create-reports/performance-analyzer). Meça o novo relatório em condição equivalente: mesmos dados, filtros, período, identidade e contexto de execução.
3. Copie as durações para `sourceDurationMs` e `targetDurationMs`, em milissegundos. Se disponíveis, preencha também `sourceDaxMs` e `targetDaxMs`. Deixe `null` quando não houver medição.
4. Escolha **Importar tempos**. A tela mostrará **Mais rápido**, **Mais lento**, **Equivalente** ou **Pendente**. Um percentual positivo significa ganho de tempo.
5. Revise primeiro os visuais mais lentos e selecione **Baixar comparativo** para anexar o resultado ao aceite.

O tempo exibido em **analisar esta estrutura no BFF** mede apenas a importação do arquivo; não é a abertura do relatório. O export gerado diretamente pelo Performance Analyzer ainda não é lido automaticamente: copie os tempos para o modelo da ferramenta. A soma dos visuais não representa necessariamente a abertura total, pois visuais podem executar em paralelo. Performance e valores são evidências diferentes: um relatório mais rápido ainda precisa homologar seus números.

#### Qual destino escolher?

| Opção | Escolha quando... | O que a ferramenta entrega agora |
|---|---|---|
| **Manter Power BI + Databricks SQL** | Você quer conservar o relatório, o DAX e as interações, melhorando apenas a fonte ou o desempenho. | Plano de continuidade e otimização; não altera seu workspace. |
| **Databricks AI/BI + metric views** | Você quer um dashboard nativo Databricks e métricas reutilizáveis. | Plano e orientação de importação; PBIT com modelo legível é o melhor ponto de partida. |
| **AI/BI publicado ou incorporado** | O dashboard nativo será aberto por link ou dentro de um portal. | Plano de publicação/integração; o dashboard AI/BI ainda precisa ser criado e validado. |
| **React interativo + BFF** | Marca, navegação e interações personalizadas são prioritárias. | Prévia estrutural e, separadamente, prévia local com dados sintéticos; dados reais ainda não conectados. |
| **HTML interativo autocontido** | Você quer revisar a estrutura ou uma simulação offline em um único arquivo. | Blueprint estrutural e snapshot sintético para download, sempre identificados. |
| **Genie + ontologia Power BI** | Você quer fazer perguntas usando a terminologia do modelo original. | Plano semântico; não recria as páginas do relatório. |
| **Transição híbrida** | Você prefere migrar por partes sem desligar o Power BI imediatamente. | Plano de etapas e critérios de aceite. |

A recomendação automática ajuda a começar, mas não toma a decisão por você. **React estrutural**, **blueprint HTML**, **JSON** e a **simulação sintética React/HTML** já são gerados nesta versão. As outras opções mostram o caminho, os prós, os contras e os requisitos; nenhuma publica recursos automaticamente.

**Importante:** a baseline é estrutural, não uma cópia pronta do relatório. Ela não carrega dados reais nem migra permissões. A simulação avalia somente DAX simples sobre dados fictícios e não homologa produção. De um PBIX, o aplicativo lê as páginas e também o modelo: tabelas, medidas, relacionamentos e regras de acesso. As linhas de dados são descartadas. Em **Baixar projeto editável**, você recebe uma cópia em PBIP para abrir no Power BI Desktop.

Se você tiver somente um link, use **Link do Power BI**. A ferramenta verificará o endereço e informará se o acesso online ainda precisa ser configurado pela empresa. Um link privado não concede acesso por si só; nunca envie senha ou token junto com ele. Para avançar imediatamente, prefira baixar o arquivo e usar a opção de upload.

## 2. Antes de começar: demonstração ou dados da empresa?

### Explorar demonstração

Use para aprender e testar os modelos.

- Todos os números são fictícios.
- Nenhuma tabela da empresa é consultada.
- Não é necessário ter uma conta Databricks conectada.

A tela identifica esses resultados como **Dados sintéticos · demonstração**.

### Entrar com Databricks

Use para consultar os dados permitidos à sua conta.

- A conexão precisa ter sido configurada pelo responsável técnico.
- Você entra com sua identidade Databricks.
- A consulta usa o Genie Space/Agent preparado pelo administrador.
- A tela identifica esses resultados como **Dados Databricks · Genie**.

Se o botão de entrada estiver desativado ou a conexão ainda não tiver sido validada, peça ajuda ao responsável pelo ambiente. Não envie senhas, tokens ou segredos pela pergunta.

**No Databricks Apps:** abra a URL oficial fornecida após o deploy. A plataforma conduz o login e pode pedir autorização para o escopo `genie`; não existe um botão separado de entrada ou saída no aplicativo. Se aparecer a orientação de configuração, peça ao responsável para habilitar **User authorization → Genie** no app. Para sair completamente, use o logout da própria plataforma Databricks.

### Se o computador não puder instalar CLIs

Você não precisa instalar Azure CLI, Databricks CLI ou Teams CLI para usar um aplicativo já publicado. Peça ao responsável uma destas rotas:

1. **Melhor padrão, quando existir:** URL HTTPS do Databricks Apps ou do portal React+BFF. Abra o endereço e faça login no navegador.
2. **Avaliação local com OAuth pronto:** o responsável configura o acesso no servidor; você abre o portal local e entra com Databricks. Não copie segredos para o terminal ou chat.
3. **Sem configuração:** execute a demonstração HTML com dados fictícios. Ela não consulta dados da empresa.

Para preparar essas opções, o responsável executa `cd app && npm run setup:no-cli`. O assistente escolhe como padrão a melhor rota já configurada, mas permite selecionar outra. O comando `npm run setup` também oferece esse fallback se não encontrar o Databricks CLI. Nenhum desses caminhos cria recursos ou comprova permissões automaticamente.

### Processo automático

O responsável pode executar `cd app && npm run setup:auto`. A ferramenta verifica as opções na ordem acima, testa a URL publicada ou o servidor local, evita abrir uma segunda instância e abre o navegador. Se uma rota falhar tecnicamente, a próxima é tentada com um aviso; se o acesso for negado, não há tentativa de contornar a permissão.

Quando um servidor local for iniciado, ele fica vinculado ao assistente e pode ser encerrado com `Ctrl+C`. Para uma demonstração automática com números fictícios, o comando é `npm run setup:auto -- --demo`. O login e a revisão dos números continuam sendo seus; nenhum recurso da empresa é criado automaticamente.

## 3. Criar seu primeiro dashboard

### Passo 1 — Escreva o pedido

Na caixa **Pedido em texto livre**, explique o que deseja saber.

Um bom pedido costuma ter:

- **O quê:** vendas, despesas, clientes, SLA, qualidade etc.
- **Período:** hoje, último mês, este ano ou um intervalo de datas.
- **Separação:** por região, equipe, produto, canal ou outro grupo.
- **Comparação:** meta, orçamento, mês anterior ou outro período, se necessário.

Exemplo simples:

> Mostre as vendas dos últimos 90 dias por região.

Exemplo mais completo:

> Compare a receita realizada com a meta mensal de janeiro a junho deste ano e mostre os maiores desvios por região.

Selecione **Sugerir modelos**. Você também pode usar `Ctrl + Enter`; no Mac, `⌘ + Enter`.

### Passo 2 — Escolha a apresentação

A ferramenta mostra três cartões. O primeiro aparece como **RECOMENDADO**, mas você pode escolher outro.

Leia em cada cartão:

- a finalidade do relatório;
- os tipos de gráfico que serão usados;
- o tipo de história que aquele formato ajuda a contar.

Clique no cartão desejado e depois em **Gerar dashboard**.

### Passo 3 — Revise o resultado

Antes de usar os números em uma decisão, confira:

1. **Título e pergunta:** representam o que você pediu?
2. **Origem:** demonstração ou Databricks?
3. **Data de geração:** os dados correspondem ao momento esperado?
4. **Indicadores principais:** os valores fazem sentido? Verifique se o rótulo informa **soma das linhas retornadas** ou **primeira linha**. Uma soma vale somente para o recorte recebido, especialmente se houver aviso de truncamento; medidas como margem, taxa e média não são somadas automaticamente.
5. **Gráficos:** passe o mouse sobre os elementos para ver detalhes. Em rankings com “maiores” ou “top”, confira se as barras estão ordenadas pela medida. IDs devem identificar registros, não aparecer como valores de negócio.
6. **Períodos e categorias:** ano e trimestre devem aparecer juntos, como `Q2/2024`. Vários períodos podem ter uma série por produto ou região; quando houver apenas um período, o sistema usa barras por categoria em vez de uma linha sem evolução.
7. **Tabela:** os valores conferem com os gráficos?
8. **Leitura do resultado:** a explicação é coerente com os números?
9. **Fontes e rastreabilidade:** abra esse painel para ver a descrição da consulta, as tabelas/views referenciadas no SQL, o SQL completo e os IDs técnicos. As referências são detectadas no texto do SQL; confirme a linhagem oficial no Unity Catalog quando necessário.
10. **Selo da Genie**, se o responsável o ativou: **Homologado com o Power BI** é uma consulta já conferida; **Medidas homologadas, recorte novo** usa medidas conferidas em outra combinação; **Fora do que foi homologado** ainda não tem prova. O selo vale para a consulta, não para o texto da resposta.
11. **Resposta sem consulta:** se o Genie pedir mais contexto, a tela informará que não houve SQL, tabela ou gráfico. Detalhe domínio, métrica, período e regra desejada; isso não deve ser tratado como uma tabela vazia.

Para decisões críticas, valide os resultados com o responsável pelos dados. Uma resposta automática pode estar incompleta ou usar uma interpretação diferente da esperada.

### Passo 4 — Continue ou comece outra análise

Para detalhar o mesmo assunto, escreva uma nova pergunta, por exemplo:

> Agora mostre apenas a região Sul e compare com o mesmo período do ano anterior.

Na conexão Genie, a ferramenta pode manter o contexto da conversa. Se aparecerem botões em **Continue a análise**, clique em uma sugestão para reutilizá-la.

Para mudar completamente de assunto, selecione **Nova análise**.

## 4. Biblioteca de modelos: qual escolher?

| Se você quer... | Modelo recomendado | O que você verá na demonstração |
|---|---|---|
| Um resumo para liderança | **Visão executiva** | Evolução, comparação e composição do resultado |
| Entender vendas e conversão | **Performance comercial** | Funil, ranking e relação entre medidas |
| Acompanhar operação e SLA | **Operação em tempo real** | Evolução, indicador de atingimento e mapa de calor |
| Explorar padrões e segmentos | **Explorador analítico** | Coortes, distribuição e composição por grupos |
| Explicar orçamento e resultado | **Relatório financeiro** | Ponte de variações, realizado versus orçado e despesas |
| Avaliar confiança nos dados | **Qualidade & governança** | Perfil de qualidade, cobertura e testes |

Na conexão real, o sistema adapta os gráficos aos dados retornados. Por isso, o resultado pode ser diferente da demonstração e, em alguns casos, pode aparecer somente uma tabela.

## 5. Exemplos de perguntas

### Visão executiva

> Faça um resumo executivo dos principais KPIs deste trimestre e destaque os desvios em relação à meta.

### Comercial

> Mostre o funil comercial por etapa, a taxa de conversão e o desempenho por equipe nos últimos 90 dias.

### Operacional

> Analise o SLA diário do último mês, os horários de maior demanda e os incidentes por equipe.

### Analítico

> Explore a retenção por coorte mensal e mostre a distribuição dos clientes por segmento.

### Financeiro

> Compare orçamento e realizado por mês, explique a variação das despesas e mostre a composição por centro de custo.

### Governança

> Mostre a qualidade das tabelas por domínio, a cobertura dos testes e os principais problemas de conformidade.

### Quando a resposta vier genérica

Acrescente período, grupo e métrica. Por exemplo, em vez de:

> Como estão as vendas?

Use:

> Qual foi a receita líquida por região e por mês nos últimos seis meses, comparada com a meta?

## 6. Personalizar a marca

Na tela principal, selecione **Personalizar marca** no cabeçalho. Você pode:

1. informar o nome da empresa;
2. enviar um logo PNG, JPEG ou WebP de até 2 MB;
3. escolher as cores principais da interface;
4. escolher as seis cores usadas nos gráficos;
5. escrever as diretrizes da marca, como uso do logo e apresentação dos números.

Selecione **Aplicar marca**. A tela muda imediatamente e os próximos HTMLs baixados levam o logo, as cores e as diretrizes. As regras aparecem como texto no relatório; elas não alteram os dados nem a consulta.

A personalização fica salva **somente neste navegador**. Ela não acompanha você em outro computador, celular ou navegador e não muda a tela de outros usuários. Para voltar à identidade definida pelo responsável pelo aplicativo, abra a personalização, selecione **Restaurar padrão** e depois **Aplicar marca**.

Confira se o texto continua legível com as cores escolhidas. Não envie SVG nem links de imagem: nesta versão, o logo precisa ser um arquivo PNG, JPEG ou WebP. O HTML continua funcionando sem internet porque o logo fica incorporado ao arquivo.

## 7. Escolher onde perguntar e como receber o resultado

Você pode usar mais de uma opção. A melhor escolha depende do que deseja fazer:

| Se você quer... | Escolha | O que você recebe | Principal cuidado |
|---|---|---|---|
| Perguntar no Teams sem escolher layouts | **Databricks Genie app oficial**, se instalado pela empresa | Resposta, fontes, sugestões de continuação e, quando disponível, gráfico como imagem | Não é o nosso dashboard React e não gera nosso HTML interativo |
| Pedir no Teams e escolher o modelo visual | **Nosso bot com cartão + link** | Um cartão que abre a experiência com três modelos, React e opção de HTML | O cartão ainda não é o dashboard pronto; você revisa e gera depois de abrir o link |
| Perguntar diretamente no Databricks | **Genie One oficial** | Experiência oficial de conversa e acesso aos recursos compartilhados com você | A apresentação segue o produto oficial, não nossa biblioteca de seis modelos |
| Usar o dashboard customizado com login Databricks | **Databricks Apps + React** | Nossos layouts, gráficos, tabela, SQL, marca e exportação HTML | O app precisa estar publicado e você precisa autorizar o acesso `genie` |
| Usar um portal independente do Databricks | **React + BFF local ou externo** | A mesma experiência customizada em um endereço local ou HTTPS | O endereço local é individual; o externo precisa ser disponibilizado pelo responsável |
| Levar uma fotografia do relatório | **HTML interativo** | Arquivo com gráficos, filtros e pesquisa, mesmo sem internet | Não atualiza nem controla quem abre; compartilhe somente com pessoas autorizadas |
| Consumir um dashboard AI/BI já publicado | **AI/BI nativo ou incorporado** | O dashboard oficial existente | Não cria automaticamente um dashboard novo a partir da sua pergunta |

### 7.1 Usar o Databricks Genie app oficial no Teams

Se a empresa já tiver instalado o aplicativo:

1. abra **Databricks Genie** nos aplicativos do Teams;
2. em uma conversa direta, escreva sua pergunta;
3. se solicitado, selecione **Configure**, informe o endereço do workspace e entre com sua conta Databricks;
4. use `config` quando precisar revisar workspace, privacidade ou Genie Agent;
5. confira a resposta, as fontes e os números antes de usar o resultado;
6. use `newchat` para começar uma conversa sem o contexto anterior.

O e-mail da conta Teams deve ser o mesmo da conta Databricks. Se a instalação ou o consentimento for bloqueado, peça ajuda ao administrador Microsoft; não envie senhas ou tokens para o suporte.

O aplicativo oficial usa sua identidade e permissões do Databricks. As visualizações aparecem como imagens na resposta. Recursos como PDF, envio de arquivos e agendamento têm condições próprias e não equivalem ao HTML deste projeto.

### 7.2 Usar nosso bot com escolha de dashboard

Se o responsável tiver instalado nosso bot, escreva sua pergunta na conversa, por exemplo:

> Compare vendas com a meta por região neste ano.

O Teams responderá com um cartão. Selecione **Revisar e gerar dashboard** para abrir o endereço oficial configurado. Depois:

1. entre com sua identidade Databricks, se solicitado;
2. confira a pergunta já preenchida;
3. compare os três modelos e escolha um;
4. gere o dashboard e revise os números;
5. baixe o HTML se precisar de uma cópia offline.

O cartão é uma entrada para a experiência autenticada, não um dashboard pronto. HTML e React não executam dentro da mensagem do Teams. O destino pode ser o React+BFF externo ou o Databricks Apps; o responsável pela configuração informará o endereço oficial.

O link local é adequado apenas na máquina/intranet; o link externo funciona pela URL HTTPS publicada; o Apps abre no workspace Databricks; o HTML é uma cópia sem atualização. Teams Tab e geração automática pelo nosso bot não fazem parte desta versão.

### 7.3 Comparar as opções no seu ambiente

O responsável técnico possui uma matriz com prós, contras e testes em `docs/ENTREGA-E-TEAMS.md`. O objetivo é testar as mesmas perguntas nos canais disponíveis e comparar resposta, números, segurança e facilidade de uso. Uma opção somente deve ser considerada aprovada depois do teste real; “instalada” ou “documentada” não significa “validada”.

## 8. Baixar e usar o HTML interativo

Depois de gerar o dashboard:

1. Selecione **Baixar HTML interativo**.
2. Aguarde o download do arquivo `.html`.
3. Abra o arquivo com um navegador moderno.
4. Use **Filtrar categoria** em cada gráfico para examinar um grupo.
5. Use **Pesquisar na tabela** para localizar um valor em qualquer coluna.
6. Abra as seções de SQL, se precisar revisá-las.

O arquivo já contém os gráficos e os dados exibidos. Ele abre sem o aplicativo e sem internet.

### O que o HTML não faz

- Não busca dados novos no Databricks.
- Não atualiza números automaticamente.
- Não executa uma nova pergunta.
- Não verifica a identidade de quem abre o arquivo.
- Não pode ser bloqueado remotamente depois de compartilhado.

As perguntas sugeridas no final servem como ideias para uma nova análise dentro do aplicativo; elas não executam consultas no HTML.

## 9. Compartilhar com segurança

**Atenção:** ao baixar o HTML, você cria uma cópia dos dados exibidos.

Antes de enviar o arquivo:

- confira se a tabela contém informações pessoais, confidenciais ou sensíveis;
- verifique se todas as pessoas destinatárias têm autorização para ver esses dados;
- não publique o arquivo em sites, grupos ou pastas públicas;
- lembre-se de que filtros escondem linhas apenas visualmente: os dados continuam dentro do arquivo;
- prefira a experiência React autenticada quando o acesso precisar ser controlado e revogado.

Se você não tiver certeza sobre a classificação dos dados, pergunte ao responsável antes de compartilhar.

## 10. Solução de problemas

### O botão “Entrar com Databricks” está desativado

A conexão ainda não está configurada. O responsável técnico precisa informar host, OAuth App e Genie Space/Agent no servidor. Enquanto isso, use a demonstração, se disponível.

### O login não é concluído

Tente novamente em uma janela normal do navegador. Se continuar, envie ao administrador a hora do erro. Ele deverá revisar o redirect OAuth, os escopos, o aplicativo e a habilitação no Databricks.

Não compartilhe o client secret nem copie tokens para outras pessoas.

### O endereço local mudou de porta

Isso significa que a porta solicitada já estava ocupada. Use a URL exibida no terminal. Se o login OAuth falhar depois da mudança, o administrador precisa cadastrar o redirect da nova porta ou liberar a porta original.

### “Origem da requisição não autorizada”

Abra a ferramenta pelo endereço oficial configurado, e não por um link alternativo ou uma cópia diferente. Atualize a página e tente de novo.

### “Sessão expirada”

Entre novamente com Databricks. Por segurança, as sessões têm duração limitada.

### O Genie demorou demais

Refine a pergunta, reduza o período ou peça menos análises de uma vez. Se o problema persistir, o administrador deve verificar o Space/Agent e o warehouse.

### O dashboard aparece sem gráfico

O resultado pode não ter uma estrutura numérica adequada. Consulte a tabela e tente pedir uma métrica e uma separação, por exemplo: “receita por mês”.

### Apareceu um aviso de resultado limitado

A resposta tinha mais linhas do que o limite do aplicativo. Refine o pedido por período, região ou grupo. Não trate o recorte como se fosse o total completo sem validar. O mesmo aviso aparece quando a Genie entrega a resposta em partes, porque só a primeira entra na tela.

### O selo da Genie diz “Fora do que foi homologado”

A consulta não bate com nenhuma das que já foram conferidas com o Power BI. O número pode estar certo, mas ninguém provou. Peça de outro jeito ou confira com o responsável antes de usar.

### Os dados estão somente em links externos

Esta versão não baixa resultados disponibilizados apenas por links externos assinados. Refaça a pergunta de forma mais específica ou peça apoio ao administrador.

### A tabela mostra poucas linhas no aplicativo

A tabela React mostra as primeiras 12 linhas recebidas. Os gráficos podem usar mais linhas. O HTML permite pesquisar todas as linhas que foram incorporadas, mas ainda respeita o limite do resultado recebido.

### O HTML não mudou depois que os dados foram atualizados

Esse é o comportamento esperado: o HTML é uma fotografia do momento da geração. Volte ao aplicativo e gere um novo dashboard para obter dados atualizados.

### O HTML abriu, mas um gráfico não apareceu

Use uma versão atualizada de Chrome, Edge, Firefox ou Safari e abra o arquivo novamente. Se o problema continuar, gere um novo download. Não remova as proteções do arquivo para tentar corrigi-lo.

### Não encontro a demonstração

Ela é desativada automaticamente em produção e também pode ser desligada pelo administrador. Use a conta Databricks, se a conexão estiver disponível.

### O PBIX mostrou páginas, mas não mostrou o modelo

Isso acontece quando o relatório usa um modelo publicado no serviço: o arquivo não traz as tabelas nem as medidas. Peça o modelo em **PBIT** ou projeto **PBIP** a quem administra a área. Se o arquivo tiver um rótulo de confidencialidade com criptografia, ele não pode ser lido. Em outros casos, abra-o no Power BI Desktop, exporte **PBIT** ou salve como **PBIP** e envie novamente. Não use o blueprint como prova de que medidas, RLS ou relacionamentos foram convertidos.

### O blueprint Power BI abriu sem números

O **blueprint estrutural** serve para revisar páginas, tipos e posições e permanece sem dados. Se quiser testar gráficos antes de ter acesso às fontes, abra **Planejar e simular** e gere explicitamente o gêmeo sintético. Os números dessa prévia são fictícios; a ligação aos dados reais, a conversão completa das medidas e a validação das permissões continuam sendo etapas posteriores.

### O link do Power BI não foi importado

A leitura online exige login Microsoft e autorização da empresa, que ainda não foram configurados nesta versão. Baixe o arquivo PBIX/PBIT ou exporte PBIP e use o upload. Não compartilhe credenciais para contornar a pendência.

## 11. Glossário sem jargões

- **Dashboard:** uma tela que reúne números, gráficos e explicações.
- **HTML:** um arquivo que abre no navegador, como uma página da internet. Neste projeto, funciona offline.
- **React:** tecnologia usada na interface interativa principal. Você não precisa instalá-la para usar a ferramenta já publicada.
- **KPI:** indicador principal, como receita, margem ou SLA.
- **BFF:** o intermediário protegido entre a tela e o Databricks. Ele guarda tokens e controla as consultas.
- **OAuth:** forma de entrar com sua conta sem entregar sua senha ao aplicativo.
- **OBO:** uso da sua identidade nas consultas, em vez de uma conta genérica compartilhada.
- **Genie Space/Agent:** área preparada no Databricks para responder perguntas sobre determinados dados.
- **SQL warehouse:** recurso do Databricks que executa as consultas.
- **Unity Catalog:** camada que organiza dados e permissões no Databricks.
- **SQL:** linguagem usada para consultar os dados. A ferramenta mostra a consulta para conferência.
- **Snapshot:** cópia dos dados e gráficos em um momento específico; não se atualiza sozinho.
- **Adaptive Card:** cartão do Teams com texto e botões; nesta versão, abre a interface autenticada para gerar o dashboard.
- **Teams Tab:** guia do Teams capaz de incorporar React; não está incluída nesta versão.
- **Dados sintéticos:** dados fictícios usados somente para demonstração.
- **DAX:** linguagem das fórmulas do Power BI.
- **Metric view:** medidas guardadas no Databricks, para todos usarem a mesma conta.
- **Réplica:** cópia editável do relatório original, para abrir no Power BI Desktop.
- **Selo da Genie:** etiqueta que diz se a consulta já foi conferida com o Power BI.
- **Coorte:** grupo de clientes ou registros acompanhado ao longo do tempo.
- **Resultado truncado:** resposta cortada porque ultrapassou o limite de linhas do aplicativo.

## 12. Checklist rápido

Antes de gerar:

- [ ] Sei se estou na demonstração ou usando dados reais.
- [ ] Minha pergunta informa métrica, período e separação.
- [ ] Não incluí senhas, tokens ou dados desnecessários no texto.

Antes de decidir:

- [ ] Conferi título, período, números, gráficos e tabela.
- [ ] O gráfico compara a métrica pedida, sem usar IDs como se fossem valores de negócio.
- [ ] Em séries temporais, o eixo mostra o período completo e cada produto/região está identificado.
- [ ] Os KPIs dizem claramente se representam total, média ou o primeiro/maior resultado.
- [ ] Li os avisos de limitação ou truncamento e o selo da Genie, se houver.
- [ ] Validei resultados críticos com o responsável pelos dados.

Antes de compartilhar:

- [ ] Sei que o HTML contém uma cópia dos dados.
- [ ] Todos os destinatários têm autorização.
- [ ] Escolhi um canal aprovado pela empresa.

## 13. Onde pedir ajuda

- Para dúvidas de uso, mostre ao suporte a pergunta utilizada e o modelo escolhido.
- Para erros, informe o horário e a mensagem exibida, sem enviar segredos.
- Para acesso, configuração OAuth, Genie ou permissões, encaminhe ao administrador Databricks.
- O guia técnico está em `app/README.md`; a especificação para reconstrução está em `docs/ESPECIFICACAO-RECONSTRUCAO.md`.
- A comparação de canais, prós/contras e o plano de testes estão em `docs/ENTREGA-E-TEAMS.md`.
- O kit do trabalho está explicado em `kit-databricks/LEIA-ME.md`; o que a TI precisa saber está em `kit-databricks/PARA-A-TI.md`.
- Para migração de Power BI, a matriz de projetos, limites e referências está em `docs/POWERBI-PARA-DATABRICKS.md`.

## 14. O que já foi validado

### Dados reais — versão anterior

Em 16 de dezembro de 2026, as quatro perguntas iniciais do Bakehouse foram executadas no Databricks Apps com uma identidade. Todas retornaram dados, SQL, narrativa, tabela e gráfico sem truncamento. O resultado foi classificado como **apto com restrições**, não como prontidão empresarial:

- os números da tabela e da narrativa foram coerentes entre si;
- em franquias e clientes, o identificador numérico também apareceu como medida do gráfico e como KPI;
- no relatório trimestral, a linha usou somente o ano, sem separar os produtos em séries;
- alguns KPIs mostraram o primeiro resultado, e não um total geral;
- rankings baseados em CTE não tinham garantia de ordenação no `SELECT` final.

Os valores exatos, consultas e evidências estão em `docs/ACEITE-FUNCIONAL-GOVERNANCA.md`.

### Correções e nova validação real — v0.2.0

Em 17 de dezembro de 2026, essas quatro limitações de apresentação foram corrigidas, testadas localmente e confirmadas novamente no Databricks Apps com uma identidade:

- IDs não são tratados como valores de negócio;
- medidas aditivas mostram a soma do recorte recebido; medidas não aditivas informam que o valor é da primeira linha;
- rankings são ordenados pela medida;
- período completo e séries por categoria são usados quando há evolução; um único período vira barras por categoria.

A suíte local da v0.2.0 aprovou **56 testes**; com o laboratório Power BI, naquela data, a regressão aprovou **74 testes**. No Apps, as quatro perguntas retornaram HTTP 200 e os KPIs agregados foram **55.713** para produtos, **18.960** para franquias, **2.634** para clientes e **66.471** para o recorte trimestral de seis produtos. O último caso usou barras horizontais e exibiu a nota de que um único Q2 não representa evolução temporal.

O HTML desse resultado real foi baixado e abriu automaticamente no Chrome. A pesquisa `Tokyo` retornou **1 de 6 linhas**, o filtro `Tokyo Tidbits` foi aplicado e restaurado e nenhuma requisição HTTP/HTTPS foi observada. Na revisão visual, a narrativa apresentou marcadores Markdown `**` como texto; essa limitação cosmética não altera os números nem o gráfico verificados.

O teste com uma segunda identidade e um acesso negado controlado ainda está pendente. Portanto, o funcionamento com uma conta não deve ser interpretado como comprovação de governança para todos os usuários.

No **Genie One oficial web**, a pergunta dos cinco produtos também foi concluída com os mesmos valores quando o Agent Bakehouse foi selecionado explicitamente. No modo Auto, outro domínio foi escolhido; por isso, confira sempre o Agent e a fonte antes de aceitar a resposta.

O detalhamento histórico e a nova rodada estão em `docs/ACEITE-FUNCIONAL-GOVERNANCA.md`, seções 8 a 10. Em uma cópia local posterior, a correção UX-001 passou a renderizar o negrito com segurança e manteve pesquisa, filtro e ausência de rede em 1440/375 px; o aceite local está na seção 19. A correção foi publicada e verificada no HTML analítico do deployment `01f1fca3fd961d048448c173fab4636f`, conforme a seção 24.

### Laboratório Power BI — validação local e no Databricks Apps

Os exemplos públicos PBIT e PBIP foram importados e navegados. A prévia React, os sete planos de destino e os downloads JSON/HTML foram verificados em desktop e celular. Os dois arquivos apresentaram 1 página, 11 visuais, 6 tabelas, 51 colunas, 1 medida e 5 relacionamentos, sem dados incorporados. A especificação baixada confirmou `containsData=false`, e o blueprint bloqueia conexões externas.

O aceite do assessment também verificou baseline/fingerprint, oito cartões de inventário e três indicadores. Uma divergência sintética de 100 × 50 foi diagnosticada e, depois da nova evidência, a matriz foi baixada como `approved-scope`, com três tentativas. O lote com três arquivos manteve duas fingerprints e um grupo de possíveis versões; a pasta PBIP válida gerou zero falhas e ignorou um arquivo auxiliar. Esses números de homologação são massa de teste, não valores extraídos do Power BI.

Em 17 de dezembro de 2026, o laboratório também foi publicado e verificado no Databricks Apps. O PBIT gerou a baseline `5b1633268bcb97b8`, começou em **Aguardando evidências** e passou a **Escopo homologado** depois da importação da mesma evidência sintética de teste. O lote com PBIT e PBIP gerou duas baselines e zero falhas, sem dados carregados. Isso confirma o funcionamento da interface publicada, não a homologação de números reais.

Em 18 de dezembro de 2026, o incremento **local** de assessment v2 foi verificado com PBIT e PBIP. Cada arquivo apresentou seis recomendações, seis objetos Databricks mapeados e 12 observações de performance. Uma evidência de tempos explicitamente sintética produziu dois ganhos, uma regressão, uma equivalência e oito pendências; os dados permaneceram ao alternar entre abas. A página não teve overflow em 1440/375 px, a importação respondeu HTTP 200 e o console não registrou erros. O Unity Catalog não foi consultado e nenhum ganho real de performance foi medido. Detalhes na seção 14 do aceite.

Em 18 de dezembro de 2026, o novo estúdio **Planejar e simular** também foi verificado localmente com o PBIT. Foram percorridos migração completa, seletiva, aprimoramento e redesenho, além do perfil de carga. Os quatro downloads — plano, amostra, script `dbldatagen` e HTML — foram gerados; o script passou na verificação de sintaxe e o HTML abriu offline com gráfico. A suíte registrou **93 testes**, lint, build, auditoria sem vulnerabilidades conhecidas e nenhum erro de console/HTTP no aceite. Desktop 1440 px e celular 375 px não tiveram overflow da página. Detalhes na seção 15 do aceite.

Na sequência, o caminho **Sem CLI** foi validado com processos reais sem o executável Databricks no `PATH`: acesso direto, HTML e fallback do setup geral. O `setup:auto --demo` também iniciou uma instância real sem CLI, confirmou HTTP 200 no health check e encerrou sem servidor remanescente. Isso valida os roteiros locais e a orquestração automática, não uma URL publicada ou conexão OAuth real. Detalhes nas seções 16 e 17 do aceite.

O aceite de integridade visual usou um PBIT de teste com 11 visuais e nomes propositalmente longos. React, blueprint e HTML offline apresentaram os nomes completos, quebra de linha em KPIs e gráficos e inventário dos visuais fora do canvas, em desktop de 1440 px e celular de 375 px, sem overflow horizontal nem erros de console. A regressão final passou a **106 testes**, mantendo lint, build, auditoria e Chrome offline aprovados. Detalhes na seção 18 do aceite.

Esse aceite comprova a leitura estrutural, a navegação, a comparação de evidências, o planejamento e a simulação, **não** a migração de um relatório empresarial. Ainda faltam rodar com um relatório real do trabalho, conectar um link com autorização Microsoft e publicar o destino escolhido. Detalhes nas seções 11 a 15 do aceite.

### Conversão, kit e Genie, com dados fictícios

Em 26 de dezembro de 2026, as medidas convertidas deram os mesmos números do Power BI em um Databricks de teste: 68 de 68 consultas SQL e 22 de 22 da metric view. A Genie acertou 24 de 24 respostas depois de um ajuste na instrução. O kit do trabalho passou em todas as situações de teste com serviços simulados. **Nada disso foi feito ainda com um relatório da sua empresa.**


## 15. Explorar versões do mesmo relatório

Depois de gerar um dashboard por pergunta em texto, use a seção **Versões do relatório** para escolher Executivo, Comercial, Operacional, Analítico, Financeiro ou Governança.

1. Clique na versão desejada.
2. Compare os gráficos com os campos disponíveis.
3. Confira a tabela e os KPIs, que permanecem os mesmos.
4. Se quiser uma cópia, selecione **Baixar HTML interativo** enquanto essa versão estiver marcada.

A troca é imediata e **não executa uma nova consulta**. Dados, KPIs, narrativa, SQL, data e identificação da conversa não mudam. O nome do arquivo inclui o modelo escolhido para ajudar a distinguir os downloads.

Nem todo gráfico serve para todo resultado. Gauge e radar exigem percentuais compatíveis; heatmap exige duas categorias e uma medida; dispersão exige duas medidas e pelo menos seis linhas. Quando o formato não é adequado, o aplicativo usa uma apresentação mais simples. Boxplot e waterfall permanecem preservados. Revise se o gráfico ajuda a responder sua pergunta antes de compartilhar.

### Validação local e publicada desta capacidade

Em 20 de dezembro de 2026, o fluxo sintético foi percorrido no Chrome com as seis versões. Nenhuma nova geração foi registrada, os dados permaneceram iguais e o HTML da versão analítica abriu offline com três gráficos e zero requisições externas. O seletor usou três colunas no desktop e duas em 375 px, sem overflow. Detalhes na seção 22 do aceite.

Na mesma data, uma primeira tentativa de nova consulta encontrou **HTTP 503 / App Not Available**. Após inicialização autorizada do app existente e login gerenciado, a sessão respondeu HTTP 200 e a pergunta dos cinco produtos foi concluída no Genie com HTTP 200, cinco linhas e KPI **55.713**. O HTML publicado das 15:05 passou em dados, pesquisa, filtro, responsividade e isolamento de rede, mas ainda exibia `**` na narrativa antes do novo deploy. O harness local repetiu as seis versões sobre esse snapshot real sem novas gerações. Detalhes na seção 23 do aceite.

Depois da correção de uma falha inicial de build, o incremento foi publicado no deployment `01f1fca3fd961d048448c173fab4636f`. Às **15:38**, uma nova consulta respondeu HTTP 200 com cinco linhas e KPI **55.713**. As seis versões publicadas preservaram dados, SQL, data e conversa, e a rede registrou somente a geração inicial. O HTML analítico publicado abriu offline com narrativa em negrito e zero rede. A regressão final aprovou **120 testes**, lint, build e auditoria. Detalhes na seção 24 do aceite.

## 16. Criar uma apresentação com os números

Depois de gerar um dashboard por pergunta em texto, abra **Criar apresentação com estes números**. Essa etapa não substitui os seis modelos visuais: ela organiza os mesmos números em uma história adequada ao público e à decisão.

| Opção | Quando usar |
|---|---|
| **Números & indicadores** | Apresentar fatos, valores e evidências em sequência direta. |
| **Storytelling técnico** | Explicar pergunta, método, evidências, SQL e limites para uma equipe técnica. |
| **Mista** | Combinar leitura de negócio e rastreabilidade técnica. |
| **Diretoria/executiva** | Concentrar resultado, desvios e decisões para a liderança. |
| **Defesa de indicador** | Sustentar um avanço ou sinalizar um risco com evidências. |

Na defesa, selecione o indicador e escolha **Exaltar avanço** ou **Sinalizar risco**. O sistema ajuda a estruturar a argumentação, mas não afirma sozinho que um indicador causou o cumprimento da meta nem que um problema certamente ocorrerá. Complete a revisão com causa, contexto, exposição, probabilidade, impacto e plano quando esses elementos forem necessários.

### Outliers e metas

O painel apresenta pontos fora do padrão pelo critério **1,5 × IQR**, quando há pelo menos quatro valores numéricos compatíveis. Use **Defender um indicador** no exemplo sugerido para abrir uma narrativa sobre aquele ponto. Um outlier é um convite à investigação, não prova de erro, fraude, causa ou impacto. Boxplot, waterfall e gauge não entram nessa detecção.

A comparação com meta aparece somente quando o resultado contém campos explícitos, como **Realizado** e **Meta**. Confira a semântica antes de apresentar: ficar acima da meta pode ser positivo para receita e negativo para custo ou atraso.

### Prévia, download e PDF

1. Escolha a narrativa e, se aplicável, indicador e tom.
2. Navegue pelas lâminas na prévia e confira números, afirmações e limites.
3. Selecione **Baixar apresentação HTML**.
4. Abra o arquivo em um navegador moderno; ele funciona sem internet e sem nova consulta.
5. Para gerar PDF, selecione **Imprimir / salvar PDF** e use a opção de salvar em PDF do navegador. O selo da Genie e os avisos de resultado cortado ou de dados sintéticos aparecem em cada página.

O arquivo não é PPTX. Como qualquer exportação, ele contém uma cópia dos dados exibidos e deve ser compartilhado somente com pessoas autorizadas. Este recurso foi validado localmente e publicado no Databricks Apps; uma pergunta Bakehouse real confirmou as cinco narrativas, os dois tons, o outlier e o HTML offline com uma identidade. Outros números, identidades e permissões continuam exigindo aceite próprio. Detalhes nas seções 25 e 26 do aceite.

## 17. Converter e recriar um relatório real no computador do trabalho

A aba **Importar Power BI** serve para entender e planejar. Para converter um relatório de verdade e comparar os números, use o kit da pasta `kit-databricks`. Ele roda no seu Windows, com a sua conta, sem instalar programas e sem ser administrador.

1. Extraia a pasta em um local do computador, como Documentos, e abra `INICIAR.cmd`.
2. Entre com a sua conta de trabalho e responda às telas: qual relatório, o que fazer e onde comparar. Você não edita nenhum arquivo.
3. Deixe as janelas abertas até o fim. O resultado abre sozinho.

Na tela **O que você quer fazer?**, marque uma ou mais opções: converter para o Databricks, recriar o relatório ou criar o catálogo de relatórios modernos. Para homologar, marque as duas primeiras. O catálogo é uma página à parte, com oito modelos animados: você indica qual campo é a data, a receita e o produto, e o kit recusa a medida cuja soma não bate com o total do Power BI.

Comece com **um relatório só**. As consultas ligam o SQL warehouse escolhido, o que tem custo. O kit só grava no Databricks se você marcar isso na tela, e nunca publica nada no Power BI.

### O que abrir primeiro

| Arquivo | Para quê |
|---|---|
| `prova-por-visual.html` | Ver um resultado só por visual. Aparece quando a conversão e a comparação da tela rodam juntas. |
| `comparacao-visual.html` | Ver original, réplica e HTML lado a lado. |
| `relatorio.html` | Ver as medidas, de onde vêm os dados e a comparação dos números. |
| `mapa-de-tabelas.html` | Ver todas as tabelas do Power BI, como se ligam e quais vêm ou não do Unity Catalog. |
| `nao-converte.md` | Saber o que não foi convertido e por quê. |
| `relatorio-em-html.html` | Usar o relatório em um arquivo só, sem internet. |
| `projeto-react.zip` | Entregar o mesmo painel à equipe técnica, para continuar o desenvolvimento. |
| `catalogo-de-relatorios.html` | Escolher entre modelos modernos, do resumo da diretoria à simulação, com os totais do Power BI. Não serve para homologar. |
| `catalogo-react.zip` | Entregar o catálogo à equipe técnica. |
| `replica-power-bi.zip` | Abrir a cópia editável no Power BI Desktop. |

### Como ler o resultado

- **Aprovado:** o Databricks deu o mesmo número do Power BI, o HTML ficou igual ao original e as duas comparações usaram os mesmos números. O Total das tabelas e os totais e subtotais das matrizes também foram conferidos.
- **Diferente:** algo não bateu. O motivo aparece ao lado.
- **Não conferido:** faltou permissão, houve limite ou a resposta veio incompleta. Não trate como igual.

- **Sem prova contra um Power BI de verdade:** a medida usa uma forma que ainda não foi comparada com o Power BI Desktop. Vale só onde a comparação der igual.
- **N maiores ou filtro sobre medida:** confira na tela se os itens do visual são os mesmos. A ordem dos filtros foi comparada com o Power BI Desktop só com dados fictícios.
- **Campos que o modelo não tem:** o relatório e o modelo podem ser de versões diferentes. Confira os arquivos antes de olhar os números.

Se o kit parar no meio, rode de novo e deixe marcado **Continuar de onde a última execução parou**.

Se você usa um agente, como o Copilot CLI, pode autorizar uma vez e deixar que ele repita converter, comparar e corrigir, sem aprovar cada passo. Rode `npm run entrega:autorizar` na pasta `app`; o que ainda depende de você está no [roteiro](ROTEIRO-COPILOT-ENTREGA.md#modo-autônomo-você-autoriza-uma-vez).

Um relatório importado mostra os dados da última atualização. Rode o kit logo depois de atualizar, para não comparar dias diferentes.

O HTML e o projeto React levam os números dentro deles. Valem os cuidados da seção 9: não os envie para o Git nem para quem não pode ver os dados. O passo a passo completo está em `kit-databricks/LEIA-ME.md`.
