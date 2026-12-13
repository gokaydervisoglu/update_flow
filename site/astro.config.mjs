import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://getupdateflow.vercel.app',
  output: 'static',
  integrations: [react()],
  vite: { plugins: [tailwindcss()] },
});
