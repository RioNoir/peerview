import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/** Build of the browser viewer page (viewer-web/ folder). */
export default defineConfig({
  root: resolve(__dirname, '../viewer-web'),
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@renderer': resolve(__dirname, 'src/renderer/src'),
      '@shared': resolve(__dirname, 'src/shared'),
      react: resolve(__dirname, 'node_modules/react'),
      'react-dom': resolve(__dirname, 'node_modules/react-dom'),
      trystero: resolve(__dirname, 'node_modules/trystero'),
      'lucide-react': resolve(__dirname, 'node_modules/lucide-react'),
      '@fontsource-variable/inter': resolve(__dirname, 'node_modules/@fontsource-variable/inter'),
      '@fontsource/space-grotesk': resolve(__dirname, 'node_modules/@fontsource/space-grotesk')
    },
    dedupe: ['react', 'react-dom']
  },
  build: { outDir: resolve(__dirname, '../viewer-web/dist'), emptyOutDir: true },
  server: { port: 5175 }
})
