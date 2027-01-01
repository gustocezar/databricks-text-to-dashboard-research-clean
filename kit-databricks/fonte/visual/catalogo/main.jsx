import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist/wght.css'
import { App } from './App.jsx'
import { montarBase } from './base.js'
import './estilo.css'

// Os números vêm dentro da própria página, gravados pelo kit.
const dados = JSON.parse(document.getElementById('catalogo').textContent)
createRoot(document.getElementById('raiz')).render(<App base={montarBase(dados)} avisos={dados.avisos} filtros={dados.filtros} lidoEm={dados.lidoEm} />)
