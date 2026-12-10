// The demo is a static site: `astro build`, then `cf deploy ./dist` serves dist/ as static assets, no Worker code.
import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'yoakari-demo',
    compatibilityDate: '2026-11-01',
    domains: ['yoakari-demo.konataizumi.com'],
    assets: { notFoundHandling: '404-page' },
  },
});
