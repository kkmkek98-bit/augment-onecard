// 사람 조작으로 증강 흐름 확인 (node tests/ui-aug.test.js file.html)
const { chromium } = require('/opt/node-tools/node_modules/playwright-core');
const path = require('path'); const file = 'file://' + path.resolve(process.argv[2]);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' });
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } }); await p.route('https://unpkg.com/**', r => r.fulfill({ contentType: 'application/javascript', body: require('fs').readFileSync(require('path').join(__dirname, 'peerjs.min.js'), 'utf8') }));
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); if (m.text().startsWith('ACT')) console.log(m.text()); });
  let fails = 0; const ok = (n, c) => { console.log((c ? '  ✓ ' : '  ✗ ') + n); if (!c) fails++; };
  await p.goto(file + '?fast=1&n=4');
  await p.evaluate(() => { localStorage.clear(); });
  await p.goto(file + '?fast=1&n=4');
  await p.click('#btnStart'); await p.waitForTimeout(4200);
  ok('증강 선택 화면 뜸', await p.isVisible('#augPick .apCard'));
  await p.click('#augPick [data-rr="0"]'); await p.waitForTimeout(200);
  ok('새로고침 버튼 비활성', await p.isDisabled('#augPick [data-rr="0"]'));
  await p.click('#augPick .apCard[data-i="1"] .apName');
  await p.waitForTimeout(3500);
  ok('선택 후 단계 종료', await p.evaluate(() => !__aoc.st.phase && __aoc.st.players[0].augs.length >= 1));
  await p.screenshot({ path: 'shots/aug_list.png' });
  // 테스트용 증강 주입 + 내 차례 만들기
  const setup = async (augs, extra) => p.evaluate(([augs, extra]) => {
    const s = __aoc.st, E = OneCard, me = s.players[0];
    me.augs = augs.map(id => ({ id, uses: E.AUGS[id].uses || E.AUGS[id].puses || 0 }));
    __aoc.table.paused = true; s.phase = null; s.lapTurns = 0; s.cur = 0; s.attack = 0; s.turnStart = performance.now(); s.ver++; me.choice = null;
    if (extra === 'attack') { s.attack = 4; s.lastAttacker = 1; }
    __aoc.render();
  }, [augs, extra]);
  // 저격: 대상 고르기
  await setup(['snipe']);
  const h1 = await p.evaluate(() => __aoc.st.players[1].hand.length);
  await p.click('#augList [data-use="snipe"]'); await p.waitForTimeout(200);
  ok('대상 모드 안내', (await p.textContent('#modeBar')).includes('고르세요'));
  await p.screenshot({ path: 'shots/aug_target.png' });
  await p.click('.seat >> nth=0'); await p.waitForTimeout(600);
  ok('저격: 2장 받음', await p.evaluate(h => __aoc.st.players[1].hand.length === h + 2, h1));
  await p.screenshot({ path: 'shots/aug_splash.png' });
  // 손패 교환: 카드 1장 고르기
  await p.waitForTimeout(1500);
  await setup(['swap1']);
  const before = await p.evaluate(() => __aoc.st.players[0].hand.slice());
  await p.click('#augList [data-use="swap1"]'); await p.waitForTimeout(150);
  await p.$eval(`#hand .card[data-id="${before[0]}"]`, el => el.click()); await p.waitForTimeout(500);
  ok('손패 교환: 고른 카드가 빠짐', await p.evaluate(c => !__aoc.st.players[0].hand.includes(c) && __aoc.st.players[0].hand.length === 7 || __aoc.st.players[0].hand.length >= 1 && !__aoc.st.players[0].hand.includes(c), before[0]));
  // 나눔: 대상 → 2장
  await setup(['share']);
  const hh = await p.evaluate(() => __aoc.st.players[0].hand.slice());
  await p.click('#augList [data-use="share"]'); await p.click('.seat >> nth=1'); await p.waitForTimeout(150);
  await p.$eval(`#hand .card[data-id="${hh[0]}"]`, el => el.click()); await p.$eval(`#hand .card[data-id="${hh[1]}"]`, el => el.click());
  await p.click('#mbOk'); await p.waitForTimeout(500);
  ok('나눔: 2장 줄어듦', await p.evaluate(n => __aoc.st.players[0].hand.length === n - 2, hh.length));
  // 운명 조작
  await setup(['fate']);
  await p.click('#augList [data-use="fate"]'); await p.click('.suitPick button[data-s="H"]'); await p.click('#rankPick button[data-r="5"]'); await p.waitForTimeout(300);
  ok('운명 조작: ♥5', await p.evaluate(() => __aoc.st.eff.s === 'H' && __aoc.st.eff.r === 5));
  // 쌍둥이: 같은 숫자 2장 내기
  await p.evaluate(() => { const s = __aoc.st, me = s.players[0]; const pull = id => { for (const q of s.players) { const i = q.hand.indexOf(id); if (i >= 0) q.hand.splice(i, 1); } let i = s.draw.indexOf(id); if (i >= 0) s.draw.splice(i, 1); i = s.discard.indexOf(id); if (i >= 0 && i !== s.discard.length - 1) s.discard.splice(i, 1); }; while ([17, 4].includes(s.discard[s.discard.length - 1])) { const x = s.draw.findIndex(c => !OneCard.CARDS[c].aug && c !== 17 && c !== 4); s.discard.push(s.draw.splice(x, 1)[0]); } [17, 4].forEach(pull); me.hand.push(17, 4); s.eff = { s: 'H', r: 9, any: false }; });
  await setup(['twins']);
  ok('여러 장 내기 버튼', await p.isVisible('#btnMulti'));
  await p.click('#btnMulti'); await p.$eval('#hand .card[data-id="17"]', el => el.click()); await p.$eval('#hand .card[data-id="4"]', el => el.click());
  const dbg = await p.evaluate(() => ({ augs: JSON.stringify(__aoc.st.players[0].augs), mo: OneCard.multiOk(__aoc.st.players[0], 17, [4], 0, true), phase: !!__aoc.st.phase, cur: __aoc.st.cur, eff: __aoc.st.eff, att: __aoc.st.attack, sel: document.querySelector('#modeBar').textContent, hand: __aoc.st.players[0].hand }));
  await p.evaluate(() => { const t = __aoc.table, o = t.act.bind(t); t.act = (pid, a, now) => { const r = o(pid, a, now); console.log('ACT ' + JSON.stringify(a) + ' ' + r.ok + ' ' + r.err); return r; }; });
  await p.click('#mbOk'); await p.waitForTimeout(500);
  console.log(JSON.stringify(dbg), await p.evaluate(() => [...document.querySelectorAll('#logBody .ln')].slice(-3).map(x => x.textContent)));
  ok('쌍둥이: ♥5 ♠5 같이 냄', await p.evaluate(() => !__aoc.st.players[0].hand.includes(17) && !__aoc.st.players[0].hand.includes(4)));
  // 고르기(무늬 마술사 등): choice 모드
  await p.evaluate(() => { const s = __aoc.st; s.players[0].choice = { kind: 'magnet', n: 1, dl: performance.now() + 15000, id: 999 }; s.ver++; __aoc.render(); });
  ok('고르기 안내 표시', (await p.textContent('#modeBar')).includes('버릴 카드'));
  await p.screenshot({ path: 'shots/aug_choice.png' });
  const c0 = await p.evaluate(() => __aoc.st.players[0].hand[0]);
  await p.$eval(`#hand .card[data-id="${c0}"]`, el => el.click()); await p.waitForTimeout(400);
  ok('고르기: 1장 버림', await p.evaluate(c => !__aoc.st.players[0].hand.includes(c) && !__aoc.st.players[0].choice, c0));
  // 투시: 비공개 보기 창
  await setup(['xray']);
  await p.click('#augList [data-use="xray"]'); await p.click('.seat >> nth=0');
  let pk = false; for (let i = 0; i < 24 && !pk; i++) { await p.waitForTimeout(250); pk = await p.isVisible('#peekBox'); }
  ok('투시 창 (스플래시 뒤에)', pk);
  await p.screenshot({ path: 'shots/aug_peek.png' });
  const cc = await p.evaluate(() => ({ c: OneCard.checkCards(__aoc.st), e: __aoc.table.errors.slice(0, 3) }));
  if (!cc.c.ok || cc.e.length) console.log('DBG', JSON.stringify(cc));
  ok('카드 보존·오류 없음', cc.c.ok && cc.e.length === 0);
  ok('페이지 오류 0건', errs.length === 0); if (errs.length) console.log(errs.slice(0, 5));
  await b.close(); process.exit(fails ? 1 : 0);
})();
