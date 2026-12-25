import { createRoot } from 'react-dom/client'
import { App } from './App.jsx'
import { carregar } from './dados.js'
import './estilo.css'

// O relatório e, se houver, os números vêm dentro da própria página.
const ler = (id) => { const e = document.getElementById(id); return e && JSON.parse(e.textContent) }
const rel = ler('relatorio'), dados = ler('dados')
if (dados) carregar(dados)
createRoot(document.getElementById('raiz')).render(<App rel={rel} />)
