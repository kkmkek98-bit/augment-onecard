// 밸런스: 증강 없음 / 실버만 / 전부 프리즘, 각 3판 (6명)
const vm=require('vm'),fs=require('fs'),path=require('path');
const c={console,Math,Set,Map,Object,Array,JSON};vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/engine.js'),'utf8'),c);const E=c.OneCard;
const modes=[['증강 없음',{augments:false}],['실버만',{augForce:'S'}],['기본(무작위)',{}],['전부 프리즘',{augForce:'P'}]];
const N=+(process.env.N||3), P=+(process.env.P||6);
const out=[];
for(const [name,cfg] of modes){
  let ms=0,turns=0,errs=0,reasons={},uses=0,maxAtk=0,winAugs={},topShare=0;
  for(let g=0;g<N;g++){
    const r=E.simulate({n:P,seed:100+g,cfg});
    ms+=r.ms;turns+=r.turns;errs+=r.errors.length;reasons[r.st.ranks.length&&r.st.over?(r.st.stalemate?'교착':'끝'):'미완료']=1;
    const st=r.st; uses+=Object.values(st.stats.augUses).reduce((a,b)=>a+b,0); maxAtk=Math.max(maxAtk,st.stats.maxAttack);
    const w=st.players[st.ranks[0]]; w.augs.forEach(a=>winAugs[a.id]=(winAugs[a.id]||0)+1);
    // 1등 손패 0 기준 2등과의 차이: 시간/인원 종료 판정 여부
    if(r.errors.length) console.log('  오류:',r.errors.slice(0,3));
  }
  const top=Object.entries(winAugs).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k,v])=>`${E.AUGS[k].name}×${v}`).join(', ')||'-';
  out.push({name,avgMin:(ms/N/60000).toFixed(1),avgTurns:Math.round(turns/N),uses:(uses/N).toFixed(1),maxAtk,errs,top});
}
console.log(`${P}명 × 각 ${N}판 (AI 기본 속도, 가상 시계)`);
for(const o of out) console.log(`  ${o.name.padEnd(8)} 평균 ${o.avgMin}분 / ${o.avgTurns}턴 / 증강 발동 ${o.uses}회 / 최대 공격 +${o.maxAtk} / 오류 ${o.errs} / 1등이 가진 증강: ${o.top}`);
