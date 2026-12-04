// 규칙 단위 테스트 + AI 대전 시뮬레이션 (node tests/engine.test.js [html경로])
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const htmlPath = process.argv[2];
let engineSrc;
const results = { pass: 0, fail: 0, fails: [] };

/* ---------- 1. 문법 검사 ---------- */
if (htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  let syntaxErr = 0;
  scripts.forEach((s, i) => { try { new vm.Script(s, { filename: 'inline' + i }); } catch (e) { syntaxErr++; console.log('문법 오류 script#' + i, e.message); } });
  console.log(`[1] 문법 검사: 스크립트 ${scripts.length}개, 오류 ${syntaxErr}건`);
  if (syntaxErr) results.fail++, results.fails.push('문법');
  const m = html.match(/<script id="engine">([\s\S]*?)<\/script>/);
  engineSrc = m[1];
} else engineSrc = fs.readFileSync(path.join(__dirname, '../src/engine.js'), 'utf8');

const ctx = { console, Math, Set, Map, Object, Array, JSON };
vm.createContext(ctx); vm.runInContext(engineSrc, ctx);
const E = ctx.OneCard;

function ok(name, cond) {
  if (cond) results.pass++; else { results.fail++; results.fails.push(name); console.log('  ✗', name); }
}
// 카드 id 헬퍼: 'S2','HA','D10','CK','BJ','CJ'
function C(s) {
  if (s === 'BJ') return 52; if (s === 'CJ') return 53;
  const suit = 'SHDC'.indexOf(s[0]); const rk = { A: 1, J: 11, Q: 12, K: 13 }[s.slice(1)] || parseInt(s.slice(1));
  return suit * 13 + rk - 1;
}
// 임의 상태 구성: hands 배열, top 카드, 나머지는 뽑는 더미
function setup(hands, top, cfg, opt) {
  opt = opt || {};
  const st = E.createGame(Object.assign({ augments: false }, cfg || {}), hands.map((h, i) => ({ name: 'P' + i, isAI: false })), 5, 0);
  const used = new Set(hands.flat().map(C)); used.add(C(top));
  (opt.discardExtra || []).forEach(x => used.add(C(x)));
  st.players.forEach((p, i) => { p.hand = hands[i].map(C); });
  st.discard = (opt.discardExtra || []).map(C).concat([C(top)]);
  st.draw = [];
  for (let i = 0; i < st.deckSize; i++) if (!used.has(i)) st.draw.push(i);
  if (opt.drawEmpty) { st.discard = st.draw.concat(st.discard); st.draw = []; }
  const t = E.CARDS[C(top)];
  st.eff = t.joker ? { s: null, r: null, any: true } : { s: t.s, r: t.r, any: false };
  st.cur = 0; st.dir = 1; st.attack = opt.attack || 0;
  return st;
}
const P = (st, pid, card, suit) => E.act(st, pid, { t: 'play', card: C(card), suit }, 1000);
const D = (st, pid) => E.act(st, pid, { t: 'draw' }, 1000);
const cons = st => E.checkCards(st).ok;

/* ---------- 3. 규칙 단위 테스트 ---------- */
(function unit() {
  let st, r0;
  // 기본 매칭
  st = setup([['H5', 'S9', 'C4'], ['D4', 'D6']], 'H9');
  ok('같은 무늬 가능', E.canPlay(E.ctxFor(st, 0), C('H5')));
  ok('같은 숫자 가능', E.canPlay(E.ctxFor(st, 0), C('S9')));
  ok('무관한 카드 불가', !E.canPlay(E.ctxFor(st, 0), C('C4')));
  ok('낼 수 없는 카드 거부', !P(st, 0, 'C4').ok);
  ok('차례 아닌 사람 거부', !P(st, 1, 'D4').ok);
  ok('손패에 없는 카드 거부', !P(st, 0, 'H3').ok);
  ok('정상 내기', P(st, 0, 'H5').ok && st.cur === 1 && cons(st));
  // 뽑기
  st = setup([['C4', 'C5'], ['D4']], 'H9');
  const before = st.players[0].hand.length; D(st, 0);
  ok('뽑기 1장 + 턴 넘김', st.players[0].hand.length === before + 1 && st.cur === 1 && cons(st));
  // 2 공격 → 다음 사람 2장
  st = setup([['H2', 'C5'], ['D4', 'D6'], ['S4']], 'H9');
  P(st, 0, 'H2');
  ok('2 공격 누적 2', st.attack === 2 && st.cur === 1);
  ok('공격 중 일반 카드 불가', !E.canPlay(E.ctxFor(st, 1), C('D4')));
  D(st, 1);
  ok('공격 받아 2장', st.players[1].hand.length === 4 && st.attack === 0 && st.cur === 2 && cons(st));
  // A 3장, ♠A 5장, 조커 5/7
  st = setup([['HA', 'C5'], ['D4']], 'H9'); P(st, 0, 'HA'); ok('A 공격 3', st.attack === 3);
  st = setup([['SA', 'C5'], ['D4']], 'S9'); P(st, 0, 'SA'); ok('♠A 공격 3 (v11)', st.attack === 3);
  st = setup([['BJ', 'C5'], ['D4']], 'H9'); P(st, 0, 'BJ'); ok('흑백 조커 5, 무늬 무관', st.attack === 5);
  st = setup([['CJ', 'C5'], ['D4']], 'S9'); P(st, 0, 'CJ'); ok('컬러 조커 5 (v11)', st.attack === 5);
  // 받아치기 누적
  st = setup([['H2', 'C5'], ['HA', 'D6'], ['S2', 'S4'], ['C9']], 'H9');
  P(st, 0, 'H2'); ok('2→A 교차 받아치기 (2 + 받아치기 A 2 = 4)', P(st, 1, 'HA').ok && st.attack === 4);
  ok('다른 무늬·다른 숫자 2는 A 위에 불가', !E.canPlay(E.ctxFor(st, 2), C('S2')));
  st = setup([['H2', 'C5'], ['S2', 'D6'], ['SA', 'S4'], ['C9', 'C8']], 'H9');
  P(st, 0, 'H2'); P(st, 1, 'S2'); ok('같은 숫자 2→2 (2 + 1 = 3)', st.attack === 3);
  P(st, 2, 'SA'); ok('2→2→♠A 누적 (3 + 2 = 5)', st.attack === 5);
  D(st, 3); ok('누적 5장 받기', st.players[3].hand.length === 7 && cons(st));
  // 교차 금지 옵션
  st = setup([['H2', 'C5'], ['HA', 'D6']], 'H9', { counterCross: false });
  P(st, 0, 'H2'); ok('교차 금지 시 2→A 불가', !E.canPlay(E.ctxFor(st, 1), C('HA')));
  // 조커 공격은 조커로만
  st = setup([['BJ', 'C5'], ['H2', 'CJ', 'D6']], 'H9');
  P(st, 0, 'BJ'); ok('조커 공격에 2 불가', !E.canPlay(E.ctxFor(st, 1), C('H2'))); ok('조커 공격에 조커 (5 + 3 = 8)', P(st, 1, 'CJ').ok && st.attack === 8);
  // 2 공격 위에 조커
  st = setup([['H2', 'C5'], ['BJ', 'D6']], 'H9'); P(st, 0, 'H2'); ok('2 위에 조커 받아치기 (2 + 3 = 5)', P(st, 1, 'BJ').ok && st.attack === 5);
  st = setup([['H2', 'C5'], ['HA', 'D6']], 'H9', { counterWeak: false }); P(st, 0, 'H2'); P(st, 1, 'HA'); ok('받아치기 약화 끄면 2 + 3 = 5', st.attack === 5);
  // 3 방어
  st = setup([['H2', 'C5'], ['H3', 'S3', 'D6'], ['C9']], 'H9');
  P(st, 0, 'H2');
  ok('다른 무늬 3 방어 불가', !E.canPlay(E.ctxFor(st, 1), C('S3')));
  ok('같은 무늬 3 방어', P(st, 1, 'H3').ok && st.attack === 0 && st.cur === 2 && cons(st));
  st = setup([['HA', 'C5'], ['H3', 'D6']], 'H9'); P(st, 0, 'HA'); ok('3으로 A 방어 불가', !E.canPlay(E.ctxFor(st, 1), C('H3')));
  st = setup([['H2', 'C5'], ['H3', 'D6']], 'H9', { def3: false }); P(st, 0, 'H2'); ok('3 방어 옵션 끔', !E.canPlay(E.ctxFor(st, 1), C('H3')));
  // 조커 다음 아무 카드
  st = setup([['BJ', 'C5'], ['D4', 'D6'], ['S4', 'S5']], 'H9');
  P(st, 0, 'BJ'); D(st, 1); ok('조커 처리 후 아무 카드', E.canPlay(E.ctxFor(st, 2), C('S4')));
  st = setup([['BJ', 'C5'], ['D4', 'D6'], ['S4', 'H4']], 'H9', { anyAfterJoker: false });
  P(st, 0, 'BJ'); D(st, 1); ok('옵션 끔: 조커 아래 카드 기준', !E.canPlay(E.ctxFor(st, 2), C('S4')) && E.canPlay(E.ctxFor(st, 2), C('H4')));
  // J 건너뛰기
  st = setup([['HJ', 'C5'], ['D4'], ['S4'], ['C9']], 'H9'); P(st, 0, 'HJ'); ok('J 건너뛰기', st.cur === 2);
  // Q 방향 반대
  st = setup([['HQ', 'C5'], ['D4'], ['S4'], ['C9']], 'H9'); P(st, 0, 'HQ'); ok('Q 방향 반대', st.dir === -1 && st.cur === 3);
  // Q + J 조합: Q로 역방향 후 J
  st = setup([['HQ', 'C5'], ['D4'], ['S4'], ['C9', 'HJ', 'C8']], 'H9');
  P(st, 0, 'HQ'); P(st, 3, 'HJ'); ok('역방향 + J 건너뛰기', st.cur === 1);
  // 2인 Q = 한 번 더, 2인 J = 한 번 더
  st = setup([['HQ', 'C5'], ['D4']], 'H9'); P(st, 0, 'HQ'); ok('2인 Q → 다시 내 차례', st.cur === 0);
  st = setup([['HJ', 'C5'], ['D4']], 'H9'); P(st, 0, 'HJ'); ok('2인 J → 다시 내 차례', st.cur === 0);
  // K 한 번 더
  st = setup([['HK', 'C5', 'H4'], ['D4'], ['S4']], 'H9'); const tid = st.turnId; P(st, 0, 'HK'); ok('K 한 번 더', st.cur === 0 && st.turnId > tid);
  // K로 끝내기 → 다음 사람
  st = setup([['HK'], ['D4', 'D5'], ['S4', 'S5'], ['C4', 'C5']], 'H9'); P(st, 0, 'HK'); ok('K로 끝내면 다음 사람', st.players[0].status === 'done' && st.cur === 1);
  // 7 무늬 선언
  st = setup([['H7', 'C5'], ['D4', 'S5', 'S9']], 'H9'); P(st, 0, 'H7', 'S');
  ok('7 무늬 선언', st.eff.s === 'S' && E.canPlay(E.ctxFor(st, 1), C('S5')) && !E.canPlay(E.ctxFor(st, 1), C('D4')));
  st = setup([['C7', 'C5'], ['D4']], 'H9'); ok('7도 무늬/숫자 맞아야 함(기본)', !E.canPlay(E.ctxFor(st, 0), C('C7')));
  st = setup([['C7', 'C5'], ['D4']], 'H9', { sevenAnytime: true }); ok('7 언제든 옵션', E.canPlay(E.ctxFor(st, 0), C('C7')));
  // 특수 카드로 끝내기 금지 옵션
  st = setup([['H2'], ['D4']], 'H9', { finishOnSpecial: false }); ok('특수 카드로 끝내기 금지', !E.canPlay(E.ctxFor(st, 0), C('H2')));
  // 공격으로 끝내면 공격은 다음 사람에게
  st = setup([['H2'], ['D4', 'D5'], ['S4', 'S5'], ['C4', 'C5']], 'H9'); P(st, 0, 'H2'); ok('공격으로 끝내도 공격 유지', st.attack === 2 && st.cur === 1 && st.players[0].place === 1);
  // 원카드 — 먼저 외치기 (v13 기본)
  st = setup([['H5', 'H6'], ['D4', 'D5'], ['S4', 'S6']], 'H9');
  P(st, 0, 'H5');
  ok('먼저 외치기: 1장 되는 순간 남도 외칠 수 있음', E.act(st, 2, { t: 'callout', target: 0 }, 1001).ok && st.players[0].hand.length === 2 && st.players[0].oc === null && cons(st));
  st = setup([['H5', 'H6'], ['D4', 'D5'], ['S4', 'S6']], 'H9');
  P(st, 0, 'H5');
  ok('먼저 외치기: 본인이 먼저 누르면 안전', E.act(st, 0, { t: 'declare' }, 1001).ok && !E.act(st, 2, { t: 'callout', target: 0 }, 1002).ok && st.players[0].hand.length === 1);
  st = setup([['H5', 'H6'], ['D4', 'D5'], ['S4', 'S6']], 'H9');
  P(st, 0, 'H5'); E.tick(st, 99999);
  ok('먼저 외치기: 시간이 지나도 본인 선언 가능 (마감 없음)', st.players[0].oc.st === 'win' && E.act(st, 0, { t: 'declare' }, 99999).ok);
  // 원카드 — 본인 3초 유예 (옵션)
  const OLD = { oneCardRace: false, oneCardPenalty: 2 };
  st = setup([['H5', 'H6'], ['D4', 'D5'], ['S4']], 'H9', OLD);
  P(st, 0, 'H5'); ok('1장 되면 선언 대기', st.players[0].oc && st.players[0].oc.st === 'win');
  ok('대기 중엔 지적 불가', !E.act(st, 1, { t: 'callout', target: 0 }, 1500).ok);
  ok('선언 성공', E.act(st, 0, { t: 'declare' }, 1500).ok && st.players[0].oc.st === 'ok');
  ok('선언 후 지적 불가', !E.act(st, 1, { t: 'callout', target: 0 }, 5000).ok);
  st = setup([['H5', 'H6'], ['D4', 'D5'], ['S4']], 'H9', OLD);
  P(st, 0, 'H5'); E.tick(st, 1000 + 3000);
  ok('3초 지나면 지적 가능 상태', st.players[0].oc.st === 'vul');
  ok('3초 지나면 선언 불가', !E.act(st, 0, { t: 'declare' }, 4100).ok);
  ok('자기 자신 지적 불가', !E.act(st, 0, { t: 'callout', target: 0 }, 4100).ok);
  ok('원카드 공격 → 2장 벌칙', E.act(st, 2, { t: 'callout', target: 0 }, 4200).ok && st.players[0].hand.length === 3 && st.players[0].oc === null && cons(st));
  ok('중복 지적 불가', !E.act(st, 1, { t: 'callout', target: 0 }, 4300).ok);
  // 1장일 때 뽑으면 선언 상태 해제
  st = setup([['H5', 'C6'], ['D4', 'D5']], 'H9'); P(st, 0, 'H5'); E.act(st, 0, { t: 'declare' }, 1100);
  st.cur = 0; D(st, 0); ok('뽑으면 원카드 상태 해제', st.players[0].oc === null);
  // 20장 파산
  const big = ['C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'CJ_', 'CQ', 'CK', 'CA', 'D2', 'D3', 'D4', 'D5', 'D6'].filter(x => x !== 'CJ_');
  st = setup([big.concat(['D7']), ['S4', 'S5'], ['S6', 'S8']], 'H9', { limit: 20, endAtRemain: 0 }, { attack: 2 });
  st.discard = [C('H2')]; // 공격 카드가 맨 위
  st.draw = st.draw.filter(x => x !== C('H2'));
  st.discard.unshift(C('H9')); st.draw = st.draw.filter(x => x !== C('H9'));
  const r = D(st, 0);
  ok('20장 이상 파산', r.ok && st.players[0].status === 'bankrupt' && st.players[0].hand.length === 0 && cons(st));
  ok('파산 후 다음 사람 차례', st.cur === 1);
  // 기본값: 파산 없음
  st = setup([big.concat(['D7']), ['S4', 'S5'], ['S6', 'S8']], 'H9', null, { attack: 2 });
  st.discard = [C('H9'), C('H2')]; st.draw = st.draw.filter(x => x !== C('H2'));
  D(st, 0);
  ok('기본값은 파산 없음 (20장 넘어도 계속)', st.players[0].status === 'playing' && st.players[0].hand.length === 20 && st.cur === 1 && cons(st));
  // 더미 바닥 → 버린 더미 재활용
  st = setup([['C5', 'C6'], ['D4']], 'H9', null, { discardExtra: ['S3', 'S4', 'S5'], drawEmpty: false });
  st.discard = st.draw.concat(st.discard); st.draw = [];
  const top = st.discard[st.discard.length - 1];
  D(st, 0);
  ok('더미 바닥나면 재활용', st.players[0].hand.length === 3 && st.discard.length === 1 && st.discard[0] === top && cons(st));
  // 재활용도 불가능 → 뽑을 카드 없음, 교착 처리
  st = setup([['C5'], ['D4']], 'H9');
  st.players[0].hand = st.players[0].hand.concat(st.draw.splice(0, 26)); st.players[1].hand = st.players[1].hand.concat(st.draw.splice(0));
  ok('카드 보존(손패에 몰림)', cons(st));
  // 즉시 종료 옵션
  st = setup([['H5'], ['D4', 'D5'], ['S4', 'S5']], 'H9', { endOnFirst: true });
  P(st, 0, 'H5'); ok('1명 나오면 즉시 종료', st.over && st.ranks[0] === 0 && st.ranks.length === 3);
  // 계속 모드
  st = setup([['H5'], ['D4', 'D5'], ['S4', 'S5'], ['C4', 'C5']], 'H9');
  P(st, 0, 'H5'); ok('계속 모드: 1등 후 진행', !st.over && st.cur === 1);
  // 남은 인원 제한 (기본 2명)
  st = setup([['H5'], ['D4', 'D5'], ['S4', 'S5', 'S6']], 'H9');
  P(st, 0, 'H5'); ok('3명 중 1명 완주 → 2명 남아 종료', st.over && st.ranks.join() === '0,1,2');
  st = setup([['H5'], ['D4', 'D5', 'D6'], ['S4', 'S5'], ['C4', 'C5']], 'H9');
  P(st, 0, 'H5'); ok('4명 중 1명 완주 → 계속', !st.over);
  st = setup([['H5'], ['D4']], 'H9'); ok('2인 게임은 남은 인원 제한 무시', !st.over);
  st = setup([['H5'], ['D4', 'D5'], ['S4', 'S5', 'S6']], 'H9', { endAtRemain: 0 });
  P(st, 0, 'H5'); ok('남은 인원 제한 끔', !st.over);
  // 시간 제한
  st = setup([['H5', 'H6', 'H7'], ['D4'], ['S4', 'S5']], 'H9', { timeLimit: 12, endAtRemain: 0 });
  st.stats.startAt = 0; E.tick(st, 12 * 60000 - 1); ok('시간 전엔 진행', !st.over);
  E.tick(st, 12 * 60000); ok('12분 되면 종료, 손패 적은 순', st.over && st.ranks.join() === '1,2,0');
  st = setup([['H5'], ['D4']], 'H9', { timeLimit: 0 }); st.stats.startAt = 0; E.tick(st, 99 * 60000); ok('시간 제한 끔', !st.over);
  // 버린 카드 자동 회수 (v8)
  st = setup([['H5', 'H6', 'C2'], ['D4', 'D5'], ['S4', 'S5'], ['C4', 'C5']], 'H9', { endAtRemain: 0 }, { discardExtra: ['S9', 'D9', 'C9', 'S10', 'D10'] });
  st.draw = st.draw.filter(x => ![C('S9'), C('D9'), C('C9'), C('S10'), C('D10')].includes(x));
  const drawBefore = st.draw.length, top0 = st.discard[st.discard.length - 1];
  P(st, 0, 'H5');
  ok('자동 회수: 버린 더미는 한 바퀴(4장)만', st.discard.length === 4 && st.discard[st.discard.length - 1] === C('H5') && cons(st));
  ok('자동 회수: 오래된 카드는 뽑는 더미로', st.draw.length === drawBefore + 3);
  void top0;
  st = setup([['H5', 'H6'], ['D4', 'D5']], 'H9', { autoRecycle: false }, { discardExtra: ['S9', 'D9', 'C9'] });
  st.draw = st.draw.filter(x => ![C('S9'), C('D9'), C('C9')].includes(x));
  P(st, 0, 'H5'); ok('자동 회수 끄면 그대로 쌓임', st.discard.length === 5);
  // 새 덱 추가 (v9)
  st = setup([['H5', 'H6'], ['D4', 'D5']], 'H9', null, { attack: 5 });
  st.discard = [C('H9'), C('H2')]; st.draw = st.draw.filter(x => x !== C('H2'));
  st.players[0].hand = st.players[0].hand.concat(st.draw.splice(0)); st.cur = 1;
  ok('새 덱 전: 손패에 다 있음', st.draw.length === 0 && cons(st));
  const h1 = st.players[1].hand.length; r0 = D(st, 1);
  ok('새 덱 추가 → 공격 5장 다 받음', r0.ok && st.players[1].hand.length === h1 + 5 && st.extraDecks === 1 && st.deckSize === 108 && r0.ev.some(e => e.t === 'newDeck') && cons(st));
  ok('새 덱 카드도 정상 카드', st.players[1].hand.slice(-5).filter(id => id >= 100).length >= 4 && st.players[1].hand.every(id => E.CARDS[id] && (E.CARDS[id].s || E.CARDS[id].joker)));
  ok('새 덱 카드 낼 수 있음 판정', typeof E.canPlay(E.ctxFor(st, 1), st.players[1].hand[st.players[1].hand.length - 1]) === 'boolean');
  st = setup([['H5', 'H6'], ['D4', 'D5']], 'H9', { extraDeck: false });
  st.players[0].hand = st.players[0].hand.concat(st.draw.splice(0)); st.cur = 1; const h2 = st.players[1].hand.length; D(st, 1);
  ok('새 덱 끄면 못 받음', st.players[1].hand.length === h2 && !st.extraDecks);
  // 시점 정보에 남의 손패 없음
  st = setup([['H5', 'H6'], ['D4', 'D5']], 'H9');
  const v = E.viewFor(st, 1); const js = JSON.stringify(v.players);
  ok('view에 남의 손패 없음', !('hand' in v.players[0]) && js.indexOf('"hand"') < 0 && v.hand.length === 2);
})();
console.log(`[3] 규칙 단위 테스트: 통과 ${results.pass}건, 실패 ${results.fail}건`);

/* ---------- 2+4. AI 대전 (카드 보존은 매 행동마다 Table.verify) ---------- */
const sims = [
  { n: 4, seed: 11 }, { n: 4, seed: 12 }, { n: 10, seed: 21 }, { n: 10, seed: 22 },
  { n: 6, seed: 31, cfg: { endOnFirst: true } }, { n: 4, seed: 51, cfg: { limit: 20 } }, { n: 5, seed: 41, cfg: { counterCross: false, anyAfterJoker: false, sevenAnytime: true, finishOnSpecial: false } }
];
let simErr = 0, actions = 0;
for (const s of sims) {
  let evc = 0;
  const r = E.simulate(Object.assign({ onEvent: ev => { evc += ev.length; } }, s));
  actions += evc;
  const bad = !r.over || r.errors.length;
  if (bad) { simErr++; results.fails.push('sim ' + JSON.stringify(s)); }
  console.log(`  ${s.n}명 seed${s.seed}${s.cfg ? ' ' + JSON.stringify(s.cfg) : ''}: ${r.over ? '완료' : '★미완료(소프트락)'} 턴 ${r.turns}, 가상 ${(r.ms / 60000).toFixed(1)}분, 교착 ${r.stalemate ? 'O' : 'X'}, 오류 ${r.errors.length}건 ${r.errors.slice(0, 3).join(' / ')}`);
}
console.log(`[2·4] AI 대전: ${sims.length}판, 이벤트 ${actions}건, 실패 ${simErr}판`);
if (simErr) results.fail += simErr;
console.log(results.fail ? `결과: 실패 ${results.fail}건 → ${results.fails.join(', ')}` : '결과: 전부 통과');
process.exit(results.fail ? 1 : 0);
