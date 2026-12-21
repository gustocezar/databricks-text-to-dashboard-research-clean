import path from 'node:path'
import { build } from 'vite'

await build({
  configFile: false,
  root: process.cwd(),
  logLevel: 'warn',
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'es2022',
    outDir: 'offline-runtime',
    emptyOutDir: true,
    minify: 'esbuild',
    lib: {
      entry: path.resolve('src/offline/runtime.ts'),
      name: 'OfflineDashboard',
      formats: ['iife'],
      fileName: () => 'offline-dashboard.iife.js',
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
})
