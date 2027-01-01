import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Caminhos relativos: a pasta dist funciona em qualquer endereço do servidor.
export default defineConfig({ base: './', plugins: [react()], build: { chunkSizeWarningLimit: 3000 } })
