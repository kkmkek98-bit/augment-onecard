// node build.js N  → augment-onecard_vN.html
const fs=require('fs');const v=process.argv[2]||'1';
let t=fs.readFileSync('src/template.html','utf8');
t=t.replace('/*ENGINE*/',()=>fs.readFileSync('src/engine.js','utf8')).replace('/*UI*/',()=>fs.readFileSync('src/ui.js','utf8'));
fs.writeFileSync(`augment-onecard_v${v}.html`,t);console.log('built v'+v,t.length,'bytes');
