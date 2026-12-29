import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import deployment from './vercel.json'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: { app: 'index.html', 'firebase-messaging-sw': 'src/firebase-messaging-sw.js' },
      output: { entryFileNames: (chunk) => chunk.name === 'firebase-messaging-sw' ? 'firebase-messaging-sw.js' : 'assets/[name]-[hash].js' },
    },
  },
  preview: {
    headers: Object.fromEntries(deployment.headers[0].headers.map(({ key, value }) => [key, value])),
  },
})
