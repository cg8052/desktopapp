const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'webapp', '.vercel', 'output', 'static');
const dest = path.join(__dirname, '..', 'webapp-dist');

if (!fs.existsSync(src)) {
  console.error('Webapp build output not found at', src);
  console.error('Make sure the webapp folder exists and the build succeeded.');
  process.exit(1);
}

fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true });
console.log('Copied webapp build to webapp-dist');
