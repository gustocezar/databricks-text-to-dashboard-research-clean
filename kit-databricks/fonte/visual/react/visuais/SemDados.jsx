import { MENSAGENS } from '../dados.js'
export const SemDados = ({ r }) => <div className={`sem-dados ${r.estado === 'erro' ? 'erro' : ''}`}>{r.estado === 'erro' ? `Falha na consulta: ${r.erro}` : MENSAGENS[r.estado] || ''}</div>
