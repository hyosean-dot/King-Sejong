import fs from 'node:fs';
import path from 'node:path';

const srcDir = path.resolve('node_modules/@mediapipe/face_mesh');
const destDir = path.resolve('public/vendor/mesh');

fs.mkdirSync(destDir, { recursive: true });

if (fs.existsSync(srcDir)) {
  for (const file of fs.readdirSync(srcDir)) {
    const src = path.join(srcDir, file);
    if (fs.statSync(src).isFile()) {
      fs.copyFileSync(src, path.join(destDir, file));
    }
  }
  console.log('Copied @mediapipe/face_mesh assets to public/vendor/mesh');
} else {
  console.warn('Warning: node_modules/@mediapipe/face_mesh not found. Run npm install first.');
}
