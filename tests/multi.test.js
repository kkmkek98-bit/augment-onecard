// 6. 멀티 테스트: 로컬 PeerServer + 방장 1 + 참가자 2 (각자 다른 브라우저 컨텍스트)
// node tests/multi.test.js augment-onecard_vN.html
const { chromium } = require('/opt/node-tools/node_modules/playwright-core');
const { ExpressPeerServer } = require('/home/claude/aoc-deps/node_modules/peer');
const express = require('/home/claude/aoc-deps/node_modules/express');
const path = require('path'), fs = require('fs');
const file = 'file://' + path.resolve(process.argv[2]);
const PEERJS = fs.readFileSync(path.join(__dirname, 'peerjs.min.js'), 'utf8');
const Q = 'peerhost=127.0.0.1&peerport=9000&fast=1&bot=1';
let fails = 0; const ok = (n, c, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + n + (extra ? ' ' + extra : '')); if (!c) fails++; };
(async () => {
  const app = express(); const server = app.listen(9000, '127.0.0.1'); app.use('/', ExpressPeerServer(server, { path: '/' }));
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errs = [];
  async function mkPage(ctx, name, cfg) {
    const p = await ctx.newPage({ viewport: { width: 1600, height: 1000 } });
    await p.route('https://unpkg.com/**', r => r.fulfill({ contentType: 'application/javascript', body: PEERJS }));
    await p.addInitScript(([name, cfg]) => { localStorage.setItem('aoc_name', JSON.stringify(name)); if (cfg) localStorage.setItem('aoc_cfg', JSON.stringify(cfg)); window.__aocRx = []; }, [name, cfg]);
    p.on('pageerror', e => errs.push(name + ': ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/WebRTC|ICE|net::|Failed to load/i.test(m.text())) errs.push(name + ': ' + m.text()); });
    return p;
  }
  const hctx = await b.newContext(), c1ctx = await b.newContext(), c2ctx = await b.newContext();
  const host = await mkPage(hctx, '방장', { timeLimit: 8, endAtRemain: 0 });
  await host.goto(file + '?' + Q.replace('&fast=1', ''));
  await host.evaluate(() => { localStorage.setItem('aoc_fast', 'false'); localStorage.setItem('aoc_roomTotal', '6'); });
  await host.goto(file + '?' + Q.replace('&fast=1', ''));
  await host.click('#btnHost');
  ok('멀티플레이 → 방 목록 화면', await host.isVisible('#rooms'));
  for (let i = 0; i < 30 && !(await host.$('[data-make="1"]')); i++) await host.waitForTimeout(300);
  ok('빈 방 확인 (1번방 만들기 버튼)', !!(await host.$('[data-make="1"]')));
  await host.click('[data-make="1"]'); await host.waitForTimeout(1500);
  const code = await host.evaluate(() => __aoc.net.code);
  ok('1번방 만들기 → 방 화면', await host.isVisible('#room') && (await host.textContent('#rCode')).includes('1번방'), code);
  const link = await host.inputValue('#rLink');
  ok('초대 링크에 방 코드', link.includes('room=' + code));
  // 목록에서 눌러서 참가
  const c1 = await mkPage(c1ctx, '손님A'); await c1.goto(file + '?' + Q);
  await c1.click('#btnHost');
  for (let i = 0; i < 30 && !(await c1.$('[data-join="1"]')); i++) await c1.waitForTimeout(300);
  ok('방 목록에 1번방 (방장 이름·인원)', !!(await c1.$('[data-join="1"]')) && (await c1.textContent('[data-join="1"]')).includes('방장'));
  const tList = Date.now(); for (let i = 0; i < 30 && (await c1.$$('[data-make]')).length < 9; i++) await c1.waitForTimeout(300);
  ok('나머지 칸은 빈 방 (3초 안팎)', (await c1.$$('[data-make]')).length === 9, `${((Date.now() - tList) / 1000).toFixed(1)}초 더`);
  await c1.screenshot({ path: 'shots/multi_list.png' });
  await c1.click('[data-join="1"]');
  for (let i = 0; i < 30 && !(await c1.isVisible('#room')); i++) await c1.waitForTimeout(300);
  ok('목록에서 눌러 바로 참가', await c1.isVisible('#room'));
  const c2 = await mkPage(c2ctx, '손님B'); await c2.goto(file + '?room=' + code + '&autojoin=1&' + Q);
  await host.waitForTimeout(3000);
  ok('방장 화면에 3명', (await host.$$('#rSeats .rs:not(.ai)')).length === 3);
  ok('참가자도 방 화면', await c1.isVisible('#room') && await c2.isVisible('#room'));
  // 채팅
  await c1.fill('#rChatIn', '안녕하세요!'); await c1.press('#rChatIn', 'Enter'); await host.waitForTimeout(800);
  ok('채팅: 방장·다른 참가자에게 전달', (await host.textContent('#rChat')).includes('안녕하세요!') && (await c2.textContent('#rChat')).includes('안녕하세요!'));
  await host.screenshot({ path: 'shots/multi_room.png' });
  // 시작 (총 6명 = 사람 3 + AI 3)
  await host.click('#rStart'); await host.waitForTimeout(6000);
  ok('모두 게임 화면', await host.isVisible('#game') && await c1.isVisible('#game') && await c2.isVisible('#game'));
  const info = await host.evaluate(() => ({ n: __aoc.st.players.length, humans: __aoc.st.players.filter(p => !p.isAI || p.name === '방장').length, pids: __aoc.net.members.map(m => m.pid) }));
  ok('사람 3 + AI 3', info.n === 6, JSON.stringify(info));
  await c1.screenshot({ path: 'shots/multi_client.png' });
  // 진행 중 손패 일치 (참가자 화면의 내 손패 = 방장 상태)
  await host.waitForTimeout(4000);
  let syncOk = false, tries = 0;
  while (!syncOk && tries++ < 6) {
    const same = await Promise.all([c1, c2].map(async c => { const me = await c.evaluate(() => __aoc.me); const mine = await c.evaluate(() => __aoc.st.players[__aoc.me].hand.slice().sort((a, b) => a - b).join()); const real = await host.evaluate(pid => __aoc.st.players[pid].hand.slice().sort((a, b) => a - b).join(), me); return mine === real; }));
    syncOk = same.every(Boolean); if (!syncOk) await host.waitForTimeout(700);
  }
  ok('참가자 손패 = 방장 상태(동기화)', syncOk, `시도 ${tries}회`);
  // 비공개 검사: 받은 메시지에 남의 손패가 있는지
  async function privacy(c) {
    return c.evaluate(() => {
      const me = __aoc.me; let bad = [];
      for (const d of window.__aocRx) {
        const views = d.view ? [d.view] : [];
        for (const v of views) { if (v.players.some(p => 'hand' in p)) bad.push('view.players.hand'); if (v.phase && v.phase.offers && Object.keys(v.phase).includes('allOffers')) bad.push('offers'); }
        for (const e of (d.evs || [])) {
          if (e.priv != null && e.priv !== me) bad.push('priv ' + e.t);
          if (e.cards && (e.t === 'draw' || e.t === 'handReset') && e.pid !== me) bad.push('cards ' + e.t + ' of ' + e.pid);
          if (e.cards && e.t === 'callout' && e.target !== me && e.from !== me) bad.push('callout cards');
          if (e.t === 'augFx' && e.hits && e.hits.some(h => h.pid !== me && h.cards)) bad.push('crown hits');
        }
      }
      return { n: window.__aocRx.length, bad: bad.slice(0, 5) };
    });
  }
  const pv1 = await privacy(c1), pv2 = await privacy(c2);
  ok('비공개: 참가자1이 남의 손패 못 받음', pv1.bad.length === 0, `메시지 ${pv1.n}개 ${pv1.bad.join(',')}`);
  ok('비공개: 참가자2가 남의 손패 못 받음', pv2.bad.length === 0, `메시지 ${pv2.n}개 ${pv2.bad.join(',')}`);
  // 잘못된 요청 거부 (차례 아닐 때 내기)
  const rej = await c1.evaluate(() => new Promise(res => { const me = __aoc.me; const s = __aoc.st; if (s.cur === me) return res('skip'); const before = window.__aocRx.length; __aoc.net.sendAct({ t: 'play', card: s.players[me].hand[0] }); setTimeout(() => res(window.__aocRx.slice(before).some(d => d.t === 'err') ? 'rejected' : 'none'), 1500); }));
  ok('방장이 규칙 위반 요청 거부', rej === 'rejected' || rej === 'skip', rej);
  // 끊김 → AI 인계
  const pid2 = await c2.evaluate(() => __aoc.me);
  await c2.close();
  await host.waitForTimeout(12000);
  const away = await host.evaluate(pid => ({ away: __aoc.st.players[pid].away, ai: __aoc.st.players[pid].isAI, over: __aoc.st.over }), pid2);
  ok('9초 무응답 → AI가 이어받음', !away.over && away.away && away.ai, JSON.stringify(away));
  // 재접속 → 돌려받음
  const c2b = await mkPage(c2ctx, '손님B'); await c2b.goto(file + '?room=' + code + '&autojoin=1&' + Q);
  await host.waitForTimeout(6000);
  const back = await host.evaluate(pid => ({ away: __aoc.st.players[pid].away, ai: __aoc.st.players[pid].isAI, over: __aoc.st.over }), pid2);
  ok('재접속 → 자리 돌려받음', !back.over && !back.away && !back.ai, JSON.stringify(back));
  ok('재접속한 사람 게임 화면', await c2b.isVisible('#game'));
  const s2 = await c2b.evaluate(() => __aoc.st.players[__aoc.me].hand.length); const r2 = await host.evaluate(pid => __aoc.st.players[pid].hand.length, pid2);
  ok('재접속 후 손패 이어받음', s2 === r2, `${s2}장`);
  // 끝까지
  const t0 = Date.now();
  while (Date.now() - t0 < 300000) { if (await host.evaluate(() => __aoc.st && __aoc.st.over)) break; await host.waitForTimeout(2000); }
  await host.waitForTimeout(3000);
  const fin = await host.evaluate(() => ({ over: __aoc.st.over, turns: __aoc.st.stats.turns, err: __aoc.table.errors }));
  ok('판 끝까지 진행 (소프트락 0)', fin.over, `${fin.turns}턴 ${((Date.now() - t0) / 1000).toFixed(0)}초`);
  ok('방장 엔진 오류·카드 보존 실패 0', fin.err.length === 0, fin.err.slice(0, 2).join('|'));
  ok('참가자 결과 화면', await c1.isVisible('#result') && await c2b.isVisible('#result'));
  await c1.screenshot({ path: 'shots/multi_result.png' });
  // 다시 하기 → 같은 멤버로 바로 시작
  await host.click('#rAgain'); await host.waitForTimeout(5000);
  ok('같은 멤버로 다시 하기', await c1.isVisible('#game') && await c2b.isVisible('#game'));
  ok('콘솔/페이지 오류 0', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); server.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
