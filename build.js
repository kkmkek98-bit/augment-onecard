// node build.js N  → augment-onecard_vN.html
const fs=require('fs');const v=process.argv[2]||'1';
const rd=f=>fs.readFileSync(f,'utf8');
let t=rd('src/template.html');
const engine=rd('src/engine.js')+'\n'+rd('src/joker.js');
const ui=rd('src/ui.js').replace('/*JUI*/',()=>rd('src/jui.js'));
t=t.replace('/*ENGINE*/',()=>engine).replace('/*UI*/',()=>ui);
fs.writeFileSync(`augment-onecard_v${v}.html`,t);console.log('built v'+v,t.length,'bytes');
