# Myra Hub Desktop

One repo. One command.

## One-time setup

Clone this repo, then put the webapp source inside it:

```bash
git clone https://github.com/cg8052/desktopapp.git
cd desktopapp
git clone https://github.com/cg8052/webapp.git webapp
cd webapp && npm install && cd ..
npm install
```

## Run (every time after that)

```bash
npm start
```

This will:
1. Build the webapp
2. Copy the output to webapp-dist
3. Launch the desktop app with the GUI

## Package

```bash
npm run dist
```
