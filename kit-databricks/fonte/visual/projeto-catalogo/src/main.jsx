import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist/wght.css'
import { App } from './App.jsx'
import { montarBase } from './base.js'
import './estilo.css'

// O arquivo de números não vai para o Git. Sem ele, o catálogo avisa em vez de abrir vazio.
const [dados] = Object.values(import.meta.glob('../dados/catalogo.json', { eager: true, import: 'default' }))
createRoot(document.getElementById('raiz')).render(dados ? <App base={montarBase(dados)} avisos={dados.avisos} lidoEm={dados.lidoEm} /> : <p className="aviso">Sem números. Rode o kit e coloque o arquivo catalogo.json na pasta dados.</p>)
