import { readFileSync } from 'node:fs';

const recordsUrl = new URL('../../melhoria-continua/registros.json', import.meta.url);
const records = JSON.parse(readFileSync(recordsUrl, 'utf8'));
const allowedStatuses = new Set(['open', 'investigating', 'validated-local', 'published', 'monitoring', 'resolved', 'reopened']);
const phases = ['discover', 'define', 'develop', 'deliver'];
const requiredArrays = ['areas', 'symptoms', 'prevention', 'evidence', 'regression', 'history'];

function validate() {
  const errors = [];
  if (!Array.isArray(records)) return ['A fonte do histórico deve ser um array.'];
  const ids = new Set();
  for (const [index, record] of records.entries()) {
    const label = record?.id || `registro ${index + 1}`;
    if (!/^([A-Z]+)-(\d{3})$/.test(record?.id || '')) errors.push(`${label}: ID inválido.`);
    if (ids.has(record.id)) errors.push(`${label}: ID duplicado.`);
    ids.add(record.id);
    for (const field of ['title', 'root_cause', 'solution']) {
      if (typeof record[field] !== 'string' || !record[field].trim()) errors.push(`${label}: ${field} ausente.`);
    }
    if (!allowedStatuses.has(record.status)) errors.push(`${label}: estado inválido.`);
    if (!Number.isInteger(record.occurrences) || record.occurrences < 1) errors.push(`${label}: occurrences deve ser inteiro positivo.`);
    for (const field of requiredArrays) {
      if (!Array.isArray(record[field]) || record[field].length === 0) errors.push(`${label}: ${field} deve conter ao menos um item.`);
    }
    for (const phase of phases) {
      if (typeof record.double_diamond?.[phase] !== 'string' || !record.double_diamond[phase].trim()) {
        errors.push(`${label}: fase ${phase} ausente.`);
      }
    }
    for (const event of record.history || []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(event.date || '') || typeof event.event !== 'string' || !event.event.trim()) {
        errors.push(`${label}: evento de histórico inválido.`);
      }
    }
  }
  return errors;
}

function normalize(value) {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function printRecord(record) {
  console.log(`\n${record.id} · ${record.title} [${record.status}]`);
  console.log(`Sintomas: ${record.symptoms.join(' | ')}`);
  console.log(`Causa raiz: ${record.root_cause}`);
  console.log(`Solução/atual contorno: ${record.solution}`);
  console.log(`Prevenção: ${record.prevention.join(' | ')}`);
  console.log(`Regressão/evidência: ${record.regression.join(' | ')}`);
  console.log(`Fontes: ${record.evidence.join(' | ')}`);
  console.log(`Ocorrências registradas: ${record.occurrences}`);
}

const [, , command = 'list', ...args] = process.argv;

if (command === 'validate') {
  const errors = validate();
  if (errors.length) {
    console.error(`Histórico inválido:\n- ${errors.join('\n- ')}`);
    process.exitCode = 1;
  } else {
    console.log(`Histórico validado: ${records.length} registros, IDs únicos e duplo diamante completo.`);
  }
} else if (command === 'list') {
  for (const record of records) console.log(`${record.id}\t${record.status}\t${record.title}`);
  console.log(`\n${records.length} registros. Use "npm run history -- show ID" para detalhes.`);
} else if (command === 'show') {
  const id = String(args[0] || '').toUpperCase();
  const record = records.find((item) => item.id === id);
  if (!record) {
    console.error(`Registro não encontrado: ${id || 'ID ausente'}`);
    process.exitCode = 1;
  } else {
    printRecord(record);
    console.log('\nDuplo diamante:');
    for (const phase of phases) console.log(`- ${phase}: ${record.double_diamond[phase]}`);
    console.log('\nLinha do tempo:');
    for (const event of record.history) console.log(`- ${event.date}: ${event.event}`);
  }
} else if (command === 'search') {
  const query = args.join(' ').trim();
  const tokens = normalize(query).split(/[^a-z0-9]+/).filter((token) => token.length > 1);
  if (!tokens.length) {
    console.error('Informe sintoma, erro, área ou ID. Exemplo: npm run history:search -- "nomes truncados"');
    process.exitCode = 1;
  } else {
    const ranked = records.map((record) => {
      const haystack = normalize(JSON.stringify(record));
      const score = tokens.reduce((total, token) => total + (haystack.includes(token) ? 1 : 0), 0) + (normalize(record.id) === normalize(query) ? 20 : 0);
      return { record, score };
    }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score || a.record.id.localeCompare(b.record.id));
    if (!ranked.length) {
      console.log(`Nenhum registro para "${query}". Amplie os termos antes de abrir um novo problema.`);
    } else {
      console.log(`${ranked.length} registro(s) relacionado(s); exibindo os 5 mais relevantes.`);
      for (const item of ranked.slice(0, 5)) printRecord(item.record);
      console.log('\nConfirme o contexto antes de reaplicar qualquer solução. Use "npm run history -- show ID" para o duplo diamante e a linha do tempo.');
    }
  }
} else {
  console.error(`Comando desconhecido: ${command}. Use list, show, search ou validate.`);
  process.exitCode = 1;
}

export { validate };
