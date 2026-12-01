import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: {
      input: {
        landing: 'index.html',
        app: 'app.html',
        notFound: '404.html',
      },
    },
  },
});
