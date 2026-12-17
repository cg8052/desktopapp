# Myra Hub Desktop (combined)

The desktop app starts the webapp GUI automatically.

## One-time setup

1. Clone or copy the webapp source into this folder so you have:
   ```
   desktopapp/
     webapp/          <-- full webapp repo contents
     main.js
     package.json
     ...
   ```

2. Install webapp dependencies (once):
   ```bash
   cd webapp
   npm install
   cd ..
   ```

3. Install desktop dependencies:
   ```bash
   npm install
   ```

## Run

```bash
npm start
```

Electron will start the Vite server inside `webapp/` and open the GUI window. Tray still has Settings.

## Package

```bash
npm run dist
```

(Note: the packaged exe still needs the `webapp` folder and its `node_modules` next to it, or we can refine packaging later.)
