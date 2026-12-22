import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative paths, so the build runs from any folder: Cloud Run, GitHub Pages, a USB stick.
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 600,
    // The numbers change with the pipeline and the libraries almost never, so each gets its own file.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'data', test: /src[\\/]data[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'] },
})
