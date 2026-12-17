# Myra Hub Desktop

## Make it one repo (do this once)

```powershell
cd C:\Users\throd\Documents\app\desktopapp
git pull

# Vendor the webapp source
git clone https://github.com/cg8052/webapp.git webapp-temp
mkdir webapp
xcopy /E /I /Y webapp-temp\src webapp\src
xcopy /E /I /Y webapp-temp\public webapp\public
xcopy /E /I /Y webapp-temp\scripts webapp\scripts
copy /Y webapp-temp\package.json webapp\
copy /Y webapp-temp\package-lock.json webapp\
copy /Y webapp-temp\vite.config.ts webapp\
copy /Y webapp-temp\tsconfig.json webapp\
rmdir /s /q webapp-temp

git add webapp
git commit -m "Add webapp source"
git push
```

After that, this repo contains everything.

## Normal use

```powershell
npm install
npm start
```
