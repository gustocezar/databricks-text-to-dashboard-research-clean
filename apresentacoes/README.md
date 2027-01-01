# Apresentações

**Comece pela [apresentação única](apresentacao-unica/apresentacao-unica.pdf).** Ela reúne todo o projeto, com um índice central.

| Arquivo | Como abrir |
|---|---|
| [apresentacao-unica.pdf](apresentacao-unica/apresentacao-unica.pdf) | Aqui no GitHub ou em qualquer leitor. Sem animação. |
| [apresentacao-unica.html](apresentacao-unica/apresentacao-unica.html) | Baixe e abra no navegador. Um arquivo só, com animação, sem internet. |

## Índice das partes

O endereço depois do `#` abre o HTML direto na parte. Para uma lâmina, acrescente o número: `#modulos-5`.

| Parte | Endereço | Lâminas | Versão separada |
|---|---|---|---|
| Índice central, macro fluxo e lista de lâminas | `#indice` | 3 | |
| Entregas e agentes, para os times técnicos | `#framework` | 14 | |
| Conceitos, para quem decide | `#conceitos` | 22 | [HTML](conceitos-executivo/conceitos-executivo.html) |
| Módulos e comandos, para quem usa ou mantém | `#modulos` | 21 | [PowerPoint](modulos-e-comandos/modulos-e-comandos.pptx) |
| Estado e provas, para quem aprova | `#estado` | 12 | [PowerPoint](text-to-dashboard-v020/text-to-dashboard-v020.pptx) |
| Tempo e commits, para quem acompanha | `#tempo` | 5 | [PowerPoint](esforco-tempo-e-commits/esforco-tempo-e-commits.pptx) |

Teclas: setas avançam e voltam, `I` volta ao índice, `1` a `5` abrem as partes, `F` abre em tela cheia e `N` mostra as notas de quem apresenta.

## Atualizar

Edite os arquivos em `apresentacao-unica/fonte/` e monte de novo, nessa pasta, com Python 3:

```bash
python3 fluxo.py          # só se mudar um dos fluxos; grava também os desenhos do README
python3 montar.py --pdf   # HTML e PDF; o PDF pede o Chrome (CHROME_BIN aponta o executável)
```

A parte de conceitos é lida de `conceitos-executivo/conceitos-executivo.html`: mude lá e monte de novo. As versões em PowerPoint não são geradas: ao mudar um texto nas partes de módulos, estado ou tempo, atualize também o arquivo separado.
