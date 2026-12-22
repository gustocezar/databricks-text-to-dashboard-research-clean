import type { PowerBIReportSpec } from '../../shared/powerbi'
import { isHexColor } from '../../shared/branding'

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] || character))

const safeJson = (value: unknown) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (character) => ({
  '<': '\\u003c', '>': '\\u003e', '&': '\\u0026', '\u2028': '\\u2028', '\u2029': '\\u2029',
}[character] || character))

export function powerBIFileName(title: string, extension: 'html' | 'json') {
  const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80)
  return `${slug || 'power-bi-blueprint'}-${extension === 'html' ? 'blueprint' : 'spec'}.${extension}`
}

export function generatePowerBIBlueprint(spec: PowerBIReportSpec): string {
  const primary = isHexColor(spec.report.theme.colors[0]) ? spec.report.theme.colors[0] : '#2563eb'
  const offlineSpec = {
    title: spec.title,
    generatedAt: spec.generatedAt,
    summary: spec.summary,
    assessment: { metrics: spec.assessment.metrics },
    report: { pages: spec.report.pages },
    warnings: spec.warnings,
    targets: spec.targets,
  }
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>${escapeHtml(spec.title)} · Blueprint Power BI</title>
<style>
:root{--primary:${primary};--ink:#172b4d;--muted:#64748b;--line:#d9e2ec;--paper:#f5f7fb}*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.5 "Avenir Next","Segoe UI",sans-serif}button{font:inherit}button:focus-visible,summary:focus-visible{outline:3px solid #76a5f5;outline-offset:3px}.shell{width:min(100%,1400px);margin:auto;padding:30px}.overline{color:var(--primary);font-size:11px;font-weight:800;letter-spacing:.13em}h1{margin:8px 0;font-size:clamp(28px,4vw,44px);line-height:1.15}p{margin:6px 0}.notice{margin:20px 0;padding:14px 16px;border:1px solid #c9d8ee;border-radius:10px;background:#eaf1fb}.summary{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}.summary span{padding:6px 10px;border:1px solid var(--line);border-radius:20px;background:#fff;font-size:12px}.pages{display:flex;gap:8px;overflow:auto;padding:4px 0 14px}.pages button{min-height:44px;max-width:280px;padding:8px 14px;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--ink);white-space:normal;overflow-wrap:anywhere}.pages button[aria-pressed=true]{border-color:var(--primary);background:var(--primary);color:#fff}.canvas-scroll{overflow:auto;padding:14px;border:1px solid var(--line);border-radius:12px;background:#e8edf4}.canvas{position:relative;width:100%;min-width:640px;margin:auto;overflow:hidden;background:#fff;box-shadow:0 8px 28px #172b4d18}.visual{position:absolute;min-width:20px;min-height:20px;display:flex;flex-direction:column;overflow:hidden;padding:7px;border:1px solid #c9d5e5;border-radius:5px;background:#ffffffed}.visual strong,.visual span{display:block;white-space:normal;overflow-wrap:anywhere}.visual strong{flex:0 0 auto;font-size:10px;line-height:1.2}.visual span{flex:1 1 auto;margin-top:3px;color:var(--muted);font-size:8px;line-height:1.2;text-transform:uppercase}.visual.review{border-style:dashed}.visual-names{margin-top:16px;padding:18px;border:1px solid var(--line);border-radius:12px;background:#fff}.visual-names h2{margin:0 0 12px;font-size:16px}.visual-name-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.visual-name-grid article{min-width:0;padding:10px 12px;border:1px solid var(--line);border-radius:7px}.visual-name-grid strong,.visual-name-grid span{display:block;overflow-wrap:anywhere}.visual-name-grid strong{font-size:12px;line-height:1.4}.visual-name-grid span{margin-top:4px;color:var(--muted);font-size:10px}.empty{padding:60px 20px;text-align:center;color:var(--muted)}.warnings,.targets{margin-top:20px;padding:20px;border:1px solid var(--line);border-radius:12px;background:#fff}.warnings h2,.targets h2{margin:0 0 12px;font-size:18px}.warnings li{margin:7px 0;color:#475569}.target-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.target{padding:16px;border:1px solid var(--line);border-radius:9px}.target h3{margin:0 0 8px;font-size:15px}.target p{color:#475569;font-size:12px}.footer{margin-top:22px;color:var(--muted);font-size:11px}@media(max-width:900px){.visual-name-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:760px){.shell{padding:20px 14px}.target-grid,.visual-name-grid{grid-template-columns:1fr}.canvas-scroll{padding:8px}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
</style>
</head>
<body><main class="shell" id="app"><p>Carregando blueprint…</p></main>
<script id="powerbi-spec" type="application/json">${safeJson(offlineSpec)}</script>
<script>
(()=>{
try{
const spec=JSON.parse(document.getElementById('powerbi-spec').textContent);const app=document.getElementById('app');app.textContent='';
const el=(tag,className,value)=>{const node=document.createElement(tag);if(className)node.className=className;if(value!==undefined)node.textContent=value;return node};
const header=el('header');header.append(el('div','overline','POWER BI → DATABRICKS · BLUEPRINT ESTRUTURAL'));header.append(el('h1','',spec.title));header.append(el('p','','Navegação e posições recuperadas. Nenhum dado ou medida foi calculado.'));app.append(header);
const notice=el('div','notice','Este arquivo não é o relatório convertido. DAX, Power Query, dados, RLS e interações exigem implementação e reconciliação no destino.');notice.setAttribute('role','note');app.append(notice);
const summary=el('div','summary');[['Páginas',spec.summary.pages],['Visuais',spec.summary.visuals],['Tabelas',spec.summary.tables],['Indicadores',spec.assessment.metrics.indicators],['Big numbers',spec.assessment.metrics.bigNumbers],['Joins',spec.assessment.metrics.joins],['Regras',spec.assessment.metrics.rules],['Papéis RLS',spec.summary.roles]].forEach(([label,value])=>summary.append(el('span','',label+': '+value)));app.append(summary);
const nav=el('nav','pages');nav.setAttribute('aria-label','Páginas do relatório');const canvasScroll=el('div','canvas-scroll');const canvas=el('div','canvas');const visualNames=el('section','visual-names');visualNames.setAttribute('aria-live','polite');canvasScroll.append(canvas);let active=0;
const render=()=>{
canvas.textContent='';visualNames.textContent='';[...nav.children].forEach((button,index)=>button.setAttribute('aria-pressed',String(index===active)));const page=spec.report.pages[active];if(!page){canvas.append(el('p','empty','Nenhuma página legível.'));return}
canvas.style.aspectRatio=page.width+' / '+page.height;canvas.setAttribute('aria-label','Estrutura da página '+page.name);const nameGrid=el('div','visual-name-grid');
for(const visual of page.visuals){
const fullName=visual.title||visual.type;const item=el('article','visual'+(visual.mappedKind?'':' review'));item.title=fullName+' · '+visual.type+' · estrutura recuperada, sem dados';item.style.left=(visual.position.x/page.width*100)+'%';item.style.top=(visual.position.y/page.height*100)+'%';item.style.width=(visual.position.width/page.width*100)+'%';item.style.height=(visual.position.height/page.height*100)+'%';item.style.zIndex=String(Math.max(1,Math.round(visual.position.z)+1));item.append(el('strong','',fullName));item.append(el('span','',(visual.mappedKind?'Mapeado: '+visual.mappedKind:'Revisão: '+visual.type)+' · sem dados'));canvas.append(item);
const nameCard=el('article');nameCard.append(el('strong','',fullName));nameCard.append(el('span','',visual.type+' · '+(visual.mappedKind?'Mapeado: '+visual.mappedKind:'Revisão manual')+' · sem dados'));nameGrid.append(nameCard)
}
if(page.visuals.length){visualNames.append(el('h2','','Nomes completos dos visuais · '+page.name));visualNames.append(nameGrid)}else canvas.append(el('p','empty','Página recuperada sem visuais legíveis.'))
};
spec.report.pages.forEach((page,index)=>{const button=el('button','',page.name);button.type='button';button.setAttribute('aria-pressed','false');button.addEventListener('click',()=>{active=index;render()});nav.append(button)});app.append(nav,canvasScroll,visualNames);render();
if(spec.warnings.length){const section=el('section','warnings');section.append(el('h2','','Limites e revisões'));const list=el('ul');spec.warnings.forEach(warning=>list.append(el('li','',warning)));section.append(list);app.append(section)}
const targets=el('section','targets');targets.append(el('h2','','Destinos da reconstrução'));const grid=el('div','target-grid');spec.targets.forEach(target=>{const card=el('article','target');card.append(el('h3','',target.name));card.append(el('p','',target.supportedVisuals+' tipo(s) de visual com mapeamento inicial; '+target.reviewVisuals+' para revisão.'));card.append(el('p','',target.steps[0]||'Revisar a especificação.'));grid.append(card)});targets.append(grid);app.append(targets);
app.append(el('footer','footer','Gerado em '+new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(spec.generatedAt))+' · arquivo offline, sem chamadas de rede.'));
}catch{document.getElementById('app').textContent='Não foi possível renderizar o blueprint.'}
})()
</script></body></html>`
}
