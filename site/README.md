# UpdateFlow site

The promo and download page for UpdateFlow, in Turkish (`/tr/`) and English (`/en/`).

- Astro (static output), Tailwind CSS v4, one React island for the animated app window.
- Download buttons follow the visitor's system: Windows gets `setup.exe`, Linux gets `.deb` and AppImage, everyone else sees both.
- Links point to the latest GitHub release. They are read at build time and refreshed in the browser, and fall back to the releases page.
- On Vercel the project's Root Directory is `site`. `vercel.json` sends `/` to `/tr/` or `/en/` by browser language.

```sh
npm install
npm run dev     # http://localhost:4321/tr/
npm run build   # output in dist/
```

Changes under `site/` don't trigger the app's build workflow.
