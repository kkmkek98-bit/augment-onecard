// 증강 단위 테스트 + 증강 극한 테스트 (node tests/aug.test.js [html])
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const htmlPath = process.argv[2];
let src = htmlPath ? fs.readFileSync(htmlPath, 'utf8').match(/<script id="engine">([\s\S]*?)<\/script>/)[1] : fs.readFileSync(path.join(__dirname, '../src/engine.js'), 'utf8');
const ctx = { console, Math, Set, Map, Object, Array, JSON };
vm.createContext(ctx); vm.runInContext(src, ctx);
const E = ctx.OneCard;
let pass = 0, failN = 0; const fails = [];
const ok = (n, c) => { if (c) pass++; else { failN++; fails.push(n); console.log('  ✗', n); } };
function C(s) {
  if (s === 'BJ') return 52; if (s === 'CJ') return 53;
  const suit = 'SHDC'.indexOf(s[0]); const rk = { A: 1, J: 11, Q: 12, K: 13 }[s.slice(1)] || parseInt(s.slice(1));
  return suit * 13 + rk - 1;
}
// augs: [['armor'], [], ...] 플레이어별 증강
function setup(hands, top, augs, cfg, opt) {
  opt = opt || {};
  const st = E.createGame(Object.assign({ augments: false, endAtRemain: 0 }, cfg || {}), hands.map((h, i) => ({ name: 'P' + i })), 9, 0);
  const used = new Set(hands.flat().map(C)); used.add(C(top));
  st.players.forEach((p, i) => { p.hand = hands[i].map(C); p.augs = (augs[i] || []).map(id => ({ id, uses: E.AUGS[id].uses || E.AUGS[id].puses || 0 })); });
  st.discard = [C(top)]; st.draw = [];
  for (let i = 0; i < 54; i++) if (!used.has(i)) st.draw.push(i);
  st.deckSize = 54;
  const t = E.CARDS[C(top)];
  st.eff = t.joker ? { s: null, r: null, any: true } : { s: t.s, r: t.r, any: false };
  st.cur = 0; st.dir = 1; st.attack = opt.attack || 0; st.lastAttacker = opt.lastAttacker == null ? -1 : opt.lastAttacker;
  return st;
}
const A = (st, pid, a, now) => E.act(st, pid, a, now || 1000);
const P = (st, pid, card, more) => A(st, pid, Object.assign({ t: 'play', card: C(card) }, more || {}));
const D = (st, pid, more) => A(st, pid, Object.assign({ t: 'draw' }, more || {}));
const U = (st, pid, id, more) => A(st, pid, Object.assign({ t: 'aug', id }, more || {}));
const cons = st => E.checkCards(st).ok;
const H = (st, i) => st.players[i].hand.length;
let st, r;

/* ---- 증강 라운드 ---- */
st = E.createGame({ augments: true }, [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }], 3, 0);
ok('시작 시 증강 선택 단계', st.phase && st.phase.no === 1);
ok('칸마다 등급', st.players.every(p => st.phase.grades[p.id].length === 3 && st.phase.grades[p.id].every(g => ['S', 'G', 'P'].includes(g))));
ok('3장 서로 다름', st.players.every(p => new Set(st.phase.offers[p.id]).size === 3));
ok('선택지 등급 = 칸 등급', st.players.every(p => st.phase.offers[p.id].every((id, i) => E.AUGS[id].g === st.phase.grades[p.id][i])));
ok('일반 모드에도 증강 카드 (4명 3장)', st.draw.filter(x => E.CARDS[x].aug).length === 3 && st.deckSize === 57 && cons(st));
ok('선택 중 카드 못 냄', !A(st, st.cur, { t: 'draw' }).ok);
const before = st.phase.offers[0][1];
ok('새로고침', A(st, 0, { t: 'augReroll', idx: 1 }).ok && st.phase.rerolled[0][1]);
ok('같은 칸 새로고침 1회만', !A(st, 0, { t: 'augReroll', idx: 1 }).ok);
ok('새로고침 후 3장 다름', new Set(st.phase.offers[0]).size === 3);
ok('새로고침은 같은 등급 안에서', E.AUGS[st.phase.offers[0][1]].g === st.phase.grades[0][1]);
void before;
for (let i = 0; i < 4; i++) A(st, i, { t: 'augPick', idx: 0 }, 5000);
ok('전원 고르면 단계 종료', !st.phase && st.players.every(p => p.augs.length >= 1 || E.has(p, 'greedy') === false));
ok('선택 시간만큼 게임 시계 보정', st.stats.startAt === 5000);
ok('중복 선택 불가', !A(st, 0, { t: 'augPick', idx: 0 }).ok);
// 시간 초과 자동 선택
st = E.createGame({ augments: true }, [{ name: 'a' }, { name: 'b' }], 3, 0);
E.tick(st, 20000); ok('20초 지나면 자동 선택', !st.phase && st.players.every(p => p.augs.length >= 1));
// 6바퀴 트리거
st = E.createGame({ augments: true }, [{ name: 'a' }, { name: 'b' }, { name: 'c' }], 4, 0);
for (let i = 0; i < 3; i++) A(st, i, { t: 'augPick', idx: 0 });
let guard = 0;
while (!st.phase && !st.over && guard++ < 30) D(st, st.cur);
ok('시작 1번만: 30턴 뒤에도 추가 선택 없음', !st.phase);
// 첫 완주 트리거
st = setup([['H5'], ['D4', 'D5'], ['S4', 'S5'], ['C4', 'C5']], 'H9', [], { augments: true });
st.phase = null; st.augRounds = 1;
P(st, 0, 'H5'); ok('첫 완주 때도 추가 선택 없음', !st.phase);
// 최대 3회
st.phase = null; st.lapTurns = 999; D(st, st.cur); ok('바퀴 수와 무관', !st.phase);
// 등급 확률 40/40/20 (선택지 1,800칸)
{ const cnt = { S: 0, G: 0, P: 0 }; for (let g = 0; g < 100; g++) { const t = E.createGame({ augments: true }, [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }, { name: 'e' }, { name: 'f' }], 1000 + g, 0); for (const k of Object.keys(t.phase.grades)) t.phase.grades[k].forEach(x => cnt[x]++); }
  const n = cnt.S + cnt.G + cnt.P; console.log(`  등급 분포 ${n}칸: 실버 ${(cnt.S / n * 100).toFixed(1)}% 골드 ${(cnt.G / n * 100).toFixed(1)}% 프리즘 ${(cnt.P / n * 100).toFixed(1)}%`);
  ok('등급 분포 40/40/20 근처', Math.abs(cnt.S / n - 0.4) < 0.04 && Math.abs(cnt.G / n - 0.4) < 0.04 && Math.abs(cnt.P / n - 0.2) < 0.04); }
// 욕심쟁이
st = E.createGame({ augments: true, augForce: 'P' }, [{ name: 'a' }, { name: 'b' }], 3, 0);
st.phase.offers[0] = ['greedy', 'bomb', 'crown'];
A(st, 0, { t: 'augPick', idx: 0 });
ok('욕심쟁이: 나머지 2개 획득', E.has(st.players[0], 'bomb') && E.has(st.players[0], 'crown') && !E.has(st.players[0], 'greedy'));

/* ---- 실버 ---- */
st = setup([['C5', 'C6'], ['D4', 'D5']], 'H9', [[], ['armor']], null, { attack: 4, lastAttacker: 0 }); st.cur = 1;
st.discard = [C('H2')]; st.draw = st.draw.filter(x => x !== C('H2')); st.draw.push(C('H9')); st.discard.unshift(st.draw.pop());
D(st, 1); ok('두꺼운 갑옷: 4→3장', H(st, 1) === 5 && cons(st));
st = setup([['H5', 'H6'], ['D4', 'D5'], ['S4', 'S5']], 'H9', [['oc6']]);
P(st, 0, 'H5');
ok('원카드 여유: 1.5초 동안은 남이 못 외침', !A(st, 1, { t: 'callout', target: 0 }, 1000 + 1400).ok);
ok('원카드 여유: 1.5초 지나면 남이 외칠 수 있음 → 기본 벌칙 1장', A(st, 1, { t: 'callout', target: 0 }, 1000 + 1600).ok && H(st, 0) === 2);
st = setup([['H5', 'H6'], ['D4', 'D5'], ['S4', 'S5']], 'H9', [['oc6']], { oneCardRace: false });
P(st, 0, 'H5'); E.tick(st, 1000 + 4000); ok('유예 규칙: 원카드 여유 4초엔 아직 선언 가능', st.players[0].oc.st === 'win');
E.tick(st, 1000 + 6000); ok('유예 규칙: 6초 지나면 지적 가능', st.players[0].oc.st === 'vul');
st = setup([['H5', 'H6'], ['D4', 'D5'], ['S4', 'S5']], 'H9', [['ironface'], ['sharpEye']]);
P(st, 0, 'H5'); A(st, 1, { t: 'callout', target: 0 }, 1100); ok('눈썰미+1, 철판-1 = 1장', H(st, 0) === 2 && cons(st));
st = setup([['H5', 'H6'], ['D4', 'D5'], ['S4', 'S5']], 'H9', [['ironface']]);
P(st, 0, 'H5'); A(st, 1, { t: 'callout', target: 0 }, 1100); ok('철판: 벌칙 1장 → 0장', H(st, 0) === 1 && cons(st));
st = setup([['H7', 'C5', 'C6'], ['D4', 'D5']], 'H9', [['seven']]);
P(st, 0, 'H7', { suit: 'C' }); ok('무늬 마술사: 고르기 생김', st.players[0].choice && st.players[0].choice.n === 1);
ok('무늬 마술사: 1장 버림', A(st, 0, { t: 'choose', cards: [C('C5')] }).ok && H(st, 0) === 1 && st.discard[0] === C('C5') && st.players[0].oc && cons(st));
st = setup([['C5', 'C6'], ['D4']], 'H9', [['relaxed']], { turnSec: 30 });
E.tick(st, 30000 + 1000); ok('느긋함: 30초엔 안 넘어감', st.cur === 0);
E.tick(st, 45000); ok('느긋함: 45초에 자동 뽑기', st.cur === 1);
st = setup([['C5', 'C6'], ['D4']], 'H9', [['pick2']]);
st.draw = st.draw.filter(x => x !== C('H3') && x !== C('S4')); st.draw.push(C('H3')); st.draw.push(C('S4'));
r = D(st, 0, { pick2: true });
ok('골라 뽑기: 낼 수 있는 H3 가짐, 턴 유지', r.ok && st.players[0].hand.includes(C('H3')) && !st.players[0].hand.includes(C('S4')) && st.cur === 0 && st.draw[0] === C('S4') && cons(st));
ok('골라 뽑기 1회 남음', E.augOf(st.players[0], 'pick2').uses === 1);
st = setup([['C5', 'C6'], ['D4']], 'H9', [['swap1']]);
r = U(st, 0, 'swap1', { cards: [C('C5')] }); ok('손패 교환: 버리고 1장, 턴 유지', r.ok && H(st, 0) === 2 && !st.players[0].hand.includes(C('C5')) && st.cur === 0 && cons(st));
st = setup([['H2', 'C6'], ['D4']], 'H9', [['sharp2']]); P(st, 0, 'H2'); ok('날카로운 2: 3장', st.attack === 3);
st = setup([['HA', 'C6'], ['D4']], 'H9', [['sharpA', 'thorns']]); P(st, 0, 'HA'); ok('날카로운 A(+1), 가시는 첫 공격엔 없음: 4장', st.attack === 4);
st = setup([['HA', 'C6'], ['H2', 'D4'], ['C9']], 'H9', [[], ['thorns']]); P(st, 0, 'HA'); P(st, 1, 'H2'); ok('가시: 받아칠 때 +2 (3 + 1 + 2 = 6)', st.attack === 6);
st = setup([['BJ', 'C6'], ['D4']], 'H9', [['jokerPlus']]); P(st, 0, 'BJ'); ok('조커 강화: 5 + 1 = 6장', st.attack === 6);
st = setup([['H2', 'C6'], ['S3', 'D4'], ['C9']], 'H9', [[], ['three']]); P(st, 0, 'H2'); ok('3의 달인: 다른 무늬 3 방어', P(st, 1, 'S3').ok && st.attack === 0);
st = setup([['C5', 'C6'], ['D4']], 'H9', [['firstAid']], null, { attack: 7 }); st.discard = [C('H9'), C('H2')];
U(st, 0, 'firstAid'); ok('응급 처치: 7→3', st.attack === 3 && st.cur === 0);
st = setup([['C5', 'C6'], ['D4']], 'H9', [['scout']]); r = U(st, 0, 'scout'); ok('정찰: 맨 위 비공개 보기', r.ok && r.ev.some(e => e.t === 'peek' && e.priv === 0 && e.cards[0] === st.draw[st.draw.length - 1]));
st = setup([['C5', 'C6', 'C7'], ['D4']], 'H9', [['reshuffle']]); U(st, 0, 'reshuffle'); ok('다시 섞기: 같은 장수', H(st, 0) === 3 && st.cur === 0 && cons(st));
st = setup([['C5', 'C6', 'C7'], ['D4']], 'H9', []); st.players[0].augs = []; st.phase = null;
// 가벼운 손 (즉시)
st = E.createGame({ augments: true, augForce: 'S' }, [{ name: 'a' }, { name: 'b' }], 5, 0);
st.phase.offers[0][0] = 'light'; const h0 = H(st, 0);
A(st, 0, { t: 'augPick', idx: 0 }); ok('가벼운 손: 고르기', st.players[0].choice && st.players[0].choice.kind === 'light');
A(st, 0, { t: 'choose', cards: [st.players[0].hand[0]] }); ok('가벼운 손: 1장 줄어듦', H(st, 0) === h0 - 1 && cons(st));

/* ---- 골드 ---- */
st = setup([['C5', 'C6'], ['D4']], 'H9', [['wildSuit']]);
ok('만능 무늬: C5를 하트로', P(st, 0, 'C5', { asSuit: 'H' }).ok && st.eff.s === 'H' && E.augOf(st.players[0], 'wildSuit').uses === 1);
st = setup([['C5', 'C6'], ['D4', 'D7', 'D8']], 'H9', [['pickpocket']]);
r = U(st, 0, 'pickpocket', { cards: [C('C5')] }); ok('소매치기: 1장 가져오고 1장 줌', r.ok && H(st, 0) === 2 && H(st, 1) === 3 && st.players[1].hand.includes(C('C5')) && cons(st));
ok('소매치기: 본 카드는 나만', r.ev.filter(e => e.t === 'peek').every(e => e.priv === 0));
st = setup([['C5', 'H6'], ['D4'], ['S4'], ['C9']], 'H9', [['whirl']]);
U(st, 0, 'whirl'); P(st, 0, 'H6'); ok('회오리: 방향 반대 + 한 번 더', st.dir === -1 && st.cur === 0);
st = setup([['H2', 'C5'], ['H3', 'D6'], ['C9']], 'H9', [[], ['reflect']]);
P(st, 0, 'H2'); P(st, 1, 'H3'); ok('반사: 공격한 사람 1장', H(st, 0) === 2 && cons(st));
st = setup([['H2', 'C5'], ['D6', 'D7'], ['C9']], 'H9', [[], ['counter']]);
P(st, 0, 'H2'); U(st, 1, 'counter'); ok('반격: 공격자가 받음', st.attack === 0 && H(st, 0) === 3 && st.cur === 1 && cons(st));
st = setup([['H5', 'S5', 'D5', 'C9'], ['D4']], 'H9', [['twins']]);
ok('쌍둥이: 5 세 장', P(st, 0, 'H5', { extra: [C('S5'), C('D5')] }).ok && H(st, 0) === 1 && st.eff.s === 'D' && cons(st));
st = setup([['H5', 'S6', 'C9'], ['D4']], 'H9', [['twins']]); ok('쌍둥이: 다른 숫자 불가', !P(st, 0, 'H5', { extra: [C('S6')] }).ok);
st = setup([['H5', 'S5'], ['D4']], 'H9', []); ok('증강 없이 여러 장 불가', !P(st, 0, 'H5', { extra: [C('S5')] }).ok);
st = setup([['C5', 'C6'], ['D4', 'D5']], 'H9', [['xray']]); r = U(st, 0, 'xray', { target: 1 }); ok('투시: 상대 손패 비공개로', r.ok && r.ev.some(e => e.t === 'peek' && e.priv === 0 && e.cards.length === 2));
st = setup([['HJ', 'C6'], ['D4'], ['S4'], ['C8'], ['D9']], 'H9', [['chain']]); P(st, 0, 'HJ'); ok('사슬: 2명 건너뜀', st.cur === 3);
st = setup([['H5', 'H6'], ['D4', 'D5', 'D6'], ['S4', 'S5']], 'H9', [[], ['dump']]);
P(st, 0, 'H5'); E.tick(st, 4000); A(st, 1, { t: 'callout', target: 0 }, 4100);
ok('떠넘기기: 내 카드 2장 넘김', H(st, 0) === 3 && H(st, 1) === 1 && cons(st));
st = setup([['C5', 'C6'], ['D4']], 'H9', [['cap']], null, { attack: 12 }); st.discard = [C('H9'), C('CJ')];
D(st, 0); ok('상한선: 4장만', H(st, 0) === 6);
st = setup([['C7', 'C6'], ['D4']], 'H9', [['wild7']]); ok('와일드 7', E.canPlay(E.ctxFor(st, 0), C('C7')));
st = setup([['C5', 'H6'], ['H2', 'D4'], ['C9']], 'H9', [['seal']]);
U(st, 0, 'seal'); P(st, 0, 'H6'); ok('봉인: 다음 사람 공격 카드 불가', !E.canPlay(E.ctxFor(st, 1), C('H2')));
D(st, 1); P(st, 2, 'C9') ; ok('봉인: 한 턴 뒤 풀림', !st.seal || st.seal.pid !== 1 || st.seal.turnId !== st.turnId);
st = setup([['C5', 'C6', 'C7'], ['D4']], 'H9', [['share']]);
ok('나눔: 2장 줌', U(st, 0, 'share', { target: 1, cards: [C('C5'), C('C6')] }).ok && H(st, 0) === 1 && H(st, 1) === 3 && cons(st));
st = setup([['C5', 'C6'], ['D4']], 'H9', [['share']]); ok('나눔: 1장은 남겨야', !U(st, 0, 'share', { target: 1, cards: [C('C5'), C('C6')] }).ok);
st = setup([['C5', 'C6'], ['D4']], 'H9', [['snipe']]); U(st, 0, 'snipe', { target: 1 }); ok('저격: 2장', H(st, 1) === 3 && st.cur === 0);
st = setup([['H5'], ['D4', 'D5'], ['S4', 'S5'], ['C4', 'C5']], 'H9', [[], ['magnet']]);
P(st, 0, 'H5'); ok('자석: 완주 시 고르기', st.players[1].choice && st.players[1].choice.kind === 'magnet');
A(st, 1, { t: 'choose', cards: [C('D4')] }); ok('자석: 1장 버림', H(st, 1) === 1 && cons(st));

/* ---- 프리즘 ---- */
st = setup([['C5', 'C6', 'C7'], ['D4'], ['S4', 'S5']], 'H9', [['rotate']]);
U(st, 0, 'rotate'); ok('대이동: 한 칸씩', H(st, 0) === 2 && H(st, 1) === 3 && H(st, 2) === 1 && cons(st));
st = setup([['C5', 'C6', 'C7', 'C8'], ['D4', 'D5'], ['S4', 'S5', 'S6']], 'H9', [['swapFewest']]);
U(st, 0, 'swapFewest'); ok('바꿔치기: 가장 적은 사람과', H(st, 0) === 2 && H(st, 1) === 4 && cons(st));
st = setup([['C5', 'C6', 'C7'], ['D4'], ['S4', 'S5']], 'H9', [['swapFewest']]); ok('바꿔치기: 상대 1장이면 불가', !U(st, 0, 'swapFewest').ok);
st = setup([['C5', 'C6'], ['D4']], 'H9', [['fate']]); U(st, 0, 'fate', { suit: 'C', rank: 5 }); ok('운명 조작', E.canPlay(E.ctxFor(st, 0), C('C6')) && st.cur === 0);
st = setup([['C5'], ['D4']], 'H9', [['undying']], null, { attack: 5 }); st.discard = [C('H9'), C('SA')];
D(st, 0); ok('불사: 원카드 때 공격 무효', H(st, 0) === 1 && st.cur === 1 && E.augOf(st.players[0], 'undying').uses === 0);
st = setup([['C5', 'C6'], ['D4'], ['S4']], 'H9', [['bomb']]); U(st, 0, 'bomb'); ok('대폭발', H(st, 1) === 3 && H(st, 2) === 3 && H(st, 0) === 2 && cons(st));
st = setup([['C5', 'C6', 'C7', 'C8'], ['D4']], 'H9', [['blackhole']]);
ok('블랙홀', U(st, 0, 'blackhole', { cards: [C('C5'), C('C6'), C('C7')] }).ok && H(st, 0) === 1 && cons(st));
st = setup([['H2', 'C5'], ['D6', 'D7'], ['C9'], ['S9']], 'H9', [[], ['mirror']]);
P(st, 0, 'H2'); U(st, 1, 'mirror'); ok('거울: 2배로 다음 사람', st.attack === 4 && st.cur === 2 && H(st, 1) === 2);
st = setup([['H5', 'H6'], ['D4', 'D5'], ['S4', 'S5']], 'H9', [['crown']]);
P(st, 0, 'H5'); A(st, 0, { t: 'declare' }, 1100); ok('왕관: 다른 사람 1장씩', H(st, 1) === 3 && H(st, 2) === 3 && cons(st));
st = setup([['C5', 'C6', 'C7', 'C9', 'D3'], ['D4']], 'C2', [['tidy']]); st.eff = { s: 'C', r: 2, any: false };
ok('정리정돈: 같은 무늬 여러 장', P(st, 0, 'C5', { extra: [C('C6'), C('C9')] }).ok && H(st, 0) === 2 && E.augOf(st.players[0], 'tidy').uses === 0 && cons(st));
st = setup([['H5', 'H8'], ['D4', 'D5'], ['S4', 'S5']], 'H9', [['lastTwo']]);
ok('마지막 한 장: 2장 동시에 끝', P(st, 0, 'H5', { extra: [C('H8')] }).ok && st.players[0].status === 'done');
st = setup([['C5', 'C6'], ['D4']], 'H9', [['copy'], ['bomb']]); U(st, 0, 'copy'); ok('복사', E.has(st.players[0], 'bomb'));
st = setup([['C5', 'C6'], ['D4']], 'H9', [['immune']], null, { attack: 7 }); st.discard = [C('H9'), C('CJ')];
D(st, 0); ok('공격 면역 1번째', H(st, 0) === 2 && E.augOf(st.players[0], 'immune').uses === 1);
st = setup([['C5', 'C6', 'C7', 'C8', 'C9'], ['D4', 'D5', 'D6'], ['S4', 'S5', 'S6', 'S7']], 'H9', [['comeback']], { timeLimit: 1 });
st.stats.startAt = 0; E.tick(st, 60000); ok('역전의 발판: 5장-3=2로 1등', st.over && st.ranks[0] === 0);

/* ---- 즉시 종료 모드: 증강 카드 ---- */
st = E.createGame({ augments: true, endOnFirst: true }, [{ name: 'a' }, { name: 'b' }, { name: 'c' }], 7, 0);
ok('즉시 종료 모드: 증강 카드 3장 섞임', st.draw.filter(x => E.CARDS[x].aug).length === 3 && st.deckSize === 57 && cons(st));
for (let i = 0; i < 3; i++) A(st, i, { t: 'augPick', idx: 0 });
// 맨 위를 증강 카드로
const ai = st.draw.findIndex(x => E.CARDS[x].aug); const ac = st.draw.splice(ai, 1)[0]; st.draw.push(ac);
const cur = st.cur, hc = H(st, cur), ac0 = st.players[cur].augs.length;
r = D(st, cur);
ok('증강 카드: 3택1 제안 + 이어서 한 번 더', r.ok && st.cur === cur && H(st, cur) === hc && st.players[cur].augs.length === ac0 && st.players[cur].augOffers.length === 1 && st.players[cur].augOffers[0].offers.length === 3 && st.removed.includes(ac) && cons(st));
{ const o = st.players[cur].augOffers[0];
  ok('증강 카드 선택지 등급 = 칸 등급', o.offers.every((id, i) => E.AUGS[id].g === o.grades[i]) && new Set(o.offers).size === 3);
  ok('증강 카드에는 새로고침 없음', !A(st, cur, { t: 'augReroll', idx: 0 }).ok);
  const pick = o.offers[1] === 'greedy' ? 0 : 1, want = o.offers[pick];
  ok('증강 카드 고르기', A(st, cur, { t: 'augCardPick', idx: pick }).ok && E.has(st.players[cur], want) && st.players[cur].augOffers.length === 0);
  ok('고를 것 없으면 거부', !A(st, cur, { t: 'augCardPick', idx: 0 }).ok);
  ok('남의 시점엔 선택지 없음', E.viewFor(st, (cur + 1) % 3).augOffer === null); }
// 공격으로 여러 장 받다 증강 카드
st.draw.push(st.draw.splice(st.draw.findIndex(x => E.CARDS[x].aug), 1)[0]);
st.attack = 3; st.discard.push(st.discard.pop()); const hc2 = H(st, st.cur);
const cur2 = st.cur; D(st, cur2); ok('공격 중 증강 카드: 받고 장수는 그대로', H(st, cur2) === hc2 + 3 && cons(st));
ok('공격 중 증강 카드도 3택1 제안 (뽑은 장수만큼 줄 섬)', st.players[cur2].augOffers.length >= 1);
{ const q0 = st.players[cur2].augOffers.length, t0 = st.players[cur2].augOffers[0].dl; const n0 = st.players[cur2].augs.length; E.tick(st, t0 + 1);
  ok('15초 지나면 무작위로 골라짐', st.players[cur2].augOffers.length === q0 - 1 && st.players[cur2].augs.length >= n0 + 1);
  if (q0 > 1) ok('다음 선택지는 이어서 15초', st.players[cur2].augOffers[0].dl === t0 + 1 + 15000); }
ok('즉시 종료 모드: 추가 증강 라운드 없음', !st.phase);
{ const t = E.createGame({ augments: true }, Array.from({ length: 7 }, (_, i) => ({ name: 'p' + i })), 5, 0); ok('7명 일반 모드: 증강 카드 5장', t.draw.filter(x => E.CARDS[x].aug).length === 5 && cons(t)); }
{ const t = E.createGame({ augments: false }, [{ name: 'a' }, { name: 'b' }], 5, 0); ok('증강 끄면 증강 카드 없음', t.deckSize === 54); }

console.log(`[증강 단위] 통과 ${pass}건, 실패 ${failN}건`);

/* ---- 5. 증강 극한 테스트: 모든 증강을 전원에게 ---- */
let ext = 0;
for (const s of [{ n: 4, seed: 61 }, { n: 8, seed: 62 }]) {
  const r = E.simulate(Object.assign({ giveAll: true }, s));
  const bad = !r.over || r.errors.length; if (bad) ext++;
  console.log(`  극한 ${s.n}명: ${r.over ? '완료' : '★미완료'} 턴 ${r.turns}, 가상 ${(r.ms / 60000).toFixed(1)}분, 오류 ${r.errors.length}건 ${r.errors.slice(0, 3).join(' / ')}`);
}
const q = E.simulate({ n: 6, seed: 71, cfg: { endOnFirst: true } });
console.log(`  즉시 종료 모드 6명: ${q.over ? '완료' : '★미완료'} 턴 ${q.turns}, 오류 ${q.errors.length}건`);
if (!q.over || q.errors.length) ext++;
console.log(`[5] 증강 극한 테스트: 실패 ${ext}판`);
process.exit(failN || ext ? 1 : 0);
