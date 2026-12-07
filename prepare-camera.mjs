import {mkdirSync,copyFileSync,readdirSync} from 'node:fs';
const src='node_modules/@mediapipe/face_mesh',out='public/vendor/mesh';mkdirSync(out,{recursive:true});for(const f of readdirSync(src)){if(/\.(js|wasm|data|binarypb|tflite)$/.test(f)||/^LICENSE|^NOTICE/i.test(f))copyFileSync(src+'/'+f,out+'/'+f)}
