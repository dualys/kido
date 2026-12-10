import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    open: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:9987',
        changeOrigin: false,
      },
      '/ws/term': {
        target: 'ws://127.0.0.1:9987',
        ws: true,
      },
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'react-vendor',
              test: /node_modules[\\/](react|react-dom)[\\/]/,
              priority: 20,
            },
            {
              name: 'xterm-vendor',
              test: /node_modules[\\/]@xterm[\\/]/,
              priority: 15,
            },
            {
              name: 'graph-vendor',
              test: /node_modules[\\/](react-force-graph-2d|force-graph|d3-.*)[\\/]/,
              priority: 15,
            },
            {
              name: 'vendor',
              test: /node_modules[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
});
