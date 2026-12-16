# Myra Hub Desktop

Electron app that embeds the Gacha GUI.

## One-time setup (include the GUI)

1. In the **webapp** repo, build it:
   ```bash
   npm install
   npm run build
   ```
   This creates a `dist` (or `.vercel/output` / similar) folder with static files.

2. Copy the built files into this repo:
   ```bash
   # From the desktopapp folder
   mkdir webapp-dist
   # Copy the contents of the webapp build output into webapp-dist/
   # Example (adjust path to your actual build folder):
   xcopy /E /I ..\webapp\dist webapp-dist
   ```
   The important file is `webapp-dist/index.html`.

3. Then in desktopapp:
   ```bash
   npm install
   npm start
   ```

The main window will load the local GUI. No separate webapp server needed.

## Build the installer

```bash
npm run dist
```

The `webapp-dist` folder will be included in the packaged app.

## Tray
Settings and Quit stay in the system tray.
