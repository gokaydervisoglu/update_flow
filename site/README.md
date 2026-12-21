# UpdateFlow site

The promo and download page for UpdateFlow, in Turkish (`/tr/`) and English (`/en/`).

- Astro (static output), Tailwind CSS v4, one React island for the animated app window.
- Download buttons follow the visitor's system: Windows gets `setup.exe`, Linux gets `.deb` and AppImage, everyone else sees both.
- `/api/latest` reads the latest published GitHub release and updates both the version label and the download links. New releases appear as the cache refreshes, without a site redeploy.
- The fallback download routes are `/download/windows`, `/download/deb` and `/download/appimage`. They redirect to the matching installer or open GitHub Releases if the file is unavailable.
- On Vercel the project's Root Directory is `site`. `vercel.json` sends `/` to `/tr/` or `/en/` by browser language.

```sh
npm install
npm run dev     # http://localhost:4321/tr/
npm run build   # output in dist/
```

Changes under `site/` don't trigger the app's build workflow.
