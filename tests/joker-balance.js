// 조커잡기 밸런스 (판 수 적게): node tests/joker-balance.js
const fs=require('fs'),vm=require('vm'),path=require('path');
const ctx={console,Math,Set,Map,Object,Array,JSON};vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/engine.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'../src/joker.js'),'utf8'),ctx);
const J=ctx.JokerGame;
const G=+(process.argv[2]||4);
for(const [lbl,cfg] of [['증강 없음',{augments:false}],['증강 무작위',{}],['전부 프리즘',{augForce:'P'}]]) for(const n of [4,8]){
  let ms=0,turns=0,moves=0,errs=0,ends={};const loserAug={S:0,G:0,P:0},firstAug={S:0,G:0,P:0};const augUse={};
  for(let s=1;s<=G;s++){const r=J.simulate({n,seed:s*13+n,cfg});ms+=r.ms;turns+=r.turns;moves+=r.st.stats.jokerMoves;errs+=r.errors.length;
    const st=r.st; const g=p=>p.augs.length?J.AUGS[p.augs[0].id].g:'-';
    if(st.loser>=0&&cfg.augments!==false) loserAug[g(st.players[st.loser])]=(loserAug[g(st.players[st.loser])]||0)+1;
    if(cfg.augments!==false) firstAug[g(st.players[st.ranks[0]])]++;
    for(const [k,v] of Object.entries(st.stats.augUses)) augUse[k]=(augUse[k]||0)+v;
    ends[st.stats.endAt>=st.cfg.timeLimit*60000?'time':'last']=(ends[st.stats.endAt>=st.cfg.timeLimit*60000?'time':'last']||0)+1;}
  console.log(`${lbl} ${n}명 ×${G}판: 평균 ${(ms/G/60000).toFixed(1)}분 · ${(turns/G).toFixed(0)}턴 · 조커 이동 ${(moves/G).toFixed(1)}번 · 오류 ${errs} · 시간 종료 ${ends.time||0}판${cfg.augments!==false?` · 꼴찌 등급 ${JSON.stringify(loserAug)} · 1등 등급 ${JSON.stringify(firstAug)}`:''}`);
  if(lbl==='증강 무작위'&&n===8) console.log('   증강 사용 횟수', JSON.stringify(augUse));
}
