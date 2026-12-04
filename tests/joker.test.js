// 조커잡기 모드 단위 테스트 + AI 대전 (node tests/joker.test.js [html경로])
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const htmlPath = process.argv[2];
let src;
if (htmlPath) src = fs.readFileSync(htmlPath, 'utf8').match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
else src = fs.readFileSync(path.join(__dirname, '../src/engine.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, '../src/joker.js'), 'utf8');
const ctx = { console, Math, Set, Map, Object, Array, JSON };
vm.createContext(ctx); vm.runInContext(src, ctx);
const J = ctx.JokerGame;
const R = { pass: 0, fail: 0, fails: [] };
const ok = (name, c) => { if (c) R.pass++; else { R.fail++; R.fails.push(name); console.log('  ✗', name); } };
const JK = 53, AUG0 = 54;
function C(s) { if (s === 'JK') return JK; if (s === 'AU') return AUG0; const suit = 'SHDC'.indexOf(s[0]); const rk = { A: 1, J: 11, Q: 12, K: 13 }[s.slice(1)] || parseInt(s.slice(1)); return suit * 13 + rk - 1; }
// 손패 직접 지정. 나머지 카드는 이미 버린 짝으로 처리
function setup(hands, cfg, opt) {
  opt = opt || {};
  const st = J.createGame(Object.assign({ augments: false }, cfg || {}), hands.map((h, i) => ({ name: 'P' + i })), 3, 0);
  st.phase = null;
  st.players.forEach((p, i) => { p.hand = hands[i].map(C); p.status = 'playing'; p.place = 0; });
  st.ranks = [];
  const used = new Set(hands.flat().map(C));
  st.pile = []; for (let i = 0; i < 52; i++) if (!used.has(i)) st.pile.push(i);
  st.removed = [];
  st.deckSize = st.pile.length + used.size;
  st.cur = opt.cur || 0; st.src = J.nextActive(st, st.cur); st.turnId = 5; st.noCard = null; st.takesLeft = 1; st.srcOverride = -1;
  (opt.augs || []).forEach(([pid, id]) => st.players[pid].augs.push({ id, uses: J.AUGS[id].uses || J.AUGS[id].puses || 0 }));
  return st;
}
const hand = (st, i) => st.players[i].hand;

console.log('[조커잡기] 규칙 단위');
{ // 시작: 조커 1장, 짝 없음, 카드 보존
  for (const n of [2, 4, 8]) {
    const specs = []; for (let i = 0; i < n; i++) specs.push({ name: 'A' + i });
    const st = J.createGame({ augments: true }, specs, 11 + n, 0);
    ok(`${n}명 시작 카드 보존`, J.checkCards(st).ok);
    ok(`${n}명 증강 카드 2장`, st.players.reduce((s, p) => s + p.hand.filter(c => c >= 54).length, 0) === 2);
    ok(`${n}명 증강 선택 단계`, !!st.phase);
  }
  const st = J.createGame({}, [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }, { name: 'e' }, { name: 'f' }, { name: 'g' }, { name: 'h' }, { name: 'i' }], 1, 0);
  ok('최대 8명', st.players.length === 8);
}
{ // 가져오기 + 짝
  const st = setup([['S5', 'H9'], ['D5', 'JK', 'C2'], ['S2', 'H2', 'D2'].slice(0, 1)]);
  // P0가 P1의 0번(D5)을 가져가면 S5와 짝
  const r = J.act(st, 0, { t: 'take', idx: 0 }, 100);
  ok('가져오기 성공', r.ok);
  ok('짝 버림', hand(st, 0).length === 1 && hand(st, 0)[0] === C('H9') && r.ev.some(e => e.t === 'pair'));
  ok('차례 넘어감', st.cur === 1 && st.src === 2);
  ok('카드 보존', J.checkCards(st).ok);
}
{ // 색까지 맞춰야 짝 옵션
  const st = setup([['S5', 'H9'], ['D5', 'JK']], { pairColor: true });
  J.act(st, 0, { t: 'take', idx: 0 }, 100);
  ok('색 짝 옵션: ♠5와 ♦5는 짝 아님', hand(st, 0).length === 3);
}
{ // 마지막 사람 = 조커 → 꼴찌
  const st = setup([['S5'], ['D5', 'JK']]);
  J.act(st, 0, { t: 'take', idx: 0 }, 100);
  ok('짝 맞춰 빈손 → 1등', st.players[0].status === 'done' && st.players[0].place === 1);
  ok('남은 한 명 → 게임 끝, 조커 든 사람 꼴찌', st.over && st.loser === 1 && st.players[1].place === 2);
}
{ // 내 차례 아닐 때·잘못된 위치
  const st = setup([['S5'], ['D5', 'JK'], ['H3']]);
  ok('남의 차례 거부', !J.act(st, 1, { t: 'take', idx: 0 }, 100).ok);
  ok('없는 위치 거부', !J.act(st, 0, { t: 'take', idx: 5 }, 100).ok);
}
{ // 섞기·순서·들기
  const st = setup([['S5', 'H9', 'C3'], ['D5', 'JK']]);
  ok('순서 바꾸기', J.act(st, 1, { t: 'arrange', order: [JK, C('D5')] }, 0).ok && hand(st, 1)[0] === JK);
  ok('잘못된 순서 거부', !J.act(st, 1, { t: 'arrange', order: [JK, C('S5')] }, 0).ok);
  ok('들기', J.act(st, 1, { t: 'raise', card: JK }, 0).ok && J.viewFor(st, 0).players[1].raisedIdx === 0);
  ok('섞기', J.act(st, 0, { t: 'shuffle' }, 0).ok && hand(st, 0).length === 3);
  J.act(st, 0, { t: 'hover', idx: 1 }, 0);
  ok('고르는 손 위치가 상대에게 보임', J.viewFor(st, 1).hover && J.viewFor(st, 1).hover.idx === 1);
  const v = J.viewFor(st, 0);
  ok('시점: 남의 손패는 장수만', v.players[1].count === 2 && !('hand' in v.players[1]));
}
{ // 증강 카드: 뽑으면 제거 + 3택1
  const st = setup([['S5', 'H9'], ['AU', 'JK', 'C3']], {});
  J.act(st, 0, { t: 'take', idx: 0 }, 100);
  ok('증강 카드 제거', st.removed.length === 1 && hand(st, 0).length === 2);
  ok('3택1 제안', st.players[0].augOffers.length === 1 && st.players[0].augOffers[0].offers.length === 3);
  ok('카드 보존(증강 카드 포함)', J.checkCards(st).ok);
  ok('증강 카드 고르기', J.act(st, 0, { t: 'augCardPick', idx: 1 }, 200).ok && st.players[0].augs.length === 1);
}
{ // 시간 초과 → 무작위로 가져감
  const st = setup([['S5', 'H9'], ['D7', 'JK', 'C3'], ['H4']]);
  st.turnStart = 0;
  J.tick(st, 16000);
  ok('15초 넘기면 자동으로 가져옴', hand(st, 0).length === 3 || hand(st, 0).length === 1 || st.cur !== 0);
}

console.log('[조커잡기] 증강 단위');
{ // 엿보기
  const st = setup([['S5', 'H9'], ['D7', 'JK', 'C3'], ['H4']], {}, { augs: [[0, 'peek']] });
  const r = J.act(st, 0, { t: 'aug', id: 'peek', idx: 1 }, 0);
  ok('엿보기: 나만 보는 이벤트', r.ok && r.ev.some(e => e.t === 'jpeek' && e.priv === 0 && e.cards[0] === JK));
  ok('엿보기: 시점에 위치 표시', J.viewFor(st, 0).intel.marks[0].idx === 1);
  ok('엿보기: 상대가 섞어도 위치 따라감', (J.act(st, 1, { t: 'arrange', order: [JK, C('D7'), C('C3')] }, 0), J.viewFor(st, 0).intel.marks[0].idx === 0));
  ok('엿보기: 남은 1회', st.players[0].augs[0].uses === 1);
}
{ // 독심술 + AI는 조커를 피함
  const st = setup([['S5', 'H9'], ['D7', 'JK', 'C3'], ['H4']], {}, { augs: [[0, 'mind']] });
  J.act(st, 0, { t: 'aug', id: 'mind' }, 0);
  const v = J.viewFor(st, 0);
  ok('독심술: 조커 위치', v.intel.marks.length === 1 && v.intel.marks[0].idx === 1);
  let avoid = true; for (let k = 0; k < 20; k++) { const a = J.aiChoose(v, Math.random); if (a.t === 'take' && a.idx === 1) avoid = false; }
  ok('AI는 보이는 조커를 피함', avoid);
}
{ // 짝 감지
  const st = setup([['S5', 'H9'], ['D5', 'C9', 'JK'], ['H4']], {}, { augs: [[0, 'pairSense']] });
  const r = J.act(st, 0, { t: 'aug', id: 'pairSense' }, 0);
  ok('짝 감지: 2장', r.ev.some(e => e.t === 'jpeek' && e.n === 2));
}
{ // 투시
  const st = setup([['S5', 'H9'], ['D7', 'JK', 'C3'], ['H4']], {}, { augs: [[0, 'see']] });
  const r = J.act(st, 0, { t: 'aug', id: 'see' }, 0);
  ok('투시: 3장 다 보임', r.ev.some(e => e.t === 'jpeek' && e.cards.length === 3));
}
{ // 두 번 뽑기
  const st = setup([['S5', 'H9'], ['D7', 'JK', 'C3'], ['H4']], {}, { augs: [[0, 'double']] });
  J.act(st, 0, { t: 'aug', id: 'double' }, 0);
  J.act(st, 0, { t: 'take', idx: 0 }, 0);
  ok('두 번 뽑기: 1장 뒤에도 내 차례', st.cur === 0);
  J.act(st, 0, { t: 'take', idx: 0 }, 0);
  ok('두 번 뽑기: 2장 뒤 넘어감', st.cur === 1);
}
{ // 거절
  const st = setup([['S5', 'H9'], ['D7', 'JK', 'C3'], ['H4']], {}, { augs: [[1, 'refuse']] });
  const r = J.act(st, 0, { t: 'take', idx: 0 }, 0);
  ok('거절: 발동하고 카드 안 넘어감', r.ok && r.ev.some(e => e.t === 'augUse' && e.id === 'refuse') && hand(st, 1).length === 3 && st.cur === 0);
  ok('거절된 카드는 다시 못 고름', !J.act(st, 0, { t: 'take', idx: 0 }, 0).ok);
  ok('다른 카드는 가능(한 차례 1번만 거절)', J.act(st, 0, { t: 'take', idx: 2 }, 0).ok && st.cur === 1);
  const st2 = setup([['S5', 'H9'], ['D7', 'JK', 'C3'], ['H4']], {}, { augs: [[1, 'refuse']] });
  J.act(st2, 0, { t: 'take', idx: 1 }, 0);
  ok('거절: 조커를 고르면 발동 안 함', hand(st2, 0).indexOf(JK) >= 0 && st2.players[1].augs[0].uses === 2);
}
{ // 방패
  const st = setup([['S5', 'H9'], ['D7', 'JK', 'C3'], ['H4']], {}, { augs: [[0, 'shield']] });
  J.act(st, 0, { t: 'take', idx: 1 }, 0);
  ok('방패: 조커가 돌아감', hand(st, 1).indexOf(JK) >= 0 && hand(st, 0).indexOf(JK) < 0 && st.players[0].augs[0].uses === 0);
  ok('방패 후 카드 보존', J.checkCards(st).ok && st.cur === 1);
}
{ // 다시 뽑기
  const st = setup([['S5', 'H9'], ['D7', 'JK', 'C3'], ['H4']], {}, { augs: [[0, 'redraw']] });
  J.act(st, 0, { t: 'take', idx: 1 }, 0);
  ok('다시 뽑기: 물어봄(차례 유지)', !!st.players[0].redraw && st.cur === 0);
  ok('다시 뽑기: 돌려놓기', J.act(st, 0, { t: 'redraw', yes: true }, 0).ok && hand(st, 1).indexOf(JK) >= 0 && hand(st, 0).length === 2);
  ok('같은 카드 다시 못 고름', !J.act(st, 0, { t: 'take', idx: 1 }, 0).ok);
  ok('다른 위치에서 뽑기', J.act(st, 0, { t: 'take', idx: 0 }, 0).ok && st.cur === 1 && !st.players[0].redraw);
  const st2 = setup([['S5', 'H9'], ['D7', 'JK', 'C3'], ['H4']], {}, { augs: [[0, 'redraw']] });
  J.act(st2, 0, { t: 'take', idx: 1 }, 0); J.tick(st2, 6000);
  ok('다시 뽑기: 5초 지나면 그냥 가짐', !st2.players[0].redraw && hand(st2, 0).indexOf(JK) >= 0 && st2.cur === 1);
}
{ // 기부
  const st = setup([['S5', 'JK'], ['D7', 'C3'], ['H4']], {}, { augs: [[0, 'gift']] });
  J.act(st, 0, { t: 'aug', id: 'gift', target: 2 }, 0);
  ok('기부: 조커는 안 줌', hand(st, 0).length === 1 && hand(st, 0)[0] === JK && hand(st, 2).length === 2);
  const st2 = setup([['S5', 'H9'], ['D7', 'JK'], ['H5']], {}, { augs: [[0, 'gift2']] });
  for (let k = 0; k < 1; k++) J.act(st2, 0, { t: 'aug', id: 'gift2', target: 2 }, 0);
  ok('기부 2: 짝이면 받은 사람이 버림', J.checkCards(st2).ok);
}
{ // 맞교환
  const st = setup([['S5', 'JK'], ['D7', 'C3'], ['H4']], {}, { augs: [[0, 'trade']] });
  J.act(st, 0, { t: 'aug', id: 'trade', target: 1 }, 0);
  ok('맞교환: 장수 유지·보존', hand(st, 0).length + hand(st, 1).length <= 4 && J.checkCards(st).ok);
}
{ // 조커 떠넘기기 (+ 방패에 막힘)
  const st = setup([['S5', 'JK'], ['D7', 'C3'], ['H4']], {}, { augs: [[0, 'passJ']] });
  ok('조커 떠넘기기', J.act(st, 0, { t: 'aug', id: 'passJ', target: 1 }, 0).ok && hand(st, 1).indexOf(JK) >= 0);
  const st2 = setup([['S5', 'JK'], ['D7', 'C3'], ['H4']], {}, { augs: [[0, 'passJ'], [1, 'shield']] });
  J.act(st2, 0, { t: 'aug', id: 'passJ', target: 1 }, 0);
  ok('떠넘기기가 방패에 막힘', hand(st2, 0).indexOf(JK) >= 0 && J.checkCards(st2).ok);
  const st3 = setup([['S5', 'H9'], ['D7', 'JK'], ['H4']], {}, { augs: [[0, 'passJ']] });
  ok('조커 없으면 못 씀', !J.act(st3, 0, { t: 'aug', id: 'passJ', target: 1 }, 0).ok);
}
{ // 도둑의 손
  const st = setup([['S5', 'H9'], ['D7', 'JK'], ['H5', 'C2']], {}, { augs: [[0, 'thief']] });
  J.act(st, 0, { t: 'aug', id: 'thief', target: 2 }, 0);
  ok('도둑의 손: 뽑을 사람 바뀜', st.src === 2);
  J.act(st, 0, { t: 'take', idx: 0 }, 0);
  ok('도둑의 손: 2번에게서 가져옴', hand(st, 2).length === 1 && st.cur === 1);
}
{ // 탈출 티켓
  const st = setup([['S5', 'JK'], ['D7', 'H5'], ['H4', 'C7']], {}, { augs: [[0, 'escape']] });
  ok('3장 이상이면 못 씀', (() => { const s2 = setup([['S5', 'H9', 'JK'], ['D7', 'H5', 'D9'], ['H4']], {}, { augs: [[0, 'escape']] }); return !J.act(s2, 0, { t: 'aug', id: 'escape', cards: [C('S5')] }, 0).ok; })());
  ok('조커는 못 버림', !J.act(st, 0, { t: 'aug', id: 'escape', cards: [JK] }, 0).ok);
  ok('탈출 티켓: 짝과 함께 버림', J.act(st, 0, { t: 'aug', id: 'escape', cards: [C('S5')] }, 0).ok && hand(st, 0).length === 1 && hand(st, 1).length === 1 && J.checkCards(st).ok);
}
{ // 운명 뒤집기
  const st = setup([['S5', 'JK'], ['D7', 'H8', 'C9', 'S10'], ['H4']], {}, { augs: [[0, 'fateSwap']] });
  J.act(st, 0, { t: 'aug', id: 'fateSwap' }, 0);
  ok('운명 뒤집기: 가장 많은 사람과 교환', hand(st, 0).length === 4 && hand(st, 1).indexOf(JK) >= 0 && J.checkCards(st).ok);
}
{ // 조커 추적·포커페이스·시간 압박
  const st = setup([['S5', 'H9'], ['D7', 'JK'], ['H4']], {}, { augs: [[2, 'tracker'], [0, 'poker'], [1, 'pressure']] });
  ok('조커 추적: 위치 보임', J.viewFor(st, 2).jokerAt === 1 && J.viewFor(st, 0).jokerAt === null);
  J.act(st, 0, { t: 'hover', idx: 0 }, 0);
  ok('포커페이스: 남에겐 손 위치 안 보임', !J.viewFor(st, 1).hover && !!J.viewFor(st, 0).hover);
  st.turnStart = 0; J.tick(st, 8500);
  ok('시간 압박: 8초에 자동', st.cur !== 0);
}

console.log('[조커잡기] AI 대전 (판 수 적게)');
const lens = [];
for (const [n, seed, aug] of [[2, 1, false], [4, 2, true], [6, 3, true], [8, 4, true], [8, 5, false], [3, 6, true]]) {
  const r = J.simulate({ n, seed, cfg: { augments: aug } });
  ok(`${n}명 시드${seed} 끝까지`, r.over && r.st.loser >= 0);
  ok(`${n}명 시드${seed} 엔진 오류 0`, r.errors.length === 0);
  if (r.errors.length) console.log('   ', r.errors.slice(0, 3));
  ok(`${n}명 시드${seed} 꼴찌 = 조커`, r.st.players[r.st.loser].place === n);
  lens.push(`${n}명${aug ? '·증강' : ''} ${(r.ms / 60000).toFixed(1)}분 ${r.turns}턴`);
}
console.log('  ', lens.join(' / '));
console.log(`\n조커잡기 결과: 통과 ${R.pass} / 실패 ${R.fail}${R.fail ? ' → ' + R.fails.join(', ') : ''}`);
process.exit(R.fail ? 1 : 0);
