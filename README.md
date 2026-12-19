# Myra Hub — Nitro server mode

Electron starts the Nitro production server and loads the GUI from it.

## Build for Node server output

The webapp currently uses the Vercel Nitro preset. For a self-contained desktop server, build with a Node preset.

In `webapp/vite.config.ts`, temporarily set the Nitro preset to `node-server` (or `node`), then:

```powershell
npm run dist
```

The app looks for:
- `webapp/.output/server/index.mjs` (preferred)
- or the Vercel server function entry

## Run

```powershell
npm start
```
