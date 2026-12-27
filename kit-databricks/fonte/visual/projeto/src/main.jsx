import { createRoot } from 'react-dom/client'
import relatorio from '../dados/relatorio.json'
import { App } from './App.jsx'
import { carregar } from './dados.js'
import './estilo.css'

// O arquivo de números não vai para o Git. Sem ele, o painel abre e avisa que está sem números.
const [numeros] = Object.values(import.meta.glob('../dados/numeros.json', { eager: true, import: 'default' }))
if (numeros) carregar(numeros)
createRoot(document.getElementById('raiz')).render(<App rel={relatorio} />)
