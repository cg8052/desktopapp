# Myra Hub Desktop

Fully bundled desktop app. The GUI is served internally from `webapp-dist`. No external URL.

## Setup (once)

1. Build the webapp:
   ```bat
   cd webapp
   node_modules\.bin\vite.cmd build
   ```

2. Copy the static output into the desktop app:
   ```bat
   cd ..\desktopapp
   rmdir /s /q webapp-dist
   mkdir webapp-dist
   xcopy /E /I ..\webapp\.vercel\output\static webapp-dist
   ```
   Confirm `webapp-dist\index.html` exists.

3. Install and run:
   ```bat
   npm install
   npm start
   ```

The window loads the GUI from an internal server. The user never deals with a URL.

## Package

```bat
npm run dist
```

Include `webapp-dist` in the build (already configured via files glob if present).
