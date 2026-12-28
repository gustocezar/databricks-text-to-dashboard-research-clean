// kit-databricks/fonte/visual/motor.js
var LIMITES = { imagemReplica: 1e-3, imagemHtml: 0.02, posicao: 1.5 };
var res = (estado, motivo = "", detalhes = []) => ({ estado, motivo, detalhes: detalhes.slice(0, 12) });
var CARTOES = /* @__PURE__ */ new Set(["card", "cardVisual", "multiRowCard", "kpi", "gauge"]);
var TABELAS = /* @__PURE__ */ new Set(["tableEx", "pivotTable"]);
var ehCartao = (tipo2) => CARTOES.has(tipo2);
var ehTabela = (tipo2) => TABELAS.has(tipo2);
var iguais = (a, b) => {
  if (a === null || a === void 0 || a === "") return b === null || b === void 0 || b === "";
  if (typeof a === "number" && typeof b === "number") return a === b || Math.abs(a - b) <= Math.max(1e-6, 1e-9 * Math.max(Math.abs(a), Math.abs(b)));
  return a === b;
};
var mostrar = (v) => v === null || v === void 0 ? "(vazio)" : typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 6 }) : String(v);
function lerResposta(r) {
  const tabela = r?.results?.[0]?.tables?.[0];
  const erro = r?.results?.[0]?.error || tabela?.error || r?.error;
  if (tabela && !erro) return { linhas: tabela.rows || [] };
  return { erro: erro?.message || erro?.["pbi.error"]?.details?.[0]?.detail?.value || erro?.code || "a consulta falhou" };
}
var colunaResposta = (dax) => {
  const m = dax.match(/^'((?:[^']|'')+)'\[((?:[^\]]|\]\])+)\]$/);
  return m ? `${m[1].replaceAll("''", "'")}[${m[2].replaceAll("]]", "]")}]` : dax;
};
var semParametros = (filtros, parametros) => filtros.filter((f) => !f.colunas.every((c) => parametros.includes(colunaResposta(c).replace(/\[[^[]*$/, "")))).map((f) => f.condicao).sort();
function linhasDe(consulta, resposta, chaves, medidas) {
  return resposta.linhas.map((l) => ({
    chaves: chaves.map((c) => l[colunaResposta(c)] ?? null),
    valores: medidas.map((m) => {
      const achada = consulta.medidas.find((x) => x.expr === m.expr);
      return achada ? l[`[${achada.nome}]`] ?? null : null;
    })
  }));
}
var vazia = (l) => l.valores.length > 0 && l.valores.every((v) => v === null);
var texto = (l) => l.chaves.map(mostrar).join(" / ") || "total";
function compararConsultas(c, respostas, parametros) {
  const a = c.a, ra = respostas[a.id];
  if (!ra) return res("falta", "consulta não executada");
  if (ra.erro) return res("falta", `o modelo recusou a consulta: ${ra.erro}`);
  const igual = (x, y) => JSON.stringify([...x].sort()) === JSON.stringify([...y].sort());
  const b = c.b.find((x) => igual(x.chaves, a.chavesDax));
  if (!b) return res("diverge", "os dois leitores do PBIX entenderam campos diferentes neste visual");
  if (b.avisos.length) return res("falta", `filtro especial: ${b.avisos.join(", ")}`);
  const fa = semParametros(a.filtros, parametros), fb = semParametros(b.filtros, parametros);
  if (!igual(fa, fb)) return res("diverge", "os dois leitores do PBIX entenderam filtros diferentes", [...fa.filter((f) => !fb.includes(f)).map((f) => `só no leitor 1: ${f}`), ...fb.filter((f) => !fa.includes(f)).map((f) => `só no leitor 2: ${f}`)]);
  const semPar = a.medidas.filter((m) => !b.medidas.some((x) => x.expr === m.expr));
  if (semPar.length) return res("diverge", `o segundo leitor não usa ${semPar.map((m) => m.expr).join(", ")}`);
  const rb = respostas[b.id];
  if (!rb) return res("falta", "segunda consulta não executada");
  if (rb.erro) return res("falta", `o modelo recusou a segunda consulta: ${rb.erro}`);
  const la = linhasDe(a, ra, a.chavesDax, a.medidas).filter((l) => !vazia(l)), lb = linhasDe(b, rb, a.chavesDax, a.medidas).filter((l) => !vazia(l));
  const limitado = la.length > lb.length && lb.length >= 500 && lb.length % 500 === 0;
  const mapa = new Map(la.map((l) => [JSON.stringify(l.chaves), l]));
  const dif = [];
  for (const l of lb) {
    const par = mapa.get(JSON.stringify(l.chaves));
    if (!par) {
      dif.push(`${texto(l)}: só no resultado 2`);
      continue;
    }
    mapa.delete(JSON.stringify(l.chaves));
    l.valores.forEach((v, i) => {
      if (!iguais(par.valores[i], v)) dif.push(`${texto(l)}, ${a.nomes[i]}: ${mostrar(par.valores[i])} × ${mostrar(v)}`);
    });
  }
  if (!limitado) for (const l of mapa.values()) dif.push(`${texto(l)}: só no resultado 1`);
  if (dif.length) return res("diverge", `${dif.length} diferença(s) entre os dois resultados`, dif);
  return limitado ? res("falta", `só as ${lb.length} primeiras de ${la.length} linhas foram comparadas`) : res("ok", `${la.length} linha(s) iguais`);
}
var UNIDADES = { mil: 1e3, k: 1e3, mi: 1e6, m: 1e6, bi: 1e9, bn: 1e9, b: 1e9, tri: 1e12, t: 1e12 };
var NUMERO = /(?<![\p{L}\d])(\()?\s*([-−]\s*)?(?:R\$|US\$|\$|€)?\s*([-−]\s*)?(\d{1,3}(?:[.\u00a0\u202f ]\d{3})+(?:,\d+)?|\d+(?:,\d+)?)\s*(%|mil\b|mi\b|bi\b|tri\b)?(?!\p{L})/giu;
var DATA = /\b\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?|\b\d{4}-\d{2}-\d{2}\b/g;
function numeros(t) {
  const saida = [];
  for (const m of String(t).replace(DATA, " ").matchAll(NUMERO)) {
    const cru = m[4].replace(/[.\u00a0\u202f ]/g, "");
    const casas = cru.split(",")[1]?.length || 0;
    const u = m[5] === "%" ? 0.01 : UNIDADES[m[5]?.toLowerCase()] || 1;
    const sinal = m[2] || m[3] || m[1] && /^\s*\)/.test(String(t).slice(m.index + m[0].length)) ? -1 : 1;
    saida.push({ texto: m[0].trim().replace(/[\s\u00a0\u202f]+/g, " "), valor: sinal * Number(cru.replace(",", ".")) * u, folga: 0.5 * 10 ** -casas * u * 1.0001 + 1e-9 });
  }
  return saida;
}
var casa = (n, valor) => typeof valor === "number" && Math.abs(n.valor - valor) <= n.folga + 1e-9 * Math.abs(valor);
var normal = (t) => String(t ?? "").normalize("NFC").replace(/[\s\u00a0\u202f]+/g, " ").trim().toLowerCase();
var dataTela = (v) => typeof v === "string" && /^\d{4}-\d\d-\d\d/.test(v) ? v.slice(0, 10).split("-").reverse().join("/") : v;
var rotulos = (linhas) => new Set(linhas.flatMap((l) => l.chaves).filter((x) => x !== null).map((x) => normal(dataTela(x))));
function valoresDoModelo(c, respostas) {
  const linhas = [];
  const a = respostas[c.a.id];
  if (a && !a.erro) linhas.push(...linhasDe(c.a, a, c.a.chavesDax, c.a.medidas).map((l) => ({ ...l, principal: true })));
  for (const b of c.b) {
    const r = respostas[b.id];
    if (r && !r.erro) linhas.push(...linhasDe(b, r, b.chaves, b.medidas));
  }
  return linhas;
}
function conferirTela(tipo2, textos, c, respostas) {
  if (!textos) return res("falta", "o texto da tela não pôde ser lido");
  const linhas = valoresDoModelo(c, respostas);
  if (!linhas.length) return res("falta", "sem resposta do modelo para comparar");
  const nomes = rotulos(linhas);
  const visiveis = textos.map((t) => t.t).filter((t) => !nomes.has(normal(t)));
  const todos = linhas.flatMap((l) => l.valores);
  const principais = linhas.filter((l) => l.principal).flatMap((l) => l.valores);
  const textuais = principais.filter((v) => typeof v === "string" && v);
  const daTela = visiveis.flatMap(numeros);
  const semDono = daTela.filter((n) => !todos.some((v) => casa(n, v)));
  const esperados = principais.filter((v) => typeof v === "number");
  if (ehCartao(tipo2)) {
    const tela = normal(textos.map((t) => t.t).join(" "));
    const faltam = [...esperados.filter((v) => !daTela.some((n) => casa(n, v))), ...textuais.filter((v) => !tela.includes(normal(dataTela(v)).slice(0, 40)))];
    if (!esperados.length && !textuais.length) return daTela.length && semDono.length ? res("diverge", "a tela mostra número, mas o modelo devolveu vazio", semDono.map((n) => n.texto)) : res("falta", "o modelo devolveu vazio");
    if (!faltam.length) return res("ok", `${esperados.length + textuais.length} valor(es) da tela batem com o modelo`);
    if (semDono.length && faltam.some((v) => typeof v === "number")) return res("diverge", "o número da tela não bate com o modelo", faltam.map((v) => `modelo: ${mostrar(v)}; na tela: ${semDono.map((n) => n.texto).join(", ")}`));
    return res("falta", "parte dos valores não aparece na tela", faltam.map(mostrar));
  }
  if (ehTabela(tipo2)) {
    if (!daTela.length) return linhas.some((l) => l.chaves.length) && !esperados.length && visiveis.length ? textosDaTabela(textos, nomes) : res("falta", "nenhum número visível na tela");
    if (semDono.length) return res("diverge", `${semDono.length} número(s) da tabela não existem no resultado do modelo`, semDono.map((n) => n.texto));
    return res("ok", `${daTela.length} número(s) visíveis batem com o modelo`);
  }
  if (!esperados.length) return res("falta", "visual sem números");
  const vistos = esperados.filter((v) => daTela.some((n) => casa(n, v)));
  return vistos.length === esperados.length ? res("ok", `${vistos.length} rótulo(s) batem com o modelo`) : res("falta", `${vistos.length} de ${esperados.length} valores têm rótulo visível`);
}
function textosDaTabela(textos, nomes) {
  const achados = textos.filter((t) => nomes.has(normal(t.t))).length;
  return achados ? res("ok", `${achados} texto(s) visíveis existem no modelo`) : res("falta", "nenhum texto da tabela reconhecido");
}
function lerCsv(csv) {
  const linhas = [[]];
  let campo = "", aspas = false;
  const t = csv.replace(/^\uFEFF/, "");
  const sep = (t.split("\n")[0].match(/;/g)?.length || 0) > (t.split("\n")[0].match(/,/g)?.length || 0) ? ";" : ",";
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          campo += '"';
          i++;
        } else aspas = false;
      } else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) {
      linhas.at(-1).push(campo);
      campo = "";
    } else if (c === "\n") {
      linhas.at(-1).push(campo.replace(/\r$/, ""));
      campo = "";
      linhas.push([]);
    } else campo += c;
  }
  linhas.at(-1).push(campo.replace(/\r$/, ""));
  return linhas.filter((l) => l.length > 1 || l[0] !== "");
}
function leituras(celula) {
  if (typeof celula === "number") return [{ valor: celula, folga: Math.max(1e-6, Math.abs(celula) * 1e-9) }];
  const t = String(celula ?? "").trim();
  const saida = [];
  if (/^-?\d+(\.\d+)?(E[+-]?\d+)?$/i.test(t)) {
    const v = Number(t);
    saida.push({ valor: v, folga: Math.max(1e-6, Math.abs(v) * 1e-9) });
  }
  if (/\d/.test(t)) {
    const pt = numeros(t);
    if (pt.length === 1) saida.push(pt[0]);
    const en = numeros(t.replace(/[.,]/g, (x) => x === "." ? "," : "."));
    if (en.length === 1) saida.push(en[0]);
  }
  return saida;
}
var dataCelula = (t) => {
  const m = String(t).match(/^(\d{4})-(\d\d)-(\d\d)/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(t);
};
function conferirLinhas(cabecalho, linhas, c, respostas, origem) {
  const a = c.a, ra = respostas[a.id];
  if (!ra || ra.erro) return res("falta", "sem resposta do modelo para comparar");
  if (!a.medidas.length) return res("falta", "visual sem números");
  const minhas = linhasDe(a, ra, a.chavesDax, a.medidas).filter((l) => !vazia(l));
  const nomeCurto = (n) => normal(n).replace(/^.*\[|\]$/g, "").replace(/[^\p{L}\p{N}]+/gu, "_");
  const colunas = a.medidas.map((m) => {
    const alvo = nomeCurto(m.expr);
    const i = cabecalho.map(nomeCurto).indexOf(alvo);
    return i >= 0 ? i : cabecalho.map(nomeCurto).indexOf(nomeCurto(a.nomes?.[a.medidas.indexOf(m)] ?? m.expr));
  });
  const deles = linhas.map((l) => ({ celulas: l, textos: l.map((x) => normal(dataCelula(x))) }));
  const preenchida = (x) => x !== null && x !== void 0 && String(x).trim() !== "";
  const dif = [];
  let achadas = 0, semLugar = 0;
  for (const l of minhas) {
    const chaves = l.chaves.map((x) => normal(dataCelula(dataTela(x ?? ""))));
    const pares = deles.filter((d) => chaves.every((k) => d.textos.some((t) => t === k || k === "" && t === "(em branco)")));
    if (pares.length !== 1) {
      if (pares.length > 1) return res("falta", `linhas repetidas em ${origem}`);
      continue;
    }
    achadas++;
    l.valores.forEach((v, i) => {
      if (v === null) {
        if (colunas[i] >= 0) {
          const x = pares[0].celulas[colunas[i]];
          if (preenchida(x)) dif.push(`${texto(l)}, ${a.nomes[i]}: modelo (vazio); ${origem} ${x}`);
        } else if (pares[0].celulas.filter(preenchida).length > chaves.filter(Boolean).length + l.valores.filter((x) => x !== null).length) semLugar++;
        return;
      }
      const candidatas = colunas[i] >= 0 ? [pares[0].celulas[colunas[i]]] : pares[0].celulas;
      const ok = typeof v === "number" ? candidatas.some((x) => leituras(x).some((n) => casa(n, v))) : candidatas.some((x) => normal(dataCelula(x)) === normal(dataTela(v)));
      if (!ok) dif.push(`${texto(l)}, ${a.nomes[i]}: modelo ${mostrar(v)}; ${origem} ${candidatas.map(String).join(" | ")}`);
    });
  }
  if (dif.length) return res("diverge", `${dif.length} valor(es) diferentes em ${origem}`, dif);
  if (!achadas) return minhas.length || !deles.length ? res("falta", `não reconheci as linhas de ${origem}`) : res("diverge", `${origem} traz linhas que o modelo não devolveu`);
  if (achadas < minhas.length && deles.length >= minhas.length) return res("diverge", `${minhas.length - achadas} linha(s) do modelo não estão em ${origem}`);
  if (deles.length > achadas + 1 && c.b.filter((b) => b.chaves.length).length < 2) return res("diverge", `${origem} traz ${deles.length} linha(s) e o modelo ${minhas.length}`);
  if (achadas < minhas.length) return res("falta", `só ${achadas} de ${minhas.length} linhas aparecem em ${origem}`);
  if (semLugar) return res("falta", `${semLugar} linha(s) de ${origem} têm um valor que o modelo devolveu vazio, em coluna não reconhecida`);
  return res("ok", `${achadas} linha(s) iguais em ${origem}`);
}
function lerAnalisador(json) {
  const eventos = json?.events || [], porId = new Map(eventos.map((e2) => [e2.id, e2])), saida = /* @__PURE__ */ new Map();
  for (const e2 of eventos) {
    if (e2.name !== "Execute DAX Query" || !e2.metrics?.QueryText || e2.metrics.Error || e2.metrics.Canceled) continue;
    let pai = e2;
    const vistos = /* @__PURE__ */ new Set();
    while (pai && pai.name !== "Visual Container Lifecycle" && !vistos.has(pai.id)) {
      vistos.add(pai.id);
      pai = porId.get(pai.parentId);
    }
    const visual = pai?.metrics?.visualId;
    if (visual) saida.set(visual, [...saida.get(visual)?.pai === pai.id ? saida.get(visual).consultas : [], e2.metrics.QueryText].reduce((o, q) => (o.consultas.push(q), o), { pai: pai.id, consultas: [] }));
  }
  return new Map([...saida].map(([k, v]) => [k, v.consultas]));
}
var dia = (v) => typeof v === "string" ? v.slice(0, 10) : v instanceof Date ? v.toISOString().slice(0, 10) : null;
var andar = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
var fimSoNaTela = (seg, estado) => seg.periodo && !seg.salvo?.ate ? conferirSegmentacao(seg, estado).fim : void 0;
function conferirSegmentacao(seg, estado, ultimoDia = null) {
  if (!estado) return res("falta", "a seleção não pôde ser lida");
  const filtros = estado.filters || [];
  if (seg.periodo) {
    let de = null, ate = null;
    for (const f of filtros) for (const c of f.conditions || []) {
      if (c.operator === "GreaterThanOrEqual") de = dia(c.value);
      if (c.operator === "GreaterThan") de = andar(dia(c.value), 1);
      if (c.operator === "LessThanOrEqual") ate = dia(c.value);
      if (c.operator === "LessThan") ate = andar(dia(c.value), -1);
    }
    if (filtros.length && !de && !ate) return res("falta", "período em formato não reconhecido (por exemplo, data relativa)");
    const br = (x) => x ? x.split("-").reverse().join("/") : "aberto";
    const s = seg.salvo || {};
    if ((s.de || null) === de && !s.ate && ate && ate !== ultimoDia) return { ...res("falta", `o PBIX deixa o fim aberto e o publicado para em ${br(ate)}${ultimoDia ? `; os dados vão até ${br(ultimoDia)}` : ""}`), fim: ate };
    const ok = (s.de || null) === de && ((s.ate || null) === ate || !s.ate);
    return ok ? res("ok", `${br(de)} a ${br(ate)}`) : res("diverge", `publicado com ${br(de)} a ${br(ate)}; no PBIX, ${br(s.de)} a ${br(s.ate)}`);
  }
  const deles = filtros.filter((f) => f.operator !== "All").flatMap((f) => f.values || []).map(normal).sort();
  const meus = (seg.salvo?.valores || []).map((v) => normal(v?.data || v)).sort();
  if (filtros.some((f) => !f.values && f.operator !== "All")) return res("falta", "seleção em formato não reconhecido");
  return JSON.stringify(deles) === JSON.stringify(meus) ? res("ok", meus.join(", ") || "sem seleção") : res("diverge", `publicado com ${deles.join(", ") || "nenhuma seleção"}; no PBIX, ${meus.join(", ") || "nenhuma seleção"}`);
}
function conferirPosicao(v, achado, folga, origem) {
  if (!achado) return res(v.oculto ? "na" : "diverge", v.oculto ? "oculto ao abrir" : `não existe em ${origem}`);
  const dif = [["x", "x"], ["y", "y"], ["l", "largura"], ["a", "altura"]].filter(([k]) => Math.abs(v[k] - achado[k]) > folga).map(([k, n]) => `${n} ${Math.round(v[k] * 10) / 10} no PBIX e ${Math.round(achado[k] * 10) / 10} em ${origem}`);
  return dif.length ? res("diverge", `posição ou tamanho diferente em ${origem}`, dif) : res("ok", `mesma posição e tamanho em ${origem}`);
}
var emOrdem = (textos) => [...textos].sort((p, q) => Math.abs(p.y + p.a / 2 - q.y - q.a / 2) > 4 ? p.y - q.y : p.x - q.x);
function linhaDeTotal(textos) {
  const meio = (t) => t.y + t.a / 2, rotulo = textos.filter((t) => normal(t.t) === "total").sort((a, b) => meio(b) - meio(a))[0];
  const linha = rotulo ? emOrdem(textos.filter((t) => t !== rotulo && Math.abs(meio(t) - meio(rotulo)) <= 4)).filter((t) => numeros(t.t).length) : [];
  return linha.length ? linha : null;
}
var semSinal = (t) => t.replace(/[\s\u00a0\u202f]+/g, " ").replace("−", "-").toLowerCase();
function compararTextos(tipo2, original, outra, c, respostas, nome) {
  if (!original || !outra) return res("falta", "o texto da tela não pôde ser lido nas duas versões");
  const linhas = c ? valoresDoModelo(c, respostas) : [];
  const nomes = rotulos(linhas);
  if (ehCartao(tipo2) && linhas.some((l) => l.principal && l.valores.some((v) => typeof v === "string" && v)) && !linhas.some((l) => l.principal && l.valores.some((v) => typeof v === "number"))) {
    const [x, y] = [original, outra].map((lista) => emOrdem(lista).map((t) => t.t).join(" "));
    if (!x && !y) return res("falta", "sem texto visível nas duas versões");
    return normal(x).replace(/ /g, "") === normal(y).replace(/ /g, "") ? res("ok", "mesmo texto") : res("diverge", "texto diferente", [`original: ${x.slice(0, 200) || "(nada)"}`, `${nome}: ${y.slice(0, 200) || "(nada)"}`]);
  }
  const separar = (lista) => {
    const o = emOrdem(lista);
    return { categorias: o.map((t) => normal(t.t)).filter((t) => nomes.has(t)), numeros: o.filter((t) => !nomes.has(normal(t.t))).flatMap((t) => numeros(t.t)) };
  };
  const [to, tq] = ehTabela(tipo2) && !nomes.has("total") ? [linhaDeTotal(original), linhaDeTotal(outra)] : [];
  if (to && !tq) return res("diverge", `${nome} não mostra a linha de Total`, to.map((t) => t.t));
  if (tq && !to) return { ...res("falta", `só ${nome} mostra a linha de Total`, tq.map((t) => t.t)), parcial: true };
  const doTotal = (l) => l.flatMap((t) => numeros(t.t)).map((n2) => semSinal(n2.texto));
  if (to && JSON.stringify(doTotal(to)) !== JSON.stringify(doTotal(tq))) return res("diverge", "linha de Total diferente", [`original: ${doTotal(to).join("; ")}`, `${nome}: ${doTotal(tq).join("; ")}`]);
  const p = separar(to ? original.filter((t) => !to.includes(t)) : original), q = separar(tq ? outra.filter((t) => !tq.includes(t)) : outra);
  if (!p.numeros.length && !p.categorias.length) return q.numeros.length ? res("diverge", `o original não mostra número e ${nome} mostra`, q.numeros.map((n2) => n2.texto)) : res("falta", "visual sem números nem categorias na tela");
  if (!ehTabela(tipo2) && !ehCartao(tipo2)) {
    const comuns = p.categorias.filter((x) => q.categorias.includes(x));
    if (!comuns.length) return res("falta", "as categorias não puderam ser lidas nas duas versões");
    const mesma = JSON.stringify(comuns) === JSON.stringify(q.categorias.filter((x) => p.categorias.includes(x)));
    if (mesma) return compararRotulos(p.numeros, q.numeros, linhas, `${comuns.length} categoria(s) na mesma ordem`, nome);
    return res("diverge", "as categorias estão em outra ordem", [`original: ${comuns.slice(0, 8).join(", ")}`, `${nome}: ${q.categorias.slice(0, 8).join(", ")}`]);
  }
  const n = ehTabela(tipo2) ? Math.min(p.numeros.length, q.numeros.length) : Math.max(p.numeros.length, q.numeros.length);
  if (!n) return res(p.numeros.length ? "diverge" : "falta", p.numeros.length ? `${nome} não mostra os números do original` : "sem números na tela");
  const dif = [];
  const umaLinha = c ? c.a.medidas.length : 0;
  for (let i = 0; i < n; i++) {
    const x = p.numeros[i], y = q.numeros[i];
    if (!x || !y || semSinal(x.texto) !== semSinal(y.texto)) dif.push(`original ${x?.texto ?? "(nada)"}; ${nome} ${y?.texto ?? "(nada)"}`);
  }
  if (dif.length) return res("diverge", "número, formato ou ordem diferente", dif);
  if (p.numeros.length - q.numeros.length > umaLinha) return { ...res("falta", `${nome} mostra ${q.numeros.length} de ${p.numeros.length} números do original`), parcial: true };
  return res("ok", `${n} número(s) escritos do mesmo jeito`);
}
function compararRotulos(original, outra, linhas, categorias, nome) {
  const principais = linhas.filter((l) => l.principal).flatMap((l) => l.valores).filter((v) => typeof v === "number");
  const tirar = (lista, serve) => {
    const i = lista.findIndex(serve);
    return i < 0 ? null : lista.splice(i, 1)[0];
  };
  const livres = [...original], rotulosDaTela = principais.map((v) => tirar(livres, (n) => casa(n, v))).filter(Boolean);
  if (!rotulosDaTela.length || rotulosDaTela.length * 2 < principais.length) return res("ok", `${categorias}; sem rótulo de valor para comparar`);
  const restantes = [...outra], faltam = rotulosDaTela.filter((n) => !tirar(restantes, (m) => Math.abs(m.valor - n.valor) <= Math.max(m.folga, n.folga)));
  if (!faltam.length) return res("ok", `${categorias} e ${rotulosDaTela.length} rótulo(s) iguais`);
  const estranhos = restantes.filter((m) => !principais.some((v) => casa(m, v)) && !original.some((n) => Math.abs(m.valor - n.valor) <= Math.max(m.folga, n.folga)));
  const detalhes = faltam.map((n) => `original ${n.texto}; não aparece em ${nome}`);
  if (rotulosDaTela.length === principais.length && estranhos.length) return res("diverge", "rótulo de valor diferente", [...detalhes, `só em ${nome}: ${estranhos.map((m) => m.texto).join(", ")}`]);
  return { ...res("falta", `${faltam.length} rótulo(s) do original não aparecem em ${nome}`, detalhes), parcial: true };
}
function diferencaImagem(a, b, limiar) {
  let n = 0;
  const marcas = new Uint8Array(a.length / 4);
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    if (d > limiar) {
      n++;
      marcas[i / 4] = 1;
    }
  }
  return { fracao: n / marcas.length, marcas };
}
function parecer(caminhos, comNumeros, oculto) {
  const lista = Object.entries(caminhos);
  const divergentes = lista.filter(([, r]) => r.estado === "diverge").map(([k]) => k);
  if (divergentes.length) return { estado: "diverge", por: divergentes };
  const ok = (k) => caminhos[k]?.estado === "ok";
  const faltam = [];
  if (comNumeros && oculto) faltam.push("oculto");
  else if (comNumeros) {
    if (!ok("consultas")) faltam.push("consultas");
    if (!["tela", "exportacao", "analisador"].some(ok)) faltam.push("original");
    if (caminhos.textos?.parcial || !ok("textos") && !ok("imagem")) faltam.push("textos");
    if (caminhos.textosReplica && (caminhos.textosReplica.parcial || !ok("textosReplica") && !ok("imagemReplica"))) faltam.push("textosReplica");
  }
  for (const k of ["filtro", "posicao", "posicaoHtml", "imagem", "imagemReplica"]) if (caminhos[k] && !["ok", "na"].includes(caminhos[k].estado)) faltam.push(k);
  return faltam.length ? { estado: "falta", por: faltam } : { estado: "ok", por: lista.filter(([, r]) => r.estado === "ok").map(([k]) => k) };
}

// kit-databricks/fonte/visual/pagina-html.js
function montarHtml(modelo, rel, resultados) {
  const cofre = (id, x) => `<script type="application/json" id="${id}">${JSON.stringify(x).replaceAll("<", "\\u003c")}<\/script>`;
  const dados = resultados && Object.keys(resultados).length ? cofre("dados", { atualizadoEm: (/* @__PURE__ */ new Date()).toISOString(), resultados }) : "";
  return modelo.replace("<!--relatorio-->", () => cofre("relatorio", rel) + dados);
}

// kit-databricks/fonte/visual/relatorio.js
var CAMINHOS = {
  consultas: "Duas consultas ao modelo",
  tela: "Número na tela do original",
  exportacao: "Dados exportados do original",
  analisador: "Consulta gravada no Desktop",
  textos: "Texto do HTML igual ao original",
  filtro: "Filtro salvo",
  posicao: "Posição no publicado",
  posicaoHtml: "Posição no HTML",
  imagem: "Imagem do HTML",
  textosReplica: "Texto da réplica",
  imagemReplica: "Imagem da réplica"
};
var ESTADO = { ok: "Aprovado", diverge: "Divergente", falta: "Não conferido", na: "Não se aplica" };
var TIPOS = { cardVisual: "Cartão", card: "Cartão", pivotTable: "Matriz", tableEx: "Tabela", slicer: "Filtro", advancedSlicerVisual: "Filtro em blocos", textbox: "Texto", image: "Imagem", shape: "Forma", actionButton: "Botão", pageNavigator: "Navegação", bookmarkNavigator: "Navegação" };
var tipo = (t) => TIPOS[t] || (/chart|funnel|map/i.test(t) ? "Gráfico" : t);
var e = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
var pc = (f) => f === null || f === void 0 ? "" : `${(100 * f).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% dos pontos diferentes`;
var aqui = (a) => a.split("/").pop();
var quando = (t) => t ? new Date(t).toLocaleString("pt-BR") : "";
function montarRelatorio(r) {
  const conta = (itens, s) => itens.filter((i) => i.parecer.estado === s).length;
  const d = r.replicaDefinicao;
  const definicao = !d ? "" : d.diferencas.length || d.arquivosAlterados.length ? `<p class="diverge">Réplica do Power BI: ${d.diferencas.length} diferença(s) de definição e ${d.arquivosAlterados.length} arquivo(s) alterado(s).</p>` : `<p>Réplica do Power BI: definição idêntica ao original, nos ${d.arquivosIguais} arquivos.</p>`;
  const grupos = r.paginas.map((p) => {
    const itens = r.itens.filter((i) => i.paginaId === p.id && i.cenario === p.cenario);
    const linhas = itens.map((i) => {
      const nome = i.titulo || tipo(i.tipo);
      const motivo = i.parecer.estado === "ok" ? `${i.parecer.por.length} caminhos conferem` : i.parecer.por.map((k) => k === "original" ? "Nenhum caminho leu o valor no original" : k === "oculto" ? "Está oculto e nenhum botão do relatório o mostra sozinho; confira na tela" : `${CAMINHOS[k] || k}: ${i.caminhos[k]?.motivo || ""}`).join(" · ");
      const detalhe = Object.entries(i.caminhos).map(([k, c]) => `<tr><th scope="row">${e(CAMINHOS[k] || k)}</th><td class="${c.estado}">${ESTADO[c.estado]}</td><td>${e(c.motivo)}${c.detalhes.length ? `<ul>${c.detalhes.map((x) => `<li>${e(x)}</li>`).join("")}</ul>` : ""}</td></tr>`).join("");
      return `<details class="item" data-estado="${i.parecer.estado}"><summary><b class="${i.parecer.estado}">${ESTADO[i.parecer.estado]}</b><span>${e(nome)} <small>${e(tipo(i.tipo))}${i.oculto ? ", oculto ao abrir" : ""}</small></span><span class="motivo">${e(motivo)}</span></summary><table>${detalhe}</table>${i.filtros?.length && i.cenario !== "periodo" ? `<p>Filtros no arquivo: ${e(i.filtros.join("; "))}</p>` : ""}</details>`;
    }).join("");
    const foto = (t, a, l) => a ? `<figure><a href="${e(aqui(a))}"><img loading="lazy" src="${e(aqui(a))}" alt="${e(`${t}, página ${p.nome}`)}"></a><figcaption>${e(t)}${l ? `<br>${e(l)}` : ""}</figcaption></figure>` : "";
    const s = conta(itens, "diverge"), f = conta(itens, "falta");
    return `<section class="pagina"><h3>${e(p.nome)}${p.cenario === "periodo" ? " <small>com o período de teste (primeiro mês)</small>" : p.botao ? ` <small>depois do botão "${e(p.botao)}"</small>` : ""}</h3><p>${conta(itens, "ok")} aprovados, ${s} divergentes, ${f} não conferidos.${p.erro ? ` ${e(p.erro)}` : ""}</p>
<div class="fotos">${foto("Original", p.original)}${foto("HTML", p.html)}${foto("Diferença do HTML em vermelho", p.difHtml, pc(p.fracaoHtml))}${foto("Réplica do Power BI", p.replica)}${foto("Diferença da réplica em vermelho", p.difReplica, pc(p.fracaoReplica))}</div>${linhas}</section>`;
  }).join("");
  const secoes = `<p>${r.publicado ? `Original publicado: ${e(r.publicado.nome)}. ` : ""}${quando(r.inicio)} a ${quando(r.fim)}.</p>${definicao}${r.avisos.length ? `<ul class="avisos">${r.avisos.map((a) => `<li>${e(a)}</li>`).join("")}</ul>` : ""}${grupos}`;
  const todos = r.itens, dv = conta(todos, "diverge"), ft = conta(todos, "falta");
  const titulo = !todos.length ? "A conferência não terminou" : dv ? `${dv} itens com divergência` : ft ? `Sem divergência, mas ${ft} itens ficaram sem conferir` : "Tudo conferido e igual";
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${e(r.nome)}: comparação da tela</title><style>
:root{--ok:#1a6b3c;--dv:#b42318;--ft:#7a5200;--linha:#d9dde3}body{margin:0 auto;max-width:1200px;padding:24px;font:15px/1.5 "Segoe UI",system-ui,sans-serif;color:#1b1f24;background:#fff}
h1{font-size:26px;margin:0}h2{margin:4px 0;font-size:21px}h3{margin:28px 0 0;font-size:17px}small{color:#5b6470;font-weight:400}table{border-collapse:collapse}td,th{text-align:left;padding:5px 14px 5px 0;vertical-align:top;font-weight:400}thead th{color:#5b6470}
.ok{color:var(--ok)}.diverge{color:var(--dv)}.falta{color:var(--ft)}.na{color:#5b6470}
.item{border-top:1px solid var(--linha)}.item summary{display:grid;grid-template-columns:118px minmax(160px,1fr) 2fr;gap:12px;padding:7px 0;cursor:pointer}.item summary:hover{background:#f5f7f9}.motivo{color:#4b5563;overflow-wrap:anywhere}.item table{margin:0 0 10px 118px}.item>p{margin:0 0 10px 118px}.item ul{margin:2px 0;padding-left:18px}
.fotos{display:flex;gap:14px;overflow-x:auto;padding:8px 0}.fotos figure{margin:0;flex:1 0 220px}.fotos img{width:100%;height:auto;border:1px solid var(--linha)}figcaption{font-size:13px;color:#4b5563}
.botoes{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0}.botoes button{font:inherit;padding:6px 14px;border:1px solid #9aa3ae;background:#fff;border-radius:4px;cursor:pointer}.botoes button[aria-pressed=true]{background:#1b1f24;color:#fff}
@media(max-width:700px){.item summary{grid-template-columns:1fr}.item table,.item>p{margin-left:0}}</style></head><body>
<h1>${e(r.nome)}</h1><h2>${e(titulo)}</h2><p>Um item só é aprovado quando caminhos independentes concordam, e um deles é o próprio original desenhado pelo Power BI. Se dois discordam, ele aparece como divergente. A decisão final é sua.</p>
<p><b class="ok">${conta(todos, "ok")} aprovados</b>, <b class="${dv ? "diverge" : ""}">${dv} divergentes</b> e ${ft} não conferidos.</p>
<div class="botoes" role="group" aria-label="Mostrar"><button data-ver="" aria-pressed="true">Tudo</button><button data-ver="diverge" aria-pressed="false">Divergentes</button><button data-ver="falta" aria-pressed="false">Não conferidos</button><button data-ver="ok" aria-pressed="false">Aprovados</button></div>
${secoes}
<script>for(const b of document.querySelectorAll('[data-ver]'))b.onclick=()=>{for(const x of document.querySelectorAll('[data-ver]'))x.setAttribute('aria-pressed',x===b);for(const i of document.querySelectorAll('.item'))i.hidden=!!b.dataset.ver&&i.dataset.estado!==b.dataset.ver}<\/script></body></html>`;
}

// kit-databricks/fonte/visual/textos.js
function lerTextos(raiz) {
  const saida = [];
  const ler = (doc, dx, dy) => {
    const jan = doc.defaultView;
    if (!jan || !doc.body) return;
    const andar2 = doc.createTreeWalker(doc.body, 4);
    const visivel = /* @__PURE__ */ new Map();
    const aparece = (el) => {
      if (!el || el === doc.documentElement) return true;
      if (visivel.has(el)) return visivel.get(el);
      const s = jan.getComputedStyle(el);
      const v = s.display !== "none" && s.visibility !== "hidden" && Number(s.opacity) > 0.05 && aparece(el.parentElement);
      visivel.set(el, v);
      return v;
    };
    const cortado = (el, r) => {
      for (let p = el; p && p !== doc.body; p = p.parentElement) {
        const s = jan.getComputedStyle(p);
        if (!/(auto|scroll|hidden|clip)/.test(s.overflow + s.overflowX + s.overflowY)) continue;
        const q = p.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        if (q.width && q.height && (cx < q.left || cx > q.right || cy < q.top || cy > q.bottom)) return true;
      }
      return false;
    };
    const coberto = (el, r) => {
      const total = el.closest(".rolagem table")?.querySelector("tr.total");
      return Boolean(total && !total.contains(el) && r.top + r.height / 2 > total.firstElementChild.getBoundingClientRect().top);
    };
    const intervalo = doc.createRange();
    for (let n = andar2.nextNode(); n; n = andar2.nextNode()) {
      const t = n.nodeValue.replace(/\s+/g, " ").trim(), el = n.parentElement;
      if (!t || !el || /^(SCRIPT|STYLE|TITLE|DESC|NOSCRIPT|OPTION)$/i.test(el.tagName) || !aparece(el)) continue;
      intervalo.selectNodeContents(n);
      const r = intervalo.getBoundingClientRect();
      if (r.width < 1 || r.height < 3 || cortado(el, r) || coberto(el, r)) continue;
      saida.push({ t, x: r.left + dx, y: r.top + dy, l: r.width, a: r.height });
    }
    for (const q of doc.querySelectorAll("iframe")) {
      try {
        const r = q.getBoundingClientRect();
        if (q.contentDocument) ler(q.contentDocument, dx + r.left, dy + r.top);
      } catch {
      }
    }
  };
  ler(raiz, 0, 0);
  return saida;
}

// kit-databricks/fonte/visual/comparar.js
var $ = (id) => document.getElementById(id);
var palco = $("palco");
var pausa = (ms) => new Promise((r) => setTimeout(r, ms));
var api = async (nome, corpo = {}) => {
  const r = await fetch(`../api/${nome}`, { method: "POST", body: JSON.stringify(corpo) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok && !j.error) throw new Error(j.erro || `falha ${r.status}`);
  return j;
};
var salvar = (arquivo, texto2) => fetch(`../api/salvar?arquivo=${encodeURIComponent(arquivo)}`, { method: "POST", body: texto2 });
var passo = (texto2, fracao) => {
  $("passo").textContent = texto2;
  if (fracao !== void 0) $("barra").value = fracao;
};
var avisoPendente = Promise.resolve();
var registrar = (texto2) => {
  const li = document.createElement("li");
  li.textContent = texto2;
  $("registro").prepend(li);
  avisoPendente = avisoPendente.then(() => api("passo", { texto: texto2 })).catch(() => {
  });
};
var dataCurta = (d) => new Date(Date.parse(`${d}T00:00:00Z`)).toISOString();
var diaSeguinte = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString();
setInterval(() => api("sinal", { janela: "comparar" }).catch(() => {
}), 15e3);
var vista = (pagina, c) => ({ ...pagina, visuais: pagina.visuais.map((v) => ({ ...v, oculto: c.ocultos.includes(v.id) })) });
var espera = (rel, evento, ms) => new Promise((ok, falha) => {
  const t = setTimeout(() => {
    rel.off(evento);
    falha(new Error("o Power BI demorou demais para desenhar"));
  }, ms);
  rel.off(evento);
  rel.on(evento, () => {
    clearTimeout(t);
    rel.off(evento);
    ok();
  });
});
async function abrirPowerBI(publicado, pagina) {
  const m = window["powerbi-client"].models;
  window.powerbi.reset(palco);
  palco.style.width = `${pagina.l}px`;
  palco.style.height = `${pagina.a}px`;
  const { token } = await api("acesso");
  const rel = window.powerbi.embed(palco, {
    type: "report",
    id: publicado.id,
    embedUrl: publicado.embedUrl,
    accessToken: token,
    tokenType: m.TokenType.Aad,
    permissions: m.Permissions.Read,
    pageName: pagina.id,
    settings: {
      panes: { filters: { visible: false }, pageNavigation: { visible: false } },
      layoutType: m.LayoutType.Custom,
      customLayout: { displayOption: m.DisplayOption.FitToPage },
      localeSettings: { language: "pt-BR", formatLocale: "pt-BR" },
      persistentFiltersEnabled: false,
      personalBookmarksEnabled: false
    }
  });
  let erro = null;
  rel.on("error", (e2) => {
    erro = e2.detail?.detailedMessage || e2.detail?.message || "erro do Power BI";
  });
  await espera(rel, "rendered", 12e4).catch((e2) => {
    throw new Error(erro || e2.message);
  });
  return rel;
}
async function fotografar(publicado, plano, rotulo, avisos, base) {
  const saida = {};
  if (!plano.paginas.length) return saida;
  let rel = null;
  const fila = ["salvo", "periodo", "botao"].flatMap((grupo) => plano.paginas.flatMap((p) => p.cenarios.filter((c) => c.id.startsWith(grupo)).map((c) => [vista(p, c), c])));
  for (const [pagina, c] of fila) {
    const cenario = c.id;
    passo(`${plano.nome}: lendo ${rotulo === "original" ? "o original" : "a réplica"} no Power BI, página ${pagina.nome}`, base);
    try {
      await api("tela", { l: pagina.l, a: pagina.a + 60 });
      if (!rel || c.marcador) rel = await abrirPowerBI(publicado, pagina);
      const { token } = await api("acesso");
      await rel.setAccessToken(token);
      palco.style.width = `${pagina.l}px`;
      palco.style.height = `${pagina.a}px`;
      const alvo = (await rel.getPages()).find((p) => p.name === pagina.id);
      if (!alvo) {
        saida[`${pagina.id}|${cenario}`] = { erro: "a página não existe no relatório publicado" };
        continue;
      }
      if (!alvo.isActive) {
        const pronto = espera(rel, "rendered", 12e4);
        await alvo.setActive();
        await pronto;
      }
      if (c.marcador) {
        const pronto = espera(rel, "rendered", 3e4);
        await rel.bookmarksManager.apply(c.marcador);
        await pronto.catch(() => {
        });
      }
      const visuais = await alvo.getVisuals();
      if (cenario === "periodo") for (const s of pagina.segmentacoes.filter((x) => x.teste)) {
        const v = visuais.find((x) => x.name === s.id);
        if (!v) throw new Error("a segmentação de período não foi encontrada");
        const pronto = espera(rel, "rendered", 12e4);
        await v.setSlicerState({ filters: [{ $schema: "http://powerbi.com/product/schema#advanced", target: { table: s.tabela, column: s.campo }, filterType: 0, logicalOperator: "And", conditions: [{ operator: "GreaterThanOrEqual", value: dataCurta(s.teste.de) }, { operator: "LessThan", value: diaSeguinte(s.teste.ate) }] }] });
        await Promise.race([pronto.catch(() => {
        }), pausa(2e4)]);
      }
      await pausa(1500);
      const estado = { visuais: {}, segmentacoes: {}, exportacoes: {} };
      for (const v of visuais) estado.visuais[v.name] = { x: v.layout.x, y: v.layout.y, l: v.layout.width, a: v.layout.height, tipo: v.type, titulo: v.title, oculto: v.layout.displayState?.mode === 1 };
      for (const s of pagina.segmentacoes) estado.segmentacoes[s.id] = await visuais.find((x) => x.name === s.id)?.getSlicerState().catch(() => null);
      const arquivo = `${plano.id}/foto-${plano.paginas.findIndex((p) => p.id === pagina.id) + 1}-${cenario}-${rotulo}.png`;
      const foto = await api("foto", { x: 0, y: 0, l: pagina.l, a: pagina.a, arquivo });
      if (foto.ok) estado.foto = arquivo;
      const lido = await api("textos", { origem: new URL(publicado.embedUrl).origin });
      if (lido.textos) estado.textos = lido.textos;
      else estado.semTexto = lido.erro;
      if (rotulo === "original") for (const p of pagina.visuais.filter((x) => x.conferencias?.[c.dados]?.a.medidas.length && !x.oculto && (!c.novos || c.novos.includes(x.id)))) {
        const v = visuais.find((x) => x.name === p.id);
        if (!v) continue;
        estado.exportacoes[p.id] = await v.exportData(window["powerbi-client"].models.ExportDataType.Summarized).then((r) => ({ csv: r.data }), (e2) => ({ erro: e2?.detailedMessage || e2?.message || "o Power BI não exporta este visual" }));
      }
      saida[`${pagina.id}|${cenario}`] = estado;
    } catch (e2) {
      saida[`${pagina.id}|${cenario}`] = { erro: e2.message };
      avisos.push(`${pagina.nome}: ${e2.message}`);
      if (!rel) break;
    }
  }
  window.powerbi.reset(palco);
  return saida;
}
async function fotografarHtml(plano, respostas, avisos, base) {
  const saida = {};
  const [modelo, original] = await Promise.all([fetch("relatorio-modelo.html").then((r) => r.text()), fetch(`../resultados/${plano.id}/relatorio.json`).then((r) => r.text())]);
  const extras = Object.fromEntries(Object.entries(respostas.brutas).filter(([k]) => /^(modelo|ordem):/.test(k) && lerResposta(respostas.brutas[k]).linhas));
  for (const pagina of plano.paginas) for (const c of pagina.cenarios) {
    const cenario = c.id;
    passo(`${plano.nome}: lendo a versão HTML, página ${pagina.nome}`, base);
    let url = null;
    try {
      const rel = JSON.parse(original);
      rel.paginaInicial = pagina.id;
      if (c.selecoes) rel.selecoes = c.selecoes;
      if (c.marcador) {
        for (const v of rel.paginas.find((p) => p.id === pagina.id).visuais) if (v.id in c.visivel) v.oculto = !c.visivel[v.id];
      }
      const html = montarHtml(modelo, rel, { ...Object.fromEntries(pagina.html[c.dados].map((id) => [id, respostas.brutas[id]])), ...extras });
      url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      await api("tela", { l: pagina.l, a: pagina.a + 200 });
      palco.style.width = `${pagina.l}px`;
      palco.style.height = `${pagina.a + 120}px`;
      const quadro = document.createElement("iframe");
      quadro.width = pagina.l;
      quadro.height = pagina.a + 120;
      const pronto = new Promise((ok) => {
        quadro.onload = ok;
      });
      quadro.src = url;
      palco.replaceChildren(quadro);
      await pronto;
      const doc = quadro.contentDocument;
      for (let i = 0; i < 40 && !doc.querySelector(".pagina"); i++) await pausa(150);
      const area = doc.querySelector(".pagina");
      if (!area) throw new Error("a versão HTML não abriu");
      await doc.fonts.ready;
      await pausa(1800);
      const o = area.getBoundingClientRect(), escala = o.width / pagina.l;
      const estado = { visuais: {}, estados: {}, escala };
      for (const el of doc.querySelectorAll("[data-visual]")) {
        const r = el.getBoundingClientRect();
        estado.visuais[el.dataset.visual] = { x: (r.left - o.left) / escala, y: (r.top - o.top) / escala, l: r.width / escala, a: r.height / escala };
        if (el.dataset.estado) estado.estados[el.dataset.visual] = el.dataset.estado;
      }
      estado.textos = lerTextos(doc).map((t) => ({ ...t, x: (t.x - o.left) / escala, y: (t.y - o.top) / escala, l: t.l / escala, a: t.a / escala }));
      const arquivo = `${plano.id}/foto-${plano.paginas.findIndex((p) => p.id === pagina.id) + 1}-${cenario}-html.png`;
      const foto = await api("foto", { x: o.left, y: o.top, l: o.width, a: o.height, arquivo });
      if (foto.ok) estado.foto = arquivo;
      saida[`${pagina.id}|${cenario}`] = estado;
    } catch (e2) {
      saida[`${pagina.id}|${cenario}`] = { erro: e2.message };
      avisos.push(`${pagina.nome} (HTML): ${e2.message}`);
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
  palco.replaceChildren();
  palco.style.height = "0";
  return saida;
}
function repartir(pagina, textos) {
  if (!textos) return null;
  const por = Object.fromEntries(pagina.visuais.map((v) => [v.id, []]));
  const camadas = pagina.visuais.filter((v) => !v.oculto && !["shape", "image"].includes(v.tipo)).toReversed();
  for (const t of textos) {
    const x = t.x + t.l / 2, y = t.y + t.a / 2;
    const dono = camadas.find((v) => x >= v.x && x <= v.x + v.l && y >= v.y && y <= v.y + v.a);
    if (dono) por[dono.id].push(t);
  }
  return por;
}
async function pontos(arquivo, l, a, fator) {
  const img = new Image();
  img.src = `../resultados/${arquivo}`;
  await img.decode();
  const tela = new OffscreenCanvas(Math.round(l / fator), Math.round(a / fator)), c = tela.getContext("2d", { willReadFrequently: true });
  c.imageSmoothingQuality = "high";
  c.drawImage(img, 0, 0, tela.width, tela.height);
  return c.getImageData(0, 0, tela.width, tela.height);
}
async function compararFotos(pagina, foto1, foto2, { fator, limiar, limite }, arquivoDif, nome) {
  const p = await pontos(foto1, pagina.l, pagina.a, fator), q = await pontos(foto2, pagina.l, pagina.a, fator);
  const { marcas } = diferencaImagem(p.data, q.data, limiar);
  const dono = new Int32Array(p.width * p.height).fill(-1);
  pagina.visuais.forEach((v, i) => {
    if (v.oculto) return;
    const x0 = Math.max(0, Math.round(v.x / fator)), x1 = Math.min(p.width, Math.round((v.x + v.l) / fator)), y1 = Math.min(p.height, Math.round((v.y + v.a) / fator));
    for (let y = Math.max(0, Math.round(v.y / fator)); y < y1; y++) if (x1 > x0) dono.fill(i, y * p.width + x0, y * p.width + x1);
  });
  const total = /* @__PURE__ */ new Map(), dif = /* @__PURE__ */ new Map();
  let fora = 0;
  dono.forEach((i, k) => {
    total.set(i, (total.get(i) || 0) + 1);
    if (marcas[k]) {
      dif.set(i, (dif.get(i) || 0) + 1);
      fora++;
    }
  });
  const tela = new OffscreenCanvas(p.width, p.height), c = tela.getContext("2d");
  for (let k = 0; k < marcas.length; k++) for (let j = 0; j < 3; j++) p.data[k * 4 + j] = marcas[k] ? [214, 40, 40][j] : 200 + p.data[k * 4 + j] * 0.21;
  c.putImageData(p, 0, 0);
  const tamanho = { l: p.width, a: p.height };
  const bitmap = document.createElement("canvas");
  bitmap.width = tamanho.l;
  bitmap.height = tamanho.a;
  bitmap.getContext("2d").drawImage(tela, 0, 0);
  await api("tela", { l: Math.max(tamanho.l, 800), a: tamanho.a + 60 });
  palco.style.width = `${tamanho.l}px`;
  palco.style.height = `${tamanho.a}px`;
  bitmap.style.display = "block";
  palco.replaceChildren(bitmap);
  await pausa(150);
  await api("foto", { x: 0, y: 0, ...tamanho, arquivo: arquivoDif }).catch(() => {
  });
  palco.replaceChildren();
  palco.style.height = "0";
  return {
    fracao: fora / marcas.length,
    visuais: Object.fromEntries(pagina.visuais.map((v, i) => {
      if (v.oculto) return [v.id, res("na", "oculto ao abrir")];
      if (!total.get(i)) return [v.id, res("na", "coberto por outro visual")];
      const f = (dif.get(i) || 0) / total.get(i), pc2 = `${(100 * f).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% dos pontos diferentes de ${nome}`;
      return [v.id, res(f <= limite ? "ok" : "diverge", pc2)];
    }))
  };
}
async function maiorData(plano, s) {
  const campo = `'${s.tabela.replaceAll("'", "''")}'[${s.campo.replaceAll("]", "]]")}]`;
  const r = lerResposta(await api("consulta", { area: plano.area, modelo: plano.modelo, dax: `EVALUATE ROW("v", MAX(${campo}))` }).catch((e2) => ({ error: { message: e2.message } })));
  const v = r.linhas?.[0]?.["[v]"];
  return typeof v === "string" ? v.slice(0, 10) : null;
}
async function comparar(plano, respostas, original, replica, html, analisador, avisos) {
  const itens = [], paginas = [];
  const comBotao = new Set(plano.paginas.flatMap((p) => p.cenarios.flatMap((c) => (c.novos || []).map((id) => `${p.id}/${id}`))));
  for (const inteira of plano.paginas) for (const c of inteira.cenarios) {
    const pagina = vista(inteira, c), cenario = c.id;
    passo(`${plano.nome}: comparando a página ${pagina.nome}`);
    const chave = `${pagina.id}|${cenario}`, o = original?.[chave], r = replica?.[chave], h = html[chave];
    const textos = { o: repartir(pagina, o?.textos), r: repartir(pagina, r?.textos), h: repartir(pagina, h?.textos) };
    const dif = (n) => `${plano.id}/foto-${plano.paginas.findIndex((p) => p.id === pagina.id) + 1}-${cenario}-diferenca-${n}.png`;
    const semFoto = (motivo) => ({ fracao: null, visuais: Object.fromEntries(pagina.visuais.map((v) => [v.id, v.oculto ? res("na", "oculto ao abrir") : res("falta", motivo)])) });
    const porque = o?.erro || "sem a foto do original";
    const imgHtml = o?.foto && h?.foto ? await compararFotos(pagina, o.foto, h.foto, { fator: 2, limiar: 48, limite: LIMITES.imagemHtml }, dif("html"), "HTML") : semFoto(porque);
    const imgReplica = o?.foto && r?.foto ? await compararFotos(pagina, o.foto, r.foto, { fator: 1, limiar: 24, limite: LIMITES.imagemReplica }, dif("replica"), "réplica") : replica ? semFoto(r?.erro || (o?.foto ? "sem a foto da réplica" : porque)) : null;
    paginas.push({ id: pagina.id, nome: pagina.nome, cenario, botao: c.nome, original: o?.foto, replica: r?.foto, html: h?.foto, difHtml: imgHtml.fracao === null ? null : dif("html"), difReplica: imgReplica && imgReplica.fracao !== null ? dif("replica") : null, fracaoHtml: imgHtml.fracao, fracaoReplica: imgReplica?.fracao, erro: o?.erro || h?.erro });
    const extras = o?.visuais ? Object.entries(o.visuais).filter(([id, v]) => v.tipo !== "group" && !pagina.visuais.some((x) => x.id === id)).map(([, v]) => v.titulo || v.tipo) : [];
    if (extras.length) avisos.push(`${pagina.nome}: o original publicado tem visual que não está no PBIX enviado (${extras.join("; ")}). O arquivo pode ser de outra versão.`);
    const entram = pagina.visuais.filter((v) => c.novos ? c.novos.includes(v.id) : !v.oculto || cenario === "salvo" && !comBotao.has(`${pagina.id}/${v.id}`));
    const ultimoDia = {};
    for (const s of pagina.segmentacoes) if (fimSoNaTela(s, o?.segmentacoes?.[s.id])) ultimoDia[s.id] = await maiorData(plano, s);
    for (const v of entram) {
      const c2 = v.conferencias?.[inteira.cenarios.find((x) => x.id === cenario).dados], caminhos = {}, seg = pagina.segmentacoes.find((s) => s.id === v.id);
      if (c2) {
        caminhos.consultas = v.impedido ? res("falta", `o segundo leitor não montou a consulta: ${v.impedido}`) : compararConsultas(c2, respostas.lidas, plano.parametros);
        if (!v.oculto) {
          caminhos.tela = o?.erro ? res("falta", o.erro) : conferirTela(v.tipo, textos.o?.[v.id], c2, respostas.lidas);
          const x = o?.exportacoes?.[v.id];
          caminhos.exportacao = x?.csv ? ((l) => conferirLinhas(l[0] || [], l.slice(1), c2, respostas.lidas, "dados exportados"))(lerCsv(x.csv)) : res("falta", x?.erro || o?.erro || "sem exportação");
        }
        if (cenario !== "periodo" && analisador) caminhos.analisador = analisador[v.id] || res("falta", "visual sem consulta gravada");
        if (!v.oculto) {
          const semDados = h?.estados?.[v.id] && !["ok", "vazio", "nenhuma"].includes(h.estados[v.id]);
          caminhos.textos = semDados ? res("falta", `HTML: ${h.estados[v.id]}`) : compararTextos(v.tipo, textos.o?.[v.id], textos.h?.[v.id], c2, respostas.lidas, "HTML");
          if (r) caminhos.textosReplica = compararTextos(v.tipo, textos.o?.[v.id], textos.r?.[v.id], c2, respostas.lidas, "réplica");
        }
      }
      if (!c2 && v.pendente) caminhos.consultas = res("falta", `o primeiro leitor não montou a consulta: ${v.pendente}`);
      if (seg && cenario !== "periodo") caminhos.filtro = conferirSegmentacao(seg, o?.segmentacoes?.[v.id], ultimoDia[v.id]);
      if (seg && cenario === "periodo" && seg.teste) caminhos.filtro = conferirSegmentacao({ ...seg, salvo: seg.teste }, o?.segmentacoes?.[v.id]);
      if (o && !o.erro) {
        const p = o.visuais[v.id];
        const absoluta = conferirPosicao(v, p, LIMITES.posicao, "publicado");
        caminhos.posicao = absoluta.estado === "diverge" && v.relativo && p && conferirPosicao({ ...v, ...v.relativo }, p, LIMITES.posicao, "publicado").estado === "ok" ? res("ok", "mesma posição no grupo") : absoluta;
      } else caminhos.posicao = res("falta", porque);
      caminhos.posicaoHtml = h?.erro ? res("falta", h.erro) : conferirPosicao(v, h.visuais[v.id], LIMITES.posicao, "HTML");
      const estadoHtml = h?.estados?.[v.id];
      caminhos.imagem = !v.oculto && estadoHtml && !["ok", "vazio", "nenhuma"].includes(estadoHtml) ? res("falta", "o HTML ficou sem os dados deste visual") : imgHtml.visuais[v.id];
      if (imgReplica) caminhos.imagemReplica = imgReplica.visuais[v.id];
      itens.push({
        pagina: pagina.nome,
        paginaId: pagina.id,
        cenario,
        id: v.id,
        titulo: v.titulo,
        tipo: v.tipo,
        oculto: v.oculto,
        comNumeros: Boolean(c2 || v.pendente),
        filtros: v.filtros,
        consultas: c2 && [c2.a.id, ...c2.b.map((x) => x.id)],
        // Para a prova por visual: como ler cada nível da matriz e o total da tabela, com as medidas na ordem do primeiro leitor.
        niveis: c2 && ehTabela(v.tipo) ? c2.b.map((x) => ({ id: x.id, chaves: x.chaves.map(colunaResposta), medidas: c2.a.medidas.map((m) => {
          const y = x.medidas.find((z) => z.expr === m.expr);
          return y ? `[${y.nome}]` : null;
        }) })) : void 0,
        caminhos
      });
    }
  }
  return { itens, paginas };
}
async function reconferir(plano, itens, respostas) {
  const suspeitos = itens.filter((i) => ["consultas", "tela", "exportacao", "analisador"].some((k) => i.caminhos[k]?.estado === "diverge"));
  const mudou = /* @__PURE__ */ new Map();
  for (const i of suspeitos.slice(0, 60)) for (const id of i.consultas) {
    if (mudou.has(id)) continue;
    const nova = lerResposta(await api("consulta", { area: plano.area, modelo: plano.modelo, dax: plano.consultas[id] }).catch((e2) => ({ error: { message: e2.message } })));
    const ordenar = (r) => JSON.stringify((r.linhas || []).map((l) => JSON.stringify(l)).sort());
    mudou.set(id, !nova.erro && ordenar(nova) !== ordenar(respostas.lidas[id] || {}));
  }
  let n = 0;
  for (const i of suspeitos) if (i.consultas.some((id) => mudou.get(id))) {
    n++;
    for (const k of ["consultas", "tela", "exportacao", "analisador"]) if (i.caminhos[k]?.estado === "diverge") i.caminhos[k] = res("falta", "o modelo mudou durante a conferência; rode de novo", i.caminhos[k].detalhes);
  }
  return n;
}
async function lerProvas(plano, respostas, provas) {
  const saida = {};
  const porVisual = new Map(provas.flatMap((p) => [...lerAnalisador(p)]));
  for (const pagina of plano.paginas) for (const v of pagina.visuais) {
    const consultas = porVisual.get(v.id), c = v.conferencias?.salvo;
    if (!consultas || !c) continue;
    if (consultas.length > 1 || (consultas[0].match(/^\s*EVALUATE\b/gm) || []).length !== 1) {
      saida[v.id] = res("falta", "o Power BI usou mais de um resultado neste visual");
      continue;
    }
    passo(`${plano.nome}: executando as consultas gravadas no Desktop`);
    const r = lerResposta(await api("consulta", { area: plano.area, modelo: plano.modelo, dax: consultas[0] }).catch((e2) => ({ error: { message: e2.message } })));
    if (r.erro) {
      saida[v.id] = res("falta", `o modelo recusou a consulta gravada: ${r.erro}`);
      continue;
    }
    const cab = Object.keys(r.linhas[0] || {});
    saida[v.id] = conferirLinhas(cab, r.linhas.map((l) => cab.map((k) => l[k])), c, respostas.lidas, "consulta do Desktop");
  }
  return saida;
}
async function homologar({ id, original: publicado, replica: outra, analisador: provas, periodo }, fracao) {
  const ler = async (nome) => (await fetch(`../resultados/${id}/${nome}`)).json();
  const plano = await ler("plano-visual.json"), brutas = await ler("valores-visual.json");
  if (!periodo) for (const p of plano.paginas) p.cenarios = p.cenarios.filter((c) => c.id !== "periodo");
  const inicio = /* @__PURE__ */ new Date(), avisos = [...plano.avisos], respostas = { brutas, lidas: Object.fromEntries(Object.entries(brutas).map(([k, r]) => [k, lerResposta(r)])) };
  registrar(`${plano.nome}: comparando a tela do original com ${outra ? "a réplica e " : ""}o HTML`);
  const original = await fotografar(publicado, plano, "original", avisos, fracao(0));
  const replica = outra ? await fotografar(outra, plano, "replica", avisos, fracao(0.35)) : null;
  if (!outra) avisos.push("Réplica do Power BI: nenhuma publicada foi escolhida. Ela foi conferida só pela definição do arquivo.");
  const html = await fotografarHtml(plano, respostas, avisos, fracao(0.65));
  const analisador = provas ? await lerProvas(plano, respostas, [provas]).catch((e2) => {
    avisos.push(`Analisador de Desempenho: ${e2.message}`);
    return null;
  }) : null;
  const { itens, paginas } = await comparar(plano, respostas, original, replica, html, analisador, avisos);
  const n = await reconferir(plano, itens, respostas);
  if (n) avisos.push(`${n} visual(is) mudaram de valor durante a conferência porque o modelo foi atualizado. Rode de novo.`);
  for (const i of itens) i.parecer = parecer(i.caminhos, i.comNumeros, i.oculto);
  const conta = (e2) => itens.filter((i) => i.parecer.estado === e2).length;
  registrar(`${plano.nome}: ${conta("ok")} aprovados, ${conta("diverge")} com divergência, ${conta("falta")} não conferidos`);
  const resultado = { id, nome: plano.nome, inicio: inicio.toISOString(), fim: (/* @__PURE__ */ new Date()).toISOString(), publicado: { id: publicado.id, nome: publicado.name }, impressao: plano.impressao, replicaDefinicao: plano.replica, avisos, paginas, itens };
  await salvar(`${id}/comparacao-visual.json`, `${JSON.stringify({ kind: "PowerBIVisualEvidence", version: 1, ...resultado }, null, 1)}
`);
  await salvar(`${id}/comparacao-visual.html`, montarRelatorio(resultado));
  return { id, ok: conta("ok"), diverge: conta("diverge"), falta: conta("falta") };
}
async function executar() {
  document.documentElement.classList.add("foto");
  const { trabalhos } = await api("comparar/trabalhos"), resumos = [];
  for (const [i, t] of trabalhos.entries()) {
    try {
      resumos.push(await homologar(t, (f) => (i + f) / trabalhos.length));
    } catch (e2) {
      registrar(`${t.id}: a comparação da tela parou. ${e2.message}`);
      resumos.push({ id: t.id, erro: e2.message });
    }
  }
  passo("Pronto. Esta janela vai fechar.", 1);
  await avisoPendente;
  await api("comparar/fim", { resumos });
}
executar().catch(async (e2) => {
  passo(`A comparação parou: ${e2.message}`);
  await api("comparar/fim", { resumos: [], falha: e2.message }).catch(() => {
  });
});
