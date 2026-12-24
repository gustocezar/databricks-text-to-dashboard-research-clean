import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { analyzePowerBIArchive, PowerBIImportError } from './powerbi'
import { sourcesFromExpression } from './powerbi-model'

const json = (value: unknown) => strToU8(JSON.stringify(value))
const utf16 = (value: string) => {
  const bytes = new Uint8Array(value.length * 2 + 2)
  bytes[0] = 0xff; bytes[1] = 0xfe
  for (let index = 0; index < value.length; index += 1) {
    bytes[index * 2 + 2] = value.charCodeAt(index) & 0xff
    bytes[index * 2 + 3] = value.charCodeAt(index) >> 8
  }
  return bytes
}

function pbitFixture() {
  return zipSync({
    'DataModelSchema': json({ model: {
      name: 'Vendas corporativas', culture: 'pt-BR',
      tables: [{ name: 'Vendas', columns: [{ name: 'Regiao', dataType: 'string', sourceColumn: 'Regiao' }], measures: [{ name: 'Receita', expression: 'SUM(Vendas[Valor])', formatString: 'R$ #,0' }], partitions: [{ name: 'Vendas', mode: 'directQuery', source: { type: 'm', expression: 'let Source = DatabricksMultiCloud.Catalogs("host.internal"), db = Source{[Name="samples",Kind="Database"]}[Data], schema = db{[Name="vendas",Kind="Schema"]}[Data], item = schema{[Name="fato",Kind="Table"]}[Data] in item' } }] }],
      relationships: [{ name: 'Vendas_Regioes', fromTable: 'Vendas', fromColumn: 'RegiaoId', toTable: 'Regioes', toColumn: 'Id', isActive: true }],
      roles: [{ name: 'Regional', tablePermissions: [{ name: 'Vendas', filterExpression: '[Regiao] = "Sul"' }], members: [{ memberName: 'pessoa@example.com' }] }],
    } }),
    'Report/definition/pages/pages.json': json({ pageOrder: ['resumo'] }),
    'Report/definition/pages/resumo/page.json': json({ name: 'resumo', displayName: 'Resumo', width: 1280, height: 720, filters: [{ expression: 'Ano = 2026' }] }),
    'Report/definition/pages/resumo/visuals/cartao/visual.json': json({ name: 'cartao', position: { x: 10, y: 20, z: 1, width: 250, height: 120 }, visual: { visualType: 'card', query: { queryState: { Values: { projections: [{ queryRef: 'Sum(Vendas.Valor)', nativeQueryRef: 'Receita', displayName: 'Receita' }] } } }, visualContainerObjects: { title: [{ properties: { text: { expr: { Literal: { Value: "'Receita total'" } } } } }] } } }),
    'Report/definition/report.json': json({ filters: [] }),
    'Report/StaticResources/RegisteredResources/theme.json': json({ name: 'Marca', dataColors: ['#112233', '#445566'] }),
  })
}

test('PBIT + PBIR recupera páginas, visuais, modelo, DAX, RLS e linhagem sem dados', () => {
  const spec = analyzePowerBIArchive(pbitFixture(), 'vendas.pbit')
  assert.equal(spec.kind, 'PowerBIReportSpec')
  assert.equal(spec.source.inputKind, 'pbit')
  assert.equal(spec.source.hasReadableModel, true)
  assert.equal(spec.source.hasBinaryDataModel, false)
  assert.equal(spec.title, 'Vendas corporativas')
  assert.equal(spec.summary.pages, 1)
  assert.equal(spec.summary.visuals, 1)
  assert.equal(spec.summary.measures, 1)
  assert.equal(spec.summary.relationships, 1)
  assert.equal(spec.summary.roles, 1)
  assert.deepEqual(spec.model.roles[0]?.permissions, [{ table: 'Vendas', filterExpression: '[Regiao] = "Sul"' }])
  assert.equal(spec.report.pages[0]?.visuals[0]?.title, 'Receita total')
  assert.equal(spec.report.pages[0]?.visuals[0]?.mappedKind, 'kpi')
  assert.deepEqual(spec.model.tables[0]?.sources[0], { connector: 'Databricks', catalog: 'samples', schema: 'vendas', table: 'fato' })
  assert.equal(JSON.stringify(spec.model.tables[0]?.sources).includes('host.internal'), false)
  assert.equal(spec.containsData, false)
  assert.equal(spec.targets.length, 7)
  assert.equal(spec.targets.find((target) => target.target === 'aibi')?.fit, 'recommended')
  assert.equal(spec.targets.find((target) => target.target === 'powerbi')?.fit, 'recommended')
  assert.equal(spec.targets.find((target) => target.target === 'genie')?.readiness, 'semantic-plan')
  assert.equal(spec.assessment.kind, 'PowerBIMigrationAssessment')
  assert.equal(spec.assessment.version, 2)
  assert.equal(spec.assessment.baselineId.length, 16)
  assert.ok(spec.assessment.analysisDurationMs >= 0)
  assert.equal(spec.assessment.metrics.databricksTables, 1)
  assert.equal(spec.assessment.databricksLineage[0]?.fullyQualifiedName, 'samples.vendas.fato')
  assert.equal(spec.assessment.databricksLineage[0]?.mappingStatus, 'complete')
  assert.equal(spec.assessment.databricksLineage[0]?.unityCatalogStatus, 'not-verified')
  assert.deepEqual(new Set(spec.assessment.recommendations.map((item) => item.category)), new Set(['performance', 'governance', 'ontology', 'security']))
  assert.ok(spec.assessment.recommendations.every((item) => item.action && item.rationale && item.evidence.length > 0))
  assert.equal(spec.assessment.metrics.bigNumbers, 1)
  assert.equal(spec.assessment.metrics.indicators, 1)
  assert.equal(spec.assessment.metrics.joins, 1)
  assert.equal(spec.assessment.metrics.rules, 2)
  assert.equal(spec.assessment.indicators[0]?.id, 'Vendas[Receita]')
  assert.deepEqual(spec.assessment.indicators[0]?.visuals, ['resumo/cartao'])
})

test('PBIX legado recupera relatório e explicita limite do DataModel binário', () => {
  const layout = {
    sections: [{ id: 'p1', displayName: 'Página legada', ordinal: 0, width: 1000, height: 700, filters: [], visualContainers: [{
      id: 'v1', x: 5, y: 10, z: 0, width: 400, height: 240,
      config: JSON.stringify({ name: 'v1', singleVisual: { visualType: 'clusteredColumnChart', vcObjects: { title: [{ properties: { text: 'Vendas por região' } }] } } }),
      query: JSON.stringify({ From: [{ Name: 's', Entity: { Name: 'Vendas' } }], Select: [{ Name: 'Vendas.Valor', Expression: { Column: { Expression: { SourceRef: { Source: 's' } }, Property: 'Valor' } } }] }),
      filters: [],
    }] }],
  }
  const spec = analyzePowerBIArchive(zipSync({ 'Report/Layout': utf16(JSON.stringify(layout)), 'DataModel': new Uint8Array([1, 2, 3, 4]) }), 'legado.pbix')
  assert.equal(spec.source.inputKind, 'pbix')
  assert.equal(spec.source.reportFormat, 'legacy')
  assert.equal(spec.source.hasBinaryDataModel, true)
  assert.equal(spec.source.hasReadableModel, false)
  assert.equal(spec.summary.pages, 1)
  assert.equal(spec.report.pages[0]?.visuals[0]?.mappedKind, 'bar')
  assert.deepEqual(spec.report.pages[0]?.visuals[0]?.fields[0], { name: 'Vendas.Valor', table: 'Vendas', role: undefined })
  assert.equal(spec.coverage.find((item) => item.component === 'model')?.status, 'unavailable')
  assert.match(spec.warnings.join(' '), /DataModel binário/)
  assert.equal(spec.targets.find((target) => target.target === 'react')?.fit, 'limited')
})

test('PBIP TMDL recupera tabelas, relacionamentos e papéis', () => {
  const table = `table Vendas\n\tcolumn Regiao\n\t\tdataType: string\n\t\tsourceColumn: Regiao\n\tmeasure Receita = SUM(Vendas[Valor])\n\tpartition Vendas = m\n\t\tmode: directQuery\n\t\tsource =\n\t\t\tlet\n\t\t\t\tSource = Sql.Database("host", "catalogo"),\n\t\t\t\tTabela = Source{[Name="fato",Kind="Table"]}[Data]\n\t\t\tin Tabela`
  const relationships = `relationship 123\n\tfromColumn: Vendas.RegiaoId\n\ttoColumn: Regioes.Id\n\tcrossFilteringBehavior: oneDirection\n\tisActive: true`
  const role = `role Regional\n\tmodelPermission: read\n\ttablePermission Vendas = [Regiao] = "Sul"`
  const spec = analyzePowerBIArchive(zipSync({
    'Projeto.Report/definition/pages/p1/page.json': json({ name: 'p1', displayName: 'P1' }),
    'Projeto.SemanticModel/definition/database.tmdl': strToU8('database Vendas\n\tcompatibilityLevel: 1600'),
    'Projeto.SemanticModel/definition/model.tmdl': strToU8('model Model\n\tculture: pt-BR'),
    'Projeto.SemanticModel/definition/tables/Vendas.tmdl': strToU8(table),
    'Projeto.SemanticModel/definition/relationships.tmdl': strToU8(relationships),
    'Projeto.SemanticModel/definition/roles/Regional.tmdl': strToU8(role),
  }), 'projeto.zip')
  assert.equal(spec.source.inputKind, 'pbip')
  assert.equal(spec.summary.tables, 1)
  assert.equal(spec.summary.measures, 1)
  assert.equal(spec.summary.relationships, 1)
  assert.equal(spec.summary.roles, 1)
  assert.equal(spec.model.tables[0]?.sources[0]?.table, 'fato')
})

test('linhagem extrai SQL sem transportar endpoint', () => {
  assert.deepEqual(sourcesFromExpression('let q = Sql.Database("secret", "db"), r = Value.NativeQuery(q, "select * from catalogo.public.vendas") in r'), [
    { connector: 'SQL Server', catalog: 'catalogo', schema: 'public', table: 'vendas' },
  ])
})

test('arquivos inválidos e extensões incorretas falham com erro seguro', () => {
  assert.throws(() => analyzePowerBIArchive(strToU8('not-a-zip'), 'relatorio.pbix'), (error: unknown) => error instanceof PowerBIImportError && error.code === 'POWERBI_ARCHIVE_INVALID')
  assert.throws(() => analyzePowerBIArchive(pbitFixture(), 'relatorio.txt'), (error: unknown) => error instanceof PowerBIImportError && error.code === 'POWERBI_EXTENSION_INVALID')
  assert.throws(() => analyzePowerBIArchive(zipSync({ 'arquivo.txt': strToU8('vazio') }), 'vazio.zip'), (error: unknown) => error instanceof PowerBIImportError && error.code === 'POWERBI_DEFINITION_NOT_FOUND')
})
