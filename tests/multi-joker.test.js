// 조커잡기 멀티 테스트: 로컬 PeerServer + 방장 1 + 참가자 2 (node tests/multi-joker.test.js augment-onecard_vN.html)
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
  async function mkPage(name, extra) {
    const ctx = await b.newContext(); const p = await ctx.newPage({ viewport: { width: 1600, height: 1000 } });
    await p.route('https://unpkg.com/**', r => r.fulfill({ contentType: 'application/javascript', body: PEERJS }));
    await p.addInitScript(([name, extra]) => { if (!sessionStorage.getItem('init')) { sessionStorage.setItem('init', '1'); localStorage.setItem('aoc_name', JSON.stringify(name)); for (const k in extra) localStorage.setItem('aoc_' + k, JSON.stringify(extra[k])); } window.__aocRx = []; }, [name, extra || {}]);
    p.on('pageerror', e => errs.push(name + ': ' + e.message));
    p.on('console', m => { if (m.type() === 'error' && !/WebRTC|ICE|net::|Failed to load/i.test(m.text())) errs.push(name + ': ' + m.text()); });
    return p;
  }
  const host = await mkPage('방장', { mode: 'joker', jcfg: { timeLimit: 5 }, roomTotal: 5 });
  await host.goto(file + '?' + Q);
  await host.click('#btnHost');
  for (let i = 0; i < 30 && !(await host.$('[data-make="2"]')); i++) await host.waitForTimeout(300);
  await host.click('[data-make="2"]'); await host.waitForTimeout(1500);
  const code = await host.evaluate(() => __aoc.net.code);
  ok('조커잡기 방 만들기', await host.isVisible('#room') && (await host.textContent('#rCount')).includes('조커잡기'), code);
  const c1 = await mkPage('손님A'); await c1.goto(file + '?' + Q);
  await c1.click('#btnHost');
  for (let i = 0; i < 30 && !(await c1.$('[data-join="2"]')); i++) await c1.waitForTimeout(300);
  ok('방 목록에 모드 표시', !!(await c1.$('[data-join="2"]')) && (await c1.textContent('[data-join="2"]')).includes('조커잡기'));
  await c1.click('[data-join="2"]');
  const c2 = await mkPage('손님B'); await c2.goto(file + '?room=' + code + '&autojoin=1&' + Q);
  await host.waitForTimeout(3000);
  ok('참가자 방 화면에 조커잡기 규칙', (await c2.textContent('#rOpts')).includes('53장'));
  ok('방장 화면에 3명', (await host.$$('#rSeats .rs:not(.ai)')).length === 3);
  await host.click('#rStart'); await host.waitForTimeout(6000);
  ok('모두 조커잡기 화면', (await Promise.all([host, c1, c2].map(p => p.evaluate(() => document.querySelector('#game').classList.contains('jk') && !document.querySelector('#game').classList.contains('hidden'))))).every(Boolean));
  ok('사람 3 + AI 2', await host.evaluate(() => __aoc.st.players.length === 5));
  await host.waitForTimeout(3000);
  let syncOk = false, tries = 0;
  while (!syncOk && tries++ < 8) {
    const same = await Promise.all([c1, c2].map(async c => { const me = await c.evaluate(() => __aoc.me); const mine = await c.evaluate(() => __aoc.st.players[__aoc.me].hand.slice().sort((a, b) => a - b).join()); const real = await host.evaluate(pid => __aoc.st.players[pid].hand.slice().sort((a, b) => a - b).join(), me); return mine === real; }));
    syncOk = same.every(Boolean); if (!syncOk) await host.waitForTimeout(500);
  }
  ok('참가자 손패 = 방장 상태', syncOk, `시도 ${tries}회`);
  await c1.screenshot({ path: 'shots/jk_multi_client.png' });
  for (let i = 0; i < 200 && !(await host.evaluate(() => __aoc.st && __aoc.st.over)); i++) await host.waitForTimeout(600);
  ok('판 끝까지', await host.evaluate(() => __aoc.st.over), await host.evaluate(() => `${__aoc.st.stats.turns}턴 ${((__aoc.st.stats.endAt - __aoc.st.stats.startAt) / 1000).toFixed(0)}초`));
  ok('방장 엔진 오류·카드 보존 실패 0', await host.evaluate(() => __aoc.table.errors.length === 0), await host.evaluate(() => __aoc.table.errors.slice(0, 2).join(' | ')));
  await c1.waitForTimeout(3000);
  ok('참가자 결과 화면', await c1.isVisible('#result') && await c2.isVisible('#result'));
  ok('참가자 결과의 꼴찌 = 방장 판정', (await c1.textContent('#resList')).includes('조커 당첨'));
  // 비공개: 남의 카드 id·남의 비공개 정보가 오지 않았는지
  async function privacy(c) {
    return c.evaluate(() => {
      const me = __aoc.me, bad = [];
      for (const d of window.__aocRx) {
        if (d.view) { if (d.view.players.some(p => 'hand' in p)) bad.push('view.hand'); if (d.view.redraw && d.view.me !== me) bad.push('redraw'); }
        for (const e of (d.evs || [])) {
          if (e.priv != null && e.priv !== me) bad.push('priv ' + e.t);
          if (e.t === 'take' && !e.aug && e.card != null && e.pid !== me && e.from !== me) bad.push('take card');
          if ((e.t === 'give') && e.card != null && e.pid !== me && e.target !== me) bad.push('give card');
          if (e.t === 'swap' && (e.give != null || e.get != null) && e.pid !== me && e.target !== me) bad.push('swap card');
          if (e.vis) bad.push('vis 필드');
        }
      }
      return { bad: [...new Set(bad)], n: window.__aocRx.length };
    });
  }
  for (const [nm, c] of [['손님A', c1], ['손님B', c2]]) { const r = await privacy(c); ok(`${nm} 비공개 정보 누출 0 (메시지 ${r.n}개)`, !r.bad.length, r.bad.join(',')); }
  // 다시 하기 → 같은 모드
  await host.click('#rAgain'); await host.waitForTimeout(6000);
  ok('같은 멤버로 다시 하기(조커잡기)', await c1.evaluate(() => __aoc.st && __aoc.st.mode === 'joker' && !__aoc.st.over));
  ok('콘솔/페이지 오류 0', !errs.length, errs.slice(0, 3).join(' / '));
  await b.close(); server.close();
  console.log(fails ? `\n실패 ${fails}건` : '\n조커잡기 멀티: 전부 통과');
  process.exit(fails ? 1 : 0);
})();
