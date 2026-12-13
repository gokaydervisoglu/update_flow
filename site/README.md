# UpdateFlow site

The promo and download page for UpdateFlow, in Turkish (`/tr/`) and English (`/en/`).

- Astro (static output), Tailwind CSS v4, one React island for the animated app window.
- Download buttons follow the visitor's system: Windows gets `setup.exe`, Linux gets `.deb` and AppImage, everyone else sees both.
- Download buttons go to `/download/windows`, `/download/deb` and `/download/appimage`. A Vercel function (`api/`) looks up the newest GitHub release and redirects to the file, so the download starts at once and always matches the latest release. If GitHub cannot be reached, the link opens the releases page. `/api/latest` gives the version shown on the page.
- On Vercel the project's Root Directory is `site`. `vercel.json` sends `/` to `/tr/` or `/en/` by browser language.

```sh
npm install
npm run dev     # http://localhost:4321/tr/
npm run build   # output in dist/
```

Changes under `site/` don't trigger the app's build workflow.
