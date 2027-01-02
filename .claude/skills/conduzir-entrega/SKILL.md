---
name: conduzir-entrega
description: Conduz um relatório do Power BI pelos cinco gates até a entrega e diz qual skill usar agora. Use quando pedirem para levar um relatório ao Databricks, começar, continuar ou retomar a entrega, saber em que etapa está ou o que falta.
---

# Conduzir a entrega

Descobre em que gate o trabalho está e chama a skill certa. Não converte nem aprova nada.

## Passos

1. Leia `AGENTS.md` e `docs/ROTEIRO-COPILOT-ENTREGA.md`. O roteiro é a fonte: se ele e esta skill divergirem, vale o roteiro.
2. Leia `artifacts/entrega/estado.md`, se existir.
3. Na pasta `app`, rode `npm run powerbi:conferir`. Ele só precisa do Node e não mostra nomes nem valores. Saída 2 quer dizer que há pendência. Sem pasta de resultados, o kit ainda não rodou: antes do gate 3, isso é esperado.
4. Escolha a primeira linha que se aplica:

| Situação | Gate | Skill |
|---|---|---|
| Cópia nova ainda não conferida, ou código alterado sem testes | 1. Preparar | `preparar-ambiente` |
| Sem arquivo confirmado pela pessoa, ou sem piloto | 2. Entender | `entender-relatorio` |
| Sem resultado do kit, ou pendência em "Modelo lido" ou "Tudo convertido" | 3. Converter | `converter-relatorio` |
| Pendência em versão, números, metric view, tela ou prova | 4. Provar | `provar-numeros` |
| Nenhuma pendência | 5. Entregar | `entregar-relatorio` |
| Um comando, teste ou conversão falhou | Qualquer | `corrigir-erro` |

5. Siga a skill escolhida até o gate dela. Só avance quando ele passar.
6. Atualize `artifacts/entrega/estado.md`, no modelo que está no fim do roteiro. Use "Relatório 1", e nunca o nome.

## Regras

- O próximo passo vem do comando, e não da sua avaliação.
- Um relatório por vez. O piloto vai até o aceite antes do próximo.
- Não abra `kit-databricks/entrada` nem `kit-databricks/resultados` sem a pessoa responsável dizer que a empresa permite.
- Não publique nada, não crie nada no Databricks e não faça commit nem push sem pedido explícito.

## Ao parar

Diga o gate, o que foi provado, o que falta e o que você precisa da pessoa.
