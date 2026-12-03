// 브라우저 AI 대전 + 콘솔 오류 + 캡처 (node tests/browser.test.js file.html)
const { chromium } = require('/opt/node-tools/node_modules/playwright-core');
const path=require('path'); const file='file://'+path.resolve(process.argv[2]);
(async()=>{
  const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--autoplay-policy=no-user-gesture-required']});
  let fails=0;
  for (const n of (process.env.NS||'4,10').split(',').map(Number)) {
    const page=await browser.newPage({viewport:{width:1600,height:1000}}); await page.route('https://unpkg.com/**', r => r.fulfill({ contentType: 'application/javascript', body: require('fs').readFileSync(require('path').join(__dirname, 'peerjs.min.js'), 'utf8') }));
    const errs=[]; page.on('console',m=>{if(m.type()==='error')errs.push(m.text())}); page.on('pageerror',e=>errs.push(e.message));
    await page.goto(`${file}?bot=1&auto=1&fast=1&n=${n}`);
    await page.waitForTimeout(6000);
    await page.screenshot({path:`shots/play_${n}p.png`});
    const t0=Date.now(); let over=false;
    while(Date.now()-t0<240000){ over=await page.evaluate(()=>!!(window.__aoc.st&&window.__aoc.st.over)); if(over)break; await page.waitForTimeout(1000);}
    await page.waitForTimeout(2500);
    await page.screenshot({path:`shots/result_${n}p.png`});
    const info=await page.evaluate(()=>({turns:__aoc.st.stats.turns,tErr:__aoc.table.errors,wErr:__aoc.errors,stale:__aoc.st.stalemate}));
    const bad=!over||errs.length||info.tErr.length||info.wErr.length;
    if(bad)fails++;
    console.log(`  브라우저 ${n}명: ${over?'완료':'★미완료'} ${info.turns}턴, 실제 ${((Date.now()-t0)/1000).toFixed(0)}초, 콘솔 오류 ${errs.length}건, 엔진 오류 ${info.tErr.length}건 ${errs.concat(info.tErr,info.wErr).slice(0,3).join(' | ')}`);
    await page.close();
  }
  // 사람 화면 (로비, 내 차례)
  const page=await browser.newPage({viewport:{width:1600,height:1000}}); await page.route('https://unpkg.com/**', r => r.fulfill({ contentType: 'application/javascript', body: require('fs').readFileSync(require('path').join(__dirname, 'peerjs.min.js'), 'utf8') }));
  const errs=[]; page.on('pageerror',e=>errs.push(e.message));
  await page.goto(file); await page.waitForTimeout(400); await page.screenshot({path:'shots/lobby.png'});
  await page.click('#btnStart'); await page.waitForTimeout(4500);
  await page.screenshot({path:'shots/human.png'});
  // 축소 화면
  await page.setViewportSize({width:1280,height:720}); await page.waitForTimeout(300); await page.screenshot({path:'shots/small.png'});
  console.log(`  사람 화면: 페이지 오류 ${errs.length}건 ${errs.join('|')}`);
  if(errs.length)fails++;
  await browser.close(); process.exit(fails?1:0);
})();
// 손패 많이 쌓였을 때 화면 (파산 없음 확인용)
(async()=>{ if(!process.env.BIG) return;
  const { chromium } = require('/opt/node-tools/node_modules/playwright-core');
  const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'}); const p=await b.newPage({viewport:{width:1600,height:1000}}); await p.route('https://unpkg.com/**', r => r.fulfill({ contentType: 'application/javascript', body: require('fs').readFileSync(require('path').join(__dirname, 'peerjs.min.js'), 'utf8') }));
  await p.goto('file://'+require('path').resolve(process.argv[2])+'?auto=1&fast=1&n=4'); await p.waitForTimeout(5000);
  await p.evaluate(()=>{const s=__aoc.st; s.table=null; __aoc.table.paused=true; const me=s.players[0]; while(me.hand.length<32&&s.draw.length) me.hand.push(s.draw.pop()); s.cur=0; __aoc.render();});
  await p.waitForTimeout(800); await p.screenshot({path:'shots/bighand.png'}); await b.close();
})();
