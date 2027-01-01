"""Desenha o macro fluxo do projeto, animado, em SVG: claro e escuro para o README, e dentro da apresentação."""
import pathlib

T = 10  # segundos de uma volta completa
CORES = {
    'claro': dict(fundo='#F4F5F6', borda='#D3D9DE', cartao='#FDFDFE', linha='#C3CAD0', titulo='#1B1D21', texto='#454B53', fraco='#5F6770',
                  a='#0B7A70', b='#C2480E', hub='#1B1D21', hubt='#F4F5F6', hubc='#D5DADF', hubl='#1B1D21', faixa='#E3E7EA'),
    'escuro': dict(fundo='#1B1D21', borda='#33373E', cartao='#2A2D33', linha='#4B5159', titulo='#F4F5F6', texto='#D5DADF', fraco='#A5ADB5',
                   a='#3FD0C0', b='#FF8B4D', hub='#F4F5F6', hubt='#1B1D21', hubc='#454B53', hubl='#F4F5F6', faixa='#24272C'),
}
ICONES = {
    'pergunta': 'M4 5h16v11H10l-4 4v-4H4zM8 9h8M8 12h5', 'escolha': 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM14 17l2 2 4-5',
    'base': 'M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0zM4 6c0 4 16 4 16 0M4 12c0 4 16 4 16 0', 'selo': 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5',
    'painel': 'M3 4h18v14H3zM7 14v-3M12 14V8M17 14v-5M9 21h6', 'arquivo': 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
    'trocar': 'M4 8h15l-4-4M20 16H5l4 4', 'copia': 'M8 8h12v12H8zM8 16H4V4h12v4', 'prova': 'M4 6l2 2 3-4M12 6h8M4 13l2 2 3-4M12 13h8M4 20l2 2 3-4M12 20h8',
    'novo': 'M6 3h8l4 4v14H6zM14 3v4h4M9 15l2 2 4-5',
}
DESCRICAO = ('Dois caminhos da esquerda para a direita. No primeiro, a pergunta em texto passa pela escolha do modelo, pelo Databricks e pela '
             'conferência, e vira painel. No segundo, o relatório do Power BI é convertido e recriado, cada visual é provado em duas partes e sai '
             'um relatório novo. A consulta aprovada na prova vira selo nas respostas do primeiro caminho.')


def desenhar(tema, embutido=False):
    c = CORES[tema]
    o = []

    def no(x, y, h, icone, titulo, linhas, cor, t0, t1, hub=False):
        """Um cartão; t0 e t1 dizem em que parte da volta ele acende."""
        ct, cx = (c['hubt'], c['hubc']) if hub else (c['titulo'], c['texto'])
        o.append(f'<rect x="{x}" y="{y}" width="200" height="{h}" rx="14" fill="{c["hub"] if hub else c["cartao"]}" stroke="{c["linha"]}" stroke-width="2"/>')
        o.append(f'<rect class="mf-luz" x="{x}" y="{y}" width="200" height="{h}" rx="14" stroke="{cor}" stroke-width="5" opacity="0"><animate attributeName="opacity" '
                 f'dur="{T}s" repeatCount="indefinite" values="0;0;1;1;0;0" keyTimes="0;{t0:.3f};{t0 + .02:.3f};{t1:.3f};{t1 + .05:.3f};1"/></rect>')
        o.append(f'<path transform="translate({x + 16} {y + 14}) scale(1.25)" d="{ICONES[icone]}" stroke="{c['hubt'] if hub else cor}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>')
        o.append(f'<text class="mf-t" x="{x + 16}" y="{y + 74}" fill="{ct}">{titulo}</text>')
        for i, (dy, texto, forte) in enumerate(linhas):
            o.append(f'<text class="{"mf-f" if forte else "mf-p"}" x="{x + 16}" y="{y + dy}" fill="{ct if forte else cx}">{texto}</text>')

    def via(d, cor, t0, t1, seta=True, tracejada=False):
        """Uma ligação: linha parada, traço que corre e um ponto que atravessa entre t0 e t1."""
        m = f' marker-end="url(#mf-{tema}-{"a" if cor == c["a"] else "b"})"' if seta else ''
        o.append(f'<path d="{d}" stroke="{cor}" stroke-width="3" stroke-linecap="round" opacity=".45"{m}/>')
        o.append(f'<path class="mf-corre" d="{d}" stroke="{cor}" stroke-width="3" stroke-linecap="round"/>')
        k = f'keyTimes="0;{t0:.3f};{t1:.3f};1" dur="{T}s" repeatCount="indefinite"'
        o.append(f'<circle class="mf-ponto" r="8" fill="{cor}" opacity="0"><animateMotion path="{d}" calcMode="linear" keyPoints="0;0;1;1" {k}/>'
                 f'<animate attributeName="opacity" values="0;1;0;0" calcMode="discrete" {k}/></circle>')

    for x, nome in zip((40, 290, 540, 790, 1040), ('Entrar', 'Preparar', 'Consultar', 'Conferir', 'Entregar')):
        o.append(f'<text class="mf-c" x="{x}" y="38" fill="{c["fraco"]}">{nome}</text>')
    a, b = c['a'], c['b']
    via('M240 130H284', a, .10, .15); via('M490 130H534', a, .25, .30); via('M740 130H784', a, .42, .47); via('M990 130H1034', a, .76, .81)
    via('M240 448C268 448 262 368 284 368', b, .10, .15); via('M240 448C268 448 262 528 284 528', b, .10, .15)
    via('M490 368H534', b, .25, .30); via('M740 368H784', b, .42, .47); via('M490 528H784', b, .25, .47); via('M990 448H1034', b, .62, .67)
    via('M890 300V206', b, .62, .70)
    no(40, 60, 140, 'pergunta', 'Pergunta', [(100, 'Escrita na tela ou', 0), (122, 'vinda do Teams', 0)], a, .01, .10)
    no(290, 60, 140, 'escolha', 'Escolha', [(100, 'A pessoa decide', 0), (122, 'entre três modelos', 0)], a, .15, .25)
    no(540, 60, 376, 'base', 'Databricks', [(116, 'Genie', 1), (139, 'escreve o SQL', 0), (186, 'SQL warehouse', 1), (209, 'faz a conta', 0),
                                            (256, 'Unity Catalog', 1), (279, 'decide o que cada', 0), (302, 'pessoa pode ver', 0)], a, .30, .42, True)
    no(790, 60, 140, 'selo', 'Conferência', [(100, 'Avisos e selo em', 0), (122, 'cada resposta', 0)], a, .47, .76)
    no(1040, 60, 140, 'painel', 'Painel', [(100, 'React, HTML e', 0), (122, 'apresentação', 0)], a, .81, .93)
    no(40, 378, 140, 'arquivo', 'Relatório', [(100, 'Power BI em PBIX,', 0), (122, 'PBIT ou PBIP', 0)], b, .01, .10)
    no(290, 300, 136, 'trocar', 'Converter', [(99, 'DAX vira SQL e', 0), (121, 'metric views', 0)], b, .15, .25)
    no(290, 460, 136, 'copia', 'Recriar', [(99, 'Réplica, HTML e', 0), (121, 'projeto React', 0)], b, .15, .25)
    no(790, 300, 296, 'prova', 'Prova', [(100, 'Visual por visual', 0), (152, 'Parte 1', 1), (175, 'Databricks igual', 0), (197, 'ao Power BI', 0),
                                        (236, 'Parte 2', 1), (259, 'HTML igual ao', 0), (281, 'original', 0)], b, .47, .62)
    no(1040, 300, 296, 'novo', 'Relatório novo', [(100, 'Com cada número', 0), (122, 'conferido', 0), (174, 'Catálogo', 1), (197, 'Oito modelos', 0),
                                                 (219, 'modernos, com os', 0), (241, 'totais conferidos', 0)], b, .67, .93)
    o.append(f'<text class="mf-p" x="910" y="245" fill="{c["texto"]}">A consulta aprovada na prova</text><text class="mf-p" x="910" y="268" fill="{c["texto"]}">vira selo nas respostas</text>')
    o.append(f'<rect x="40" y="628" width="1200" height="72" rx="14" fill="{c["faixa"]}"/>')
    for x, t, p in ((64, 'Login da própria pessoa', 'Senhas não chegam ao navegador'), (470, 'Original intacto', 'Toda mudança é feita em cópia'), (850, 'Decisão humana', 'Sem prova, o visual não é aprovado')):
        o.append(f'<text class="mf-f" x="{x}" y="658" fill="{c["titulo"]}">{t}</text><text class="mf-p" x="{x}" y="683" fill="{c["texto"]}">{p}</text>')
    marcas = ''.join(f'<marker id="mf-{tema}-{n}" markerUnits="userSpaceOnUse" markerWidth="16" markerHeight="16" refX="9" refY="8" orient="auto"><path d="M3 2L11 8L3 14" fill="none" stroke="{cor}" '
                     f'stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></marker>' for n, cor in (('a', a), ('b', b)))
    estilo = ('.mf text{font-family:"DM Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif}.mf .mf-t{font-size:23px;font-weight:700}.mf .mf-f{font-size:19px;font-weight:700}'
              '.mf .mf-p{font-size:19px}.mf .mf-c{font-size:20px;font-weight:600}.mf-corre{stroke-dasharray:2 16;animation:mf-corre 1.2s linear infinite}'
              '@keyframes mf-corre{to{stroke-dashoffset:-18}}@media (prefers-reduced-motion:reduce){.mf-corre{animation:none}.mf-ponto,.mf-luz{display:none}}')
    fundo = '' if embutido else f'<rect x="1" y="1" width="1278" height="726" rx="20" fill="{c["fundo"]}" stroke="{c["borda"]}" stroke-width="2"/>'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" class="mf" viewBox="0 0 1280 728" fill="none" role="img" aria-label="{DESCRICAO}"><title>Macro fluxo do projeto</title>'
            f'<style>{estilo}</style><defs>{marcas}</defs>{fundo}' + '\n'.join(o) + '</svg>\n')


if __name__ == '__main__':
    destino = pathlib.Path(__file__).resolve().parents[3] / 'docs/assets'
    for tema in CORES:
        (destino / f'macro-fluxo-{tema}.svg').write_text(desenhar(tema), encoding='utf-8')
