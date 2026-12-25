import { chaveCampo } from '../dax.js'
import { compararCategoria, ehMesOuData, temOrdem } from '../formato.js'

export function ordenar(v, papeis, linhas) {
  const cat = papeis.Category?.[0] || papeis.Rows?.[0] || papeis.Values?.[0]
  const med = papeis.Y?.[0] || papeis.Value?.[0]
  let campo = v.ordem, direcao = v.ordem?.direcao
  if (!campo) { const porMedida = med && v.tipo !== 'areaChart' && !temOrdem(cat) && !linhas.every((l) => l.de(cat) === null || ehMesOuData(l.de(cat))); campo = porMedida ? med : cat; direcao = porMedida ? 'DESC' : 'ASC' }
  // Trocar o parâmetro de campo pode tirar da tela a coluna que ordenava o visual.
  if (campo.tipo === 'coluna' && cat && chaveCampo(campo) !== chaveCampo(cat) && !Object.values(papeis).flat().some((c) => chaveCampo(c) === chaveCampo(campo))) campo = cat
  const s = direcao === 'DESC' ? -1 : 1
  return [...linhas].sort((a, b) => {
    const [x, y] = [a.de(campo), b.de(campo)]
    return s * (campo.tipo === 'coluna' ? compararCategoria(x, y, campo) : (x ?? -Infinity) - (y ?? -Infinity) || 0)
  })
}
