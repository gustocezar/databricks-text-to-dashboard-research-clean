import { formatar, rotuloCategoria } from '../formato.js'
import { FONTE, misturar, px } from '../estilos.js'
import { ordenar } from './ordem.js'
import { SemDados } from './SemDados.jsx'

export function Funil({ v, papeis, r }) {
  if (r.estado !== 'ok') return <SemDados r={r} />
  const cat = papeis.Category[0], med = papeis.Y[0]
  const g = v.o.dataPoint?.todos?.fill
  const linhas = ordenar(v, papeis, r.linhas)
  const maior = Math.max(...linhas.map((l) => l.de(med) || 0)), primeiro = linhas[0].de(med)
  const chaves = g?.por ? linhas.map((l) => l.de(g.por) ?? 0) : []
  const [a, b] = [Math.min(...chaves), Math.max(...chaves)]
  const rot = v.o.labels?.base || {}, eixo = v.o.categoryAxis?.base || {}
  return <div className="funil" style={{ fontFamily: FONTE }}>
    {linhas.map((l, i) => {
      const parte = maior ? (l.de(med) || 0) / maior : 0
      const cor = g?.gradiente ? misturar(g.gradiente, (chaves[i] - a) / (b - a || 1)) : '#0B5CAD'
      const texto = `${formatar(med, l.de(med), { unidade: rot.labelDisplayUnits ?? 0, casas: rot.labelPrecision })} (${new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: rot.percentageLabelPrecision ?? 0, maximumFractionDigits: rot.percentageLabelPrecision ?? 0 }).format(primeiro ? (l.de(med) || 0) / primeiro : 0)})`
      return <div key={i} className="etapa">
        <span style={{ fontSize: px(eixo.fontSize ?? 10.5) }}>{rotuloCategoria(l.de(cat))}</span>
        <div><i style={{ width: `${Math.max(parte * 100, 0.5)}%`, background: cor }} /><b style={{ fontSize: px(rot.fontSize ?? 10.5), fontWeight: rot.bold ? 700 : 400 }}>{texto}</b></div>
      </div>
    })}
  </div>
}
