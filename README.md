# Myra Hub Desktop

Electron desktop app that loads the Gacha GUI from the webapp repo and keeps settings in the system tray.

## Run

1. Start the webapp (in the webapp repo):
   ```bash
   npm install
   npm run dev
   ```
   GUI will be at http://localhost:8080

2. In this folder:
   ```bash
   npm install
   npm start
   ```

The main window loads the Gacha UI. Tray icon has Settings and Quit.

## Build installer

```bash
npm run dist
```

Outputs in `dist/`.
