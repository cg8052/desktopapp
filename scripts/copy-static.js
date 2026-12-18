const fs = require('fs');
const path = require('path');

const src = path.join(__dirname, '..', 'webapp', '.vercel', 'output', 'static');
const dest = path.join(__dirname, '..', 'webapp-static');

if (!fs.existsSync(src)) {
  console.error('Build output not found. Run: cd webapp && npx vite build');
  process.exit(1);
}
fs.rmSync(dest, { recursive: true, force: true });
fs.cpSync(src, dest, { recursive: true });
console.log('Copied static build to webapp-static');
