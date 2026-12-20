import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative asset URLs also work when the deployment is served from a nested path.
  base: './',
  plugins: [react()],
})
