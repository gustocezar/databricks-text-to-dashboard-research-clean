"""Junta as partes da apresentação em um arquivo só, com índice central.

Uso, nesta pasta:  python3 montar.py
Com a versão em PDF:  python3 montar.py --pdf   (pede o Chrome ou o Chromium; CHROME_BIN aponta o executável)
Só usa a biblioteca padrão do Python.
"""
import base64, html, os, pathlib, re, shutil, subprocess, sys
import fluxo

AQUI = pathlib.Path(__file__).resolve().parent
SAIDA = AQUI.parent
ler = lambda nome: (AQUI / nome).read_text(encoding='utf-8')
secoes = lambda texto: re.findall(r'<section\b.*?</section>', texto, re.S)

# A parte de conceitos vem do próprio arquivo dela: mudar lá e montar de novo atualiza as duas.
conceitos = (SAIDA.parent / 'conceitos-executivo/conceitos-executivo.html').read_text(encoding='utf-8')
css_conceitos = conceitos[conceitos.index(':root {'):conceitos.index('/* Moldura')]
css_conceitos = re.sub(r'^section(\.\w+)?::after.*\n', '', css_conceitos, flags=re.M)

PARTES = [
    dict(id='framework', nome='Entregas e agentes', para='Para os times técnicos', texto='O que o framework entrega, os módulos, o fluxo agêntico e os gates.',
         estilo='conceitos', laminas=secoes(ler('framework.html').replace('{{AGENTES}}', fluxo.desenhar_agentes('escuro', True))), cor='var(--larc)'),
    dict(id='conceitos', nome='Conceitos', para='Para quem decide', texto='O que o projeto resolve, sem termos técnicos, com fluxos animados.',
         estilo='conceitos', laminas=secoes(conceitos[conceitos.index('<main'):]), cor='var(--tealc)'),
    dict(id='modulos', nome='Módulos e comandos', para='Para quem usa ou mantém', texto='O que cada parte faz, como rodar e o que esperar de cada comando.',
         estilo='modulos', laminas=secoes(ler('modulos.html')), cor='var(--larc)'),
    dict(id='estado', nome='Estado e provas', para='Para quem aprova', texto='O que já foi provado, com quais números, e o que ainda falta.',
         estilo='conceitos', laminas=secoes(ler('estado.html')), cor='var(--tealc)'),
    dict(id='tempo', nome='Tempo e commits', para='Para quem acompanha', texto='Horas registradas e ritmo de entregas, de 15 a 27 de dezembro.',
         estilo='conceitos', laminas=secoes(ler('tempo.html')), cor='var(--larc)'),
]


def limitar(css, classe):
    """Prende cada regra às lâminas de um estilo, para as partes não se misturarem."""
    def seletor(s):
        s = s.strip()
        if s in (':root', 'body'):
            return f'.{classe}'
        if s.startswith('section'):
            return f'section.{classe}{s[7:]}'
        if re.match(r'\.(escura|tom|cheia)\b', s):
            return f'.{classe}{s}'
        return f'.{classe} {s}'
    saida = []
    for linha in re.sub(r'/\*.*?\*/', '', css, flags=re.S).splitlines():
        if '{' in linha and not linha.startswith('@'):
            antes, depois = linha.split('{', 1)
            linha = ', '.join(seletor(s) for s in antes.split(',')) + ' {' + depois
        saida.append(linha)
    return '\n'.join(l for l in saida if l.strip())


def imagem(m):
    dados = base64.b64encode((AQUI / 'imagens' / m[1]).read_bytes()).decode()
    return f'src="data:image/webp;base64,{dados}"'


def titulo(lamina):
    t = re.search(r'<h[12][^>]*>(.*?)</h[12]>', lamina, re.S)[1]
    return html.unescape(re.sub(r'<[^>]+>', '', t.replace('<br>', ' '))).strip()


def preparar(parte):
    prontas = []
    total = len(parte['laminas'])
    for n, lamina in enumerate(parte['laminas'], 1):
        abertura, corpo = re.match(r'<section\b([^>]*)>(.*)', lamina, re.S).groups()
        classes = (re.search(r'class="([^"]*)"', abertura) or ['', ''])[1]
        barra = (f'<nav class="barra"><a href="#indice-1">Índice</a><a href="#{parte["id"]}-1">{parte["nome"]}</a><span>{n} de {total}</span></nav>')
        corpo = re.sub(r'src="imagens/([^"]+)"', imagem, corpo)
        prontas.append(f'<section id="{parte["id"]}-{n}" class="{parte["estilo"]} {classes}" lang="pt-BR">{barra}{corpo}')
    return prontas


soma = sum(len(p['laminas']) for p in PARTES)
cartoes = ''.join(
    f'<a class="porta entra" style="--i:{i}; --cor:{p["cor"]}" href="#{p["id"]}-1"><span class="para">{p["para"]}</span><strong>{p["nome"]}</strong><span>{p["texto"]}</span>'
    f'<span class="conta">{len(p["laminas"])} lâminas <kbd>{i}</kbd></span></a>' for i, p in enumerate(PARTES, 1))
lista = ''.join(
    f'<h3><a href="#{p["id"]}-1">{p["nome"]}</a></h3>' + ''.join(f'<a href="#{p["id"]}-{n}"><i>{n}</i>{html.escape(titulo(l))}</a>' for n, l in enumerate(p['laminas'], 1)) for p in PARTES)
INDICE = [
    f'''<section id="indice-1" class="conceitos escura" lang="pt-BR">
<h1 class="entra" style="font-size:112px; width:1664px">Da pergunta ao painel, do Power BI ao Databricks</h1>
<p class="lead entra" style="width:1400px">Todo o projeto em uma apresentação. Escolha por onde começar.</p>
<div class="portas">{cartoes}</div>
<p class="nota"><a href="#indice-2">Ver o macro fluxo</a><a href="#indice-3">Ver todas as lâminas</a></p>
<aside>Este é o índice central. Clique em um cartão ou use as teclas 1 a 5. Em qualquer lâmina, a tecla I ou o link Índice volta para cá.</aside>
</section>''',
    f'''<section id="indice-2" class="conceitos escura" lang="pt-BR"><nav class="barra"><a href="#indice-1">Índice</a><span>Macro fluxo</span></nav>
<h2>Dois caminhos que se encontram na prova</h2>
<div class="macro">{fluxo.desenhar('escuro', True)}</div>
<aside>Em cima, a pergunta vira painel. Embaixo, o relatório do Power BI é convertido e recriado, e cada visual passa por duas provas. A consulta aprovada vira selo nas respostas do primeiro caminho.</aside>
</section>''',
    f'''<section id="indice-3" class="conceitos" lang="pt-BR"><nav class="barra"><a href="#indice-1">Índice</a><span>Todas as lâminas</span></nav>
<div class="lista">{lista}</div>
<aside>Clique em qualquer título para ir direto à lâmina.</aside>
</section>''',
]
laminas = INDICE + [l for p in PARTES for l in preparar(p)]
pagina = (ler('moldura.html')
          .replace('{{FONTES}}', ler('fontes.css'))
          .replace('{{CONCEITOS}}', limitar(css_conceitos + ler('complementos.css'), 'conceitos'))
          .replace('{{MODULOS}}', limitar(ler('modulos.css'), 'modulos'))
          .replace('{{LAMINAS}}', '\n'.join(laminas)))
destino = SAIDA / 'apresentacao-unica.html'
destino.write_text(pagina, encoding='utf-8')
print(f'{destino.name}: {len(laminas)} lâminas ({soma} das partes e {len(INDICE)} do índice), {len(pagina) // 1024} KB')

if '--pdf' in sys.argv:
    chrome = os.environ.get('CHROME_BIN') or next(filter(None, map(shutil.which, ('google-chrome', 'chromium', 'chrome', 'msedge'))), None)
    if not chrome:
        sys.exit('Chrome não encontrado. Informe o executável em CHROME_BIN.')
    extra = ['--no-sandbox'] if hasattr(os, 'geteuid') and os.geteuid() == 0 else []
    subprocess.run([chrome, '--headless', *extra, '--no-pdf-header-footer', '--virtual-time-budget=4000', f'--print-to-pdf={destino.with_suffix(".pdf")}', destino.as_uri()], check=True, stderr=subprocess.DEVNULL)
    print(f'{destino.stem}.pdf: pronto')
