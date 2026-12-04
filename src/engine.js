/* ===================== 증강 원카드 — 규칙 엔진 =====================
 * 순수 상태 + 순수 함수. DOM 없음. 방장 권위(host-authoritative) 판정의 기준.
 * 상태(st)는 JSON 직렬화 가능해야 함 (멀티 스냅샷용).
 */
(function (root) {
  'use strict';
  const SUITS = ['S', 'H', 'D', 'C'];
  const SUIT_SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const SUIT_NAME = { S: '스페이드', H: '하트', D: '다이아', C: '클로버' };
  const RANK_LBL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const BJ = 52, CJ = 53, AUGC = 54, AUGC_MAX = 5;
  const CARDS = [];
  for (let i = 0; i < 52; i++) CARDS.push({ id: i, s: SUITS[Math.floor(i / 13)], r: (i % 13) + 1, joker: null });
  CARDS.push({ id: BJ, s: null, r: 0, joker: 'B' });
  CARDS.push({ id: CJ, s: null, r: 0, joker: 'C' });
  for (let i = 0; i < AUGC_MAX; i++) CARDS.push({ id: AUGC + i, s: null, r: -1, joker: null, aug: true });
  // 추가 덱 (v9~): 카드가 모자라면 새 덱을 섞어 넣음. id = 100×k + 원래 id (k = 1~5). 멀티에서도 같은 번호가 되도록 미리 만들어 둠
  const EXTRA_MAX = 5;
  for (let k = 1; k <= EXTRA_MAX; k++) for (let i = 0; i < 54; i++) { const b = CARDS[i]; CARDS[100 * k + i] = { id: 100 * k + i, s: b.s, r: b.r, joker: b.joker, deck: k }; }
  const PERSONA = { aggro: '공격형', safe: '안전형', sly: '눈치형' };

  const DEFAULT_CFG = {
    handSize: 7, handSizeBig: 5, bigThreshold: 7,
    limit: 0,               // 파산 손패 (0 = 파산 없음)
    endOnFirst: false,
    timeLimit: 12,          // 분, 0 = 끔. 시간이 되면 남은 사람은 손패 적은 순
    endAtRemain: 2,         // 남은 사람이 이 수 이하가 되면 종료 (0 = 끔, 시작 인원보다 적을 때만)
    atk2: true, atkA: true, jokers: true, def3: true, J: true, Q: true, K: true, seven: true,
    // 공격 수치 (v11~): 첫 공격은 세게, 받아칠 때는 약하게 — 손패에 카드가 덜 쌓이게
    twoVal: 2, aceVal: 3, spadeAVal: 3, bjVal: 5, cjVal: 5,
    counterWeak: true,      // 받아칠 때는 아래 수치로 (2 / A / 조커)
    twoCounter: 1, aceCounter: 2, jokerCounter: 3,
    counterCross: true,     // 2↔A 교차 받아치기
    jokerOnlyJoker: true,   // 조커 공격은 조커로만 받아치기
    anyAfterJoker: true,    // 조커(공격 처리 후) 위에는 아무 카드
    sevenAnytime: false,    // 7은 무늬/숫자 안 맞아도 낼 수 있음
    finishOnSpecial: true,  // 특수 카드로 끝내기 허용
    extraDeck: true,        // 뽑을 카드가 하나도 없으면 새 덱 추가 (v9~, 최대 5덱)
    autoRecycle: true,      // 버린 더미는 최근 한 바퀴(남은 인원 수)만 남기고 나머지는 매 턴 뽑는 더미로 (v8~)
    oneCardRace: true,      // (v13~) 원카드는 먼저 외치는 사람이 이김: 1장 되는 순간 누구나 누를 수 있음, 남이 먼저 누르면 본인이 벌칙
    oneCardSec: 3, oneCardPenalty: 1, // oneCardSec는 '본인 3초 유예' 규칙(oneCardRace 끔)일 때만
    turnSec: 30,            // 사람 턴 제한(0 = 끔)
    augments: true,         // 증강 사용
    augPickSec: 20,         // 증강 선택 제한 시간
    augLaps: 6,             // (augMax>1일 때) 몇 바퀴마다 증강
    augMax: 1,              // 한 판 증강 선택 횟수 — 기본: 시작 때 1번만 (v4~)
    augCards: true,         // 덱에 증강 카드 섞기 (v4~ 모든 모드)
    augForce: null,         // 테스트용: 'S' | 'G' | 'P' 등급 고정
    augChance: [0.4, 0.4, 0.2], // 실버/골드/프리즘 — 선택지 칸마다 따로, 증강 카드도 같은 확률
  };

  /* ---------- 증강 카탈로그 ---------- */
  // kind: active(횟수제) / passive / instant. uses: 액티브 횟수, puses: 횟수 제한 패시브. big: 큰 스플래시. v: AI 선호도
  const AUGS = {
    // 실버
    light: { g: 'S', name: '가벼운 손', kind: 'instant', desc: '손패 1장을 골라 버린다', v: 5 },
    armor: { g: 'S', name: '두꺼운 갑옷', kind: 'passive', desc: '공격을 받을 때 1장 덜 받는다 (최소 1장)', v: 6, small: true },
    oc6: { g: 'S', name: '원카드 여유', kind: 'passive', desc: '내가 원카드가 되면 1.5초 동안은 나만 외칠 수 있다 (유예 규칙일 땐 3초 → 6초)', v: 3 },
    sharpEye: { g: 'S', name: '눈썰미', kind: 'passive', desc: '내 원카드 공격이 성공하면 벌칙 +1장', v: 3, small: true },
    ironface: { g: 'S', name: '철판', kind: 'passive', desc: '원카드 공격을 당하면 벌칙 1장 덜 받는다 (0장까지)', v: 3, small: true },
    seven: { g: 'S', name: '무늬 마술사', kind: 'passive', desc: '7을 낼 때 손패 1장을 골라 같이 버린다', v: 5, small: true },
    relaxed: { g: 'S', name: '느긋함', kind: 'passive', desc: '내 턴 제한 +15초', v: 1 },
    pick2: { g: 'S', name: '골라 뽑기', kind: 'active', uses: 2, desc: '1장 뽑을 때 2장을 보고 좋은 쪽을 가진다. 낼 수 있는 카드면 이어서 낸다', v: 5 },
    swap1: { g: 'S', name: '손패 교환', kind: 'active', uses: 2, desc: '손패 1장을 버리고 1장 뽑는다 (턴 유지)', v: 4, need: 'cards1' },
    sharp2: { g: 'S', name: '날카로운 2', kind: 'passive', desc: '내가 낸 2 공격 +1장', v: 4, small: true },
    sharpA: { g: 'S', name: '날카로운 A', kind: 'passive', desc: '내가 낸 A 공격 +1장', v: 4, small: true },
    jokerPlus: { g: 'S', name: '조커 강화', kind: 'passive', desc: '내가 낸 조커 공격 +1장', v: 3, small: true },
    three: { g: 'S', name: '3의 달인', kind: 'passive', desc: '3으로 무늬 상관없이 2 공격을 막는다', v: 4, small: true },
    firstAid: { g: 'S', name: '응급 처치', kind: 'active', uses: 1, desc: '받을 공격 장수를 절반으로 (내림, 최소 1장)', v: 5 },
    scout: { g: 'S', name: '정찰', kind: 'active', uses: 2, desc: '뽑는 더미 맨 위 1장을 몰래 본다', v: 1 },
    reshuffle: { g: 'S', name: '다시 섞기', kind: 'active', uses: 1, desc: '내 손패를 전부 더미에 섞고 같은 장수를 다시 받는다 (턴 유지)', v: 3 },
    // 골드
    wildSuit: { g: 'G', name: '만능 무늬', kind: 'active', uses: 2, desc: '손패 1장을 원하는 무늬로 바꿔 낸다', v: 7, need: 'wild' },
    pickpocket: { g: 'G', name: '소매치기', kind: 'active', uses: 1, desc: '다음 사람 손패 중 무작위 3장을 보고 제일 좋은 1장을 가져온다. 대신 내 카드 1장을 준다', v: 5, need: 'cards1' },
    thorns: { g: 'G', name: '가시', kind: 'passive', desc: '받아칠 때 공격 +2장 (첫 공격엔 없음)', v: 6, small: true },
    whirl: { g: 'G', name: '회오리', kind: 'active', uses: 1, desc: '방향을 반대로 돌리고, 이번 턴이 끝나면 한 번 더', v: 6 },
    reflect: { g: 'G', name: '반사', kind: 'passive', desc: '3으로 막으면 공격한 사람이 1장 받는다', v: 3, small: true },
    counter: { g: 'G', name: '반격', kind: 'active', uses: 1, desc: '받을 누적 공격을 마지막으로 공격한 사람에게 그대로 돌려준다', v: 7 },
    twins: { g: 'G', name: '쌍둥이', kind: 'passive', desc: '같은 숫자 카드를 여러 장 한 번에 낼 수 있다', v: 7, small: true, multi: 'rank' },
    xray: { g: 'G', name: '투시', kind: 'active', uses: 2, desc: '고른 한 명의 손패를 전부 5초 동안 본다', v: 2, need: 'target' },
    chain: { g: 'G', name: '사슬', kind: 'passive', desc: 'J가 2명을 건너뛴다', v: 4, small: true },
    dump: { g: 'G', name: '떠넘기기', kind: 'passive', desc: '원카드 공격에 성공하면 벌칙 대신 내 손패 2장을 넘긴다', v: 4 },
    cap: { g: 'G', name: '상한선', kind: 'passive', desc: '공격은 최대 4장까지만 받는다', v: 6, small: true },
    wild7: { g: 'G', name: '와일드 7', kind: 'passive', desc: '7을 아무 카드 위에나 낼 수 있다 (공격 중 제외)', v: 6 },
    seal: { g: 'G', name: '봉인', kind: 'active', uses: 1, desc: '다음 사람은 다음 턴에 공격 카드를 못 낸다', v: 4 },
    share: { g: 'G', name: '나눔', kind: 'active', uses: 1, desc: '내 손패 2장을 골라 원하는 사람에게 준다 (1장은 남겨야 함)', v: 7, need: 'target+cards2' },
    snipe: { g: 'G', name: '저격', kind: 'active', uses: 1, desc: '원하는 사람에게 2장을 뽑게 한다 (턴 유지)', v: 6, need: 'target' },
    magnet: { g: 'G', name: '자석', kind: 'passive', desc: '누가 손패를 다 털 때마다 나는 1장을 골라 버린다', v: 5 },
    // 프리즘
    rotate: { g: 'P', name: '대이동', kind: 'active', uses: 1, desc: '모든 사람 손패를 진행 방향으로 한 칸씩 넘긴다', v: 6, big: true },
    swapFewest: { g: 'P', name: '바꿔치기', kind: 'active', uses: 1, desc: '내 손패와 가장 적은 사람 손패를 바꾼다 (상대가 1장이면 못 씀)', v: 8 },
    greedy: { g: 'P', name: '욕심쟁이', kind: 'instant', desc: '이번 선택에서 나머지 증강 2개를 모두 얻는다', v: 8 },
    fate: { g: 'P', name: '운명 조작', kind: 'active', uses: 1, desc: '버린 더미 맨 위를 원하는 무늬·숫자로 바꾼다', v: 6, need: 'suitRank' },
    undying: { g: 'P', name: '불사', kind: 'passive', puses: 1, desc: '원카드 상태에서 공격받으면 1번 무효', v: 5 },
    bomb: { g: 'P', name: '대폭발', kind: 'active', uses: 1, desc: '나를 뺀 모두 2장씩 받는다', v: 7 },
    blackhole: { g: 'P', name: '블랙홀', kind: 'active', uses: 1, desc: '손패 3장을 골라 뽑는 더미에 넣고 섞는다 (1장은 남겨야 함)', v: 8, need: 'cards3' },
    mirror: { g: 'P', name: '거울', kind: 'active', uses: 1, desc: '받을 누적 공격을 2배로 키워 다음 사람에게 넘긴다', v: 7 },
    crown: { g: 'P', name: '왕관', kind: 'passive', desc: '내가 원카드를 선언하면 다른 사람 모두 1장씩 받는다', v: 5 },
    tidy: { g: 'P', name: '정리정돈', kind: 'active', uses: 1, desc: '같은 무늬 카드를 원하는 만큼 한 번에 낸다 (공격 중 제외)', v: 7, multi: 'suit' },
    lastTwo: { g: 'P', name: '마지막 한 장', kind: 'passive', desc: '손패 2장이 무늬나 숫자가 같으면 2장 동시에 내고 끝낼 수 있다', v: 4, multi: 'last' },
    copy: { g: 'P', name: '복사', kind: 'active', uses: 1, desc: '다른 사람 증강 1개를 무작위로 복사한다', v: 5 },
    immune: { g: 'P', name: '공격 면역', kind: 'passive', puses: 2, desc: '받을 공격을 무효로 한다 (한 판 2번)', v: 7 },
    comeback: { g: 'P', name: '역전의 발판', kind: 'passive', desc: '시간·인원 종료로 순위를 정할 때 손패를 3장 적게 계산', v: 3 }
  };
  const AUG_POOL = { S: [], G: [], P: [] };
  Object.keys(AUGS).forEach(k => { AUGS[k].id = k; AUG_POOL[AUGS[k].g].push(k); });
  const GRADE_NAME = { S: '실버', G: '골드', P: '프리즘' };

  function cardName(id) {
    const c = CARDS[id];
    if (!c) return '?';
    if (c.aug) return '증강 카드';
    if (c.joker) return c.joker === 'B' ? '흑백 조커' : '컬러 조커';
    return SUIT_SYM[c.s] + RANK_LBL[c.r];
  }

  /* ---------- 시드 난수 (상태에 저장 → 직렬화 가능) ---------- */
  function rand(st) {
    let t = (st.rs = (st.rs + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function shuffle(st, arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rand(st) * (i + 1));
      const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }
  function makeRng(seed) { const o = { rs: seed | 0 }; return () => rand(o); }

  /* ---------- 증강 보유 ---------- */
  function augOf(p, id) { return p && p.augs ? p.augs.find(a => a.id === id) : null; }
  function has(p, id) { return !!augOf(p, id); }
  function augAvail(p, id) { const a = augOf(p, id); return !!a && a.uses > 0; }

  /* ---------- 카드 성질 ---------- */
  function isAttack(cfg, c) {
    if (!c || c.aug) return false;
    if (c.joker) return true;
    if (c.r === 2) return !!cfg.atk2;
    if (c.r === 1) return !!cfg.atkA;
    return false;
  }
  // counter: 이미 쌓인 공격 위에 얹는(받아치는) 경우
  function attackVal(cfg, c, counter) {
    if (counter && cfg.counterWeak) {
      if (c.joker) return cfg.jokerCounter;
      if (c.r === 2) return cfg.twoCounter;
      if (c.r === 1) return cfg.aceCounter;
      return 0;
    }
    if (c.joker) return c.joker === 'B' ? cfg.bjVal : cfg.cjVal;
    if (c.r === 2) return cfg.twoVal;
    if (c.r === 1) return c.s === 'S' ? cfg.spadeAVal : cfg.aceVal;
    return 0;
  }
  function attackValP(cfg, p, c, counter) {
    let v = attackVal(cfg, c, counter);
    if (c.joker && has(p, 'jokerPlus')) v += 1;
    if (!c.joker && c.r === 2 && has(p, 'sharp2')) v += 1;
    if (!c.joker && c.r === 1 && has(p, 'sharpA')) v += 1;
    if (counter && has(p, 'thorns')) v += 2;
    return v;
  }
  function isSpecial(cfg, c) {
    if (c.joker || isAttack(cfg, c)) return true;
    if (c.r === 3 && cfg.def3) return true;
    if (c.r === 11 && cfg.J) return true;
    if (c.r === 12 && cfg.Q) return true;
    if (c.r === 13 && cfg.K) return true;
    if (c.r === 7 && cfg.seven) return true;
    return false;
  }
  function isDefense(cfg, c, top, anySuit3) {
    return !!cfg.def3 && !c.joker && c.r === 3 && !top.joker && top.r === 2 && (anySuit3 || c.s === top.s);
  }

  /* ctx = {cfg, top, eff, attack, handLen, mods} : 공개 정보 + 내 증강만으로 판정 (AI도 같은 함수 사용)
   * virt: 만능 무늬처럼 다른 무늬로 취급할 때의 가상 카드 */
  function canPlay(ctx, cid, virt) {
    const cfg = ctx.cfg, c = virt || CARDS[cid], top = CARDS[ctx.top], m = ctx.mods || {};
    if (!c || !top || c.aug) return false;
    if (!cfg.finishOnSpecial && ctx.handLen === 1 && isSpecial(cfg, c)) return false;
    if (ctx.attack > 0) {
      if (isDefense(cfg, c, top, m.three)) return true;
      if (!isAttack(cfg, c) || m.sealed) return false;
      if (top.joker) return cfg.jokerOnlyJoker ? !!c.joker : true;
      if (c.joker) return true;
      if (!cfg.counterCross && c.r !== top.r) return false;
      return c.s === top.s || c.r === top.r;
    }
    if (m.sealed && isAttack(cfg, c)) return false;
    if (c.joker) return true;
    const e = ctx.eff;
    if (e.any) return true;
    if (c.r === 7 && cfg.seven && (cfg.sevenAnytime || m.wild7)) return true;
    return c.s === e.s || c.r === e.r;
  }
  function modsFor(st, p) {
    return { three: has(p, 'three'), wild7: has(p, 'wild7'), sealed: !!(st.seal && st.seal.pid === p.id && st.seal.turnId === st.turnId) };
  }
  function ctxFor(st, pid) {
    const p = st.players[pid];
    return { cfg: st.cfg, top: st.discard[st.discard.length - 1], eff: st.eff, attack: st.attack, handLen: p.hand.length, mods: modsFor(st, p) };
  }
  function legalCards(st, pid) {
    const p = st.players[pid];
    if (!p || st.over || st.phase || st.cur !== pid || p.status !== 'playing') return [];
    const ctx = ctxFor(st, pid);
    return p.hand.filter(id => canPlay(ctx, id));
  }
  /* 여러 장 내기: 첫 카드와 함께 낼 수 있는 카드인지 */
  function multiOk(p, card, extra, attack, useTidy) {
    if (!extra.length) return true;
    const c = CARDS[card];
    const all = [card].concat(extra);
    if (new Set(all).size !== all.length) return false;
    const ex = extra.map(x => CARDS[x]);
    const sameRank = ex.every(d => (c.joker && d.joker) || (!c.joker && !d.joker && d.r === c.r));
    if (has(p, 'twins') && sameRank) return 'twins';
    if (useTidy && augAvail(p, 'tidy') && attack === 0 && !c.joker && ex.every(d => !d.joker && d.s === c.s)) return 'tidy';
    if (has(p, 'lastTwo') && p.hand.length === 2 && extra.length === 1) {
      const d = ex[0];
      if ((c.joker && d.joker) || (!c.joker && !d.joker && (d.s === c.s || d.r === c.r))) return 'lastTwo';
    }
    return false;
  }

  /* ---------- 진행 ---------- */
  function activeCount(st) { return st.players.filter(p => p.status === 'playing').length; }
  function nextIdx(st, from, steps) {
    const n = st.players.length;
    let i = from;
    if (activeCount(st) === 0) return from;
    for (let s = 0; s < steps; s++) {
      let g = 0;
      do { i = (i + st.dir + n) % n; g++; } while (st.players[i].status !== 'playing' && g <= n);
    }
    return i;
  }
  // 버린 더미 자동 회수: 최근 한 바퀴만 남기고 오래된 카드는 섞어서 뽑는 더미 아래로
  function recycle(st, ev) {
    if (!st.cfg.autoRecycle) return;
    const keep = Math.max(1, activeCount(st));
    if (st.discard.length <= keep) return;
    const old = st.discard.splice(0, st.discard.length - keep);
    shuffle(st, old);
    st.draw = old.concat(st.draw);
    ev.push({ t: 'recycle', n: old.length });
  }
  function beginTurn(st, idx, now, ev) {
    recycle(st, ev);
    st.cur = idx; st.turnId++; st.turnStart = now; st.stats.turns++; st.lapTurns++;
    if (st.seal && st.seal.pid === idx && st.seal.turnId == null) st.seal.turnId = st.turnId;
    else if (st.seal && st.seal.turnId != null && st.seal.turnId !== st.turnId) st.seal = null;
    ev.push({ t: 'turn', pid: idx, turnId: st.turnId });
  }
  function turnSecFor(st, p) { return st.cfg.turnSec + (has(p, 'relaxed') ? 15 : 0); }
  // 남이 원카드 공격(먼저 외치기)을 할 수 있는 상태인가
  function callable(st, tg, now) {
    if (!tg || !tg.oc || tg.status !== 'playing') return false;
    if (tg.oc.st === 'vul') return true;
    return !!st.cfg.oneCardRace && tg.oc.st === 'win' && now >= (tg.oc.grace || 0);
  }
  function ocSecFor(st, p) { return has(p, 'oc6') ? 6 : st.cfg.oneCardSec; }

  function createGame(cfgIn, specs, seed, now) {
    const cfg = Object.assign({}, DEFAULT_CFG, cfgIn || {});
    const st = {
      v: 2, cfg, rs: (seed | 0) || 1, players: [], draw: [], discard: [], removed: [], cur: 0, dir: 1, attack: 0,
      eff: { s: null, r: null, any: false }, turnId: 0, turnStart: now || 0, over: false, ranks: [], bankruptOrder: [],
      stats: { maxAttack: 0, maxAttackBy: -1, turns: 0, plays: 0, draws: 0, callouts: 0, startAt: now || 0, endAt: 0, augUses: {} },
      idle: 0, deckSize: 0, extraDecks: 0, seq: 0, ver: 0, stalemate: false,
      phase: null, augRounds: 0, lapTurns: 0, firstDone: false, lastAttacker: -1, seal: null
    };
    const deck = [];
    for (let i = 0; i < 52; i++) deck.push(i);
    if (cfg.jokers) deck.push(BJ, CJ);
    specs.forEach((s, i) => st.players.push({
      id: i, name: s.name, isAI: !!s.isAI, persona: s.persona || 'safe', color: s.color || '#888',
      hand: [], status: 'playing', oc: null, place: 0, played: 0, augs: [], choice: null, extra: false, known: null, augOffers: [],
      drawn: 0, recvAtk: 0, dealtAtk: 0, maxHand: 0, augCards: 0, called: 0, augUsed: 0
    }));
    shuffle(st, deck);
    const hs = specs.length >= cfg.bigThreshold ? cfg.handSizeBig : cfg.handSize;
    for (let k = 0; k < hs; k++) for (const p of st.players) p.hand.push(deck.pop());
    // 첫 카드: 특수 카드면 다시 섞고 뒤집기
    for (let guard = 0; guard < 500; guard++) {
      const id = deck.pop(); const c = CARDS[id];
      if (!c.joker && [4, 5, 6, 8, 9, 10].indexOf(c.r) >= 0) { st.discard.push(id); st.eff = { s: c.s, r: c.r, any: false }; break; }
      deck.push(id); shuffle(st, deck);
    }
    if (!st.discard.length) { const id = deck.pop(); st.discard.push(id); const c = CARDS[id]; st.eff = { s: c.s, r: c.r, any: !!c.joker }; }
    // 증강 카드를 남은 더미에 섞음 (v4~ 모든 모드)
    if (cfg.augments && cfg.augCards) {
      const n = specs.length <= 5 ? 3 : 5;
      for (let i = 0; i < n; i++) deck.push(AUGC + i);
      shuffle(st, deck);
    }
    st.draw = deck;
    st.deckSize = st.draw.length + st.discard.length + st.players.reduce((s, p) => s + p.hand.length, 0);
    st.cur = Math.floor(rand(st) * st.players.length);
    st.turnId = 1; st.stats.turns = 1;
    if (cfg.augments) startPhase(st, now || 0, []);
    return st;
  }

  /* ---------- 증강 라운드 ---------- */
  // 등급: 사람마다, 칸마다 따로 굴림 (v4~)
  function rollGrade(st) {
    if (st.cfg.augForce) return st.cfg.augForce;
    const r = rand(st), c = st.cfg.augChance;
    return r < c[0] ? 'S' : r < c[0] + c[1] ? 'G' : 'P';
  }
  function rollAug(st, p, grade, exclude) {
    const pool = AUG_POOL[grade].filter(id => !has(p, id) && exclude.indexOf(id) < 0);
    if (!pool.length) return AUG_POOL[grade][Math.floor(rand(st) * AUG_POOL[grade].length)];
    return pool[Math.floor(rand(st) * pool.length)];
  }
  function startPhase(st, now, ev) {
    st.augRounds++;
    const ph = { no: st.augRounds, offers: {}, grades: {}, rerolled: {}, done: {}, dl: now + st.cfg.augPickSec * 1000, start: now };
    for (const p of st.players) {
      if (p.status !== 'playing') continue;
      const offs = [], gs = [];
      for (let i = 0; i < 3; i++) { const g = rollGrade(st); gs.push(g); offs.push(rollAug(st, p, g, offs)); }
      ph.offers[p.id] = offs; ph.grades[p.id] = gs; ph.rerolled[p.id] = [false, false, false]; ph.done[p.id] = false;
    }
    st.phase = ph; st.lapTurns = 0;
    ev.push({ t: 'augPhase', no: ph.no });
  }
  function endPhase(st, now, ev) {
    const dur = Math.max(0, now - st.phase.start);
    st.stats.startAt += dur; st.turnStart = now;
    for (const p of st.players) { if (p.oc && p.oc.st === 'win') p.oc.dl += dur; if (p.choice) p.choice.dl += dur; if (p.augOffers && p.augOffers[0]) p.augOffers[0].dl += dur; }
    st.phase = null; st.ver++;
    ev.push({ t: 'augPhaseEnd' });
  }
  function grantAug(st, p, id, ev, now, src) {
    const A = AUGS[id];
    if (id === 'greedy') return; // 선택 단계에서 처리
    const ex = augOf(p, id);
    if (ex) { if (A.uses) ex.uses += A.uses; if (A.puses) ex.uses += A.puses; }
    else p.augs.push({ id, uses: A.uses || A.puses || 0 });
    ev.push({ t: 'augGain', pid: p.id, id, src: src || 'pick' });
    if (id === 'light') giveChoice(st, p, 1, 'light', now);
  }
  function checkAugTrigger(st, now, ev) {
    const cfg = st.cfg;
    if (!cfg.augments || cfg.endOnFirst || st.over || st.phase || st.augRounds >= cfg.augMax) return;
    let fire = false;
    if (!st.firstDone && st.ranks.length >= 1) { st.firstDone = true; fire = true; }
    else if (st.lapTurns >= cfg.augLaps * Math.max(2, activeCount(st))) fire = true;
    if (fire) startPhase(st, now, ev);
  }
  function augCardGrade(st) { return rollGrade(st); }

  /* ---------- 카드 이동 ---------- */
  function addDeck(st, ev) {
    if (!st.cfg.extraDeck || (st.extraDecks || 0) >= EXTRA_MAX) return false;
    const k = st.extraDecks = (st.extraDecks || 0) + 1;
    const ids = [];
    for (let i = 0; i < 52; i++) ids.push(100 * k + i);
    if (st.cfg.jokers) ids.push(100 * k + BJ, 100 * k + CJ);
    shuffle(st, ids);
    st.draw = ids.concat(st.draw);
    st.deckSize += ids.length;
    ev.push({ t: 'newDeck', n: ids.length, k });
    return true;
  }
  function reshuffleIfNeeded(st, ev) {
    if (st.draw.length) return true;
    if (st.discard.length > 1) {
      const top = st.discard.pop();
      const rest = st.discard;
      st.discard = [top];
      shuffle(st, rest);
      st.draw = rest;
      ev.push({ t: 'reshuffle', n: rest.length });
      return true;
    }
    return addDeck(st, ev);
  }
  /* n장 뽑기. 증강 카드는 장수에 안 들어감 (공개 후 게임에서 제거, 랜덤 증강 지급).
   * stopOnAug: 일반 1장 뽑기에서 증강 카드가 나오면 거기서 멈춤 → 이어서 한 번 더 */
  function drawCards(st, p, n, ev, now, stopOnAug) {
    const got = []; let augHit = 0;
    let guard = 0;
    while (got.length < n && guard++ < 200) {
      if (!reshuffleIfNeeded(st, ev)) break;
      const id = st.draw.pop();
      if (CARDS[id].aug) {
        st.removed.push(id); augHit++;
        ev.push({ t: 'augCard', pid: p.id, card: id });
        offerAug(st, p, now, ev);
        if (stopOnAug) break;
        continue;
      }
      p.hand.push(id); got.push(id);
    }
    p.drawn = (p.drawn || 0) + got.length; if (p.hand.length > (p.maxHand || 0)) p.maxHand = p.hand.length;
    if (augHit) p.augCards = (p.augCards || 0) + augHit;
    return { got, augHit };
  }
  /* 증강 카드: 뽑은 사람만 새로고침 없는 3택1 (판은 안 멈춤, 15초 지나면 무작위) */
  const OFFER_SEC = 15;
  function offerAug(st, p, now, ev) {
    const offers = [], grades = [];
    for (let i = 0; i < 3; i++) { const g = augCardGrade(st); grades.push(g); offers.push(rollAug(st, p, g, offers)); }
    p.augOffers = p.augOffers || [];
    p.augOffers.push({ id: ++st.seq, offers, grades, dl: p.augOffers.length ? 0 : now + OFFER_SEC * 1000 });
    ev.push({ t: 'augOffer', pid: p.id });
  }
  function pickOffer(st, p, idx, now, ev) {
    const o = p.augOffers[0];
    const id = o.offers[idx];
    p.augOffers.shift();
    if (p.augOffers.length) p.augOffers[0].dl = now + OFFER_SEC * 1000;
    if (id === 'greedy') {
      ev.push({ t: 'augGain', pid: p.id, id: 'greedy', src: 'card' });
      st.stats.augUses.greedy = (st.stats.augUses.greedy || 0) + 1;
      o.offers.forEach((x, k) => { if (k !== idx) grantAug(st, p, x, ev, now, 'greedy'); });
    } else grantAug(st, p, id, ev, now, 'card');
  }
  function toDiscardBottom(st, ids) { for (const id of ids) st.discard.unshift(id); }
  function removeFromHand(p, ids) {
    for (const id of ids) { const i = p.hand.indexOf(id); if (i >= 0) p.hand.splice(i, 1); }
  }
  function giveChoice(st, p, n, kind, now) {
    if (p.status !== 'playing' || p.hand.length < 1) return;
    if (p.choice) { p.choice.n += n; return; }
    p.choice = { kind, n: Math.min(n, p.hand.length), dl: now + 15000, id: ++st.seq };
  }

  /* 손패가 바뀐 뒤 공통 처리: 원카드 창, 완주, 종료 */
  function settleHand(st, p, ev, now, opts) {
    opts = opts || {};
    if (p.status !== 'playing') return;
    if (p.hand.length === 0) {
      p.choice = null;
      finishPlayer(st, p, ev, now);
      return;
    }
    if (p.hand.length === 1) {
      if (!p.oc) {
        p.oc = st.cfg.oneCardRace ? { st: 'win', dl: 0, grace: has(p, 'oc6') ? now + 1500 : now, id: ++st.seq } : { st: 'win', dl: now + ocSecFor(st, p) * 1000, grace: 0, id: ++st.seq };
        ev.push({ t: 'oneWindow', pid: p.id });
      }
    } else p.oc = null;
    if (p.choice && p.choice.n > p.hand.length) p.choice.n = p.hand.length;
    if (st.cfg.limit > 0 && p.hand.length >= st.cfg.limit) bankrupt(st, p, ev);
  }

  function finishPlayer(st, p, ev, now) {
    p.status = 'done'; p.oc = null; p.choice = null;
    st.ranks.push(p.id); p.place = st.ranks.length;
    ev.push({ t: 'finish', pid: p.id, place: p.place });
    for (const q of st.players) if (q.id !== p.id && q.status === 'playing' && has(q, 'magnet') && q.hand.length > 0) {
      ev.push({ t: 'augFx', pid: q.id, id: 'magnet' }); giveChoice(st, q, 1, 'magnet', now || 0);
    }
  }
  function bankrupt(st, p, ev) {
    p.status = 'bankrupt'; p.oc = null; p.choice = null;
    const cards = p.hand.splice(0);
    shuffle(st, cards);
    st.draw = cards.concat(st.draw); // 뽑는 더미 아래(배열 앞쪽)에 넣기
    st.bankruptOrder.push(p.id);
    ev.push({ t: 'bankrupt', pid: p.id, n: cards.length });
  }
  function finalize(st, ev, now, reason) {
    const score = p => p.hand.length - (has(p, 'comeback') && reason !== 'normal' ? 3 : 0);
    const rest = st.players.filter(p => p.status === 'playing')
      .sort((a, b) => score(a) - score(b) || a.id - b.id);
    for (const p of rest) { st.ranks.push(p.id); p.place = st.ranks.length; p.choice = null; }
    for (let i = st.bankruptOrder.length - 1; i >= 0; i--) {
      const p = st.players[st.bankruptOrder[i]]; st.ranks.push(p.id); p.place = st.ranks.length;
    }
    st.over = true; st.phase = null; st.stats.endAt = now || 0;
    ev.push({ t: 'gameOver', ranks: st.ranks.slice(), reason });
  }
  function checkOver(st, ev, now) {
    if (st.over) return true;
    const act = activeCount(st);
    if (act <= 1 || (st.cfg.endOnFirst && st.ranks.length >= 1)) { finalize(st, ev, now, 'normal'); return true; }
    const er = st.cfg.endAtRemain;
    if (er > 0 && act <= er && st.players.length > er) { finalize(st, ev, now, 'remain'); return true; }
    return false;
  }
  /* 현재 차례인 사람이 탈락/완주한 경우 다음으로 */
  function fixTurn(st, ev, now) {
    if (st.over) return;
    if (st.players[st.cur].status !== 'playing') beginTurn(st, nextIdx(st, st.cur, 1), now, ev);
  }

  function fail(err) { return { ok: false, err, ev: [] }; }
  function useAug(st, p, id, ev, extra) {
    const A = augOf(p, id); if (A && A.uses > 0) A.uses--;
    st.stats.augUses[id] = (st.stats.augUses[id] || 0) + 1;
    p.augUsed = (p.augUsed || 0) + 1;
    ev.push(Object.assign({ t: 'augUse', pid: p.id, id }, extra || {}));
  }
  function fx(st, p, id, ev, extra) {
    st.stats.augUses[id] = (st.stats.augUses[id] || 0) + 1;
    ev.push(Object.assign({ t: 'augFx', pid: p.id, id }, extra || {}));
  }

  /* 공격을 받아야 할 때 실제 장수 (면역/불사/상한/갑옷) */
  function attackIntake(st, p, ev) {
    let n = st.attack;
    if (p.hand.length === 1 && augAvail(p, 'undying')) { useAug(st, p, 'undying', ev); return 0; }
    if (augAvail(p, 'immune')) { useAug(st, p, 'immune', ev); return 0; }
    if (has(p, 'cap') && n > 4) { n = 4; fx(st, p, 'cap', ev); }
    if (has(p, 'armor')) { n = Math.max(1, n - 1); fx(st, p, 'armor', ev); }
    return n;
  }

  /* 턴 끝: 다음 사람 또는 (K/회오리) 한 번 더 */
  function endTurn(st, p, ev, now, steps, again) {
    if (checkOver(st, ev, now)) return;
    if (p.status === 'playing' && p.extra && !again) { p.extra = false; again = true; fx(st, p, 'whirl', ev); }
    if (again && p.status === 'playing') { ev.push({ t: 'again', pid: p.id }); beginTurn(st, p.id, now, ev); }
    else beginTurn(st, nextIdx(st, p.id, steps), now, ev);
  }

  /* ---------- 액션 처리 (모든 요청을 규칙으로 다시 검사) ---------- */
  function act(st, pid, a, now) {
    const r = act0(st, pid, a, now);
    if (r.ok) {
      st.ver++;
      if (!st.over) checkAugTrigger(st, now, r.ev);
    }
    return r;
  }
  function act0(st, pid, a, now) {
    const ev = [];
    if (st.over) return fail('게임이 끝났습니다');
    const p = st.players[pid];
    if (!p || !a) return fail('잘못된 요청');
    const cfg = st.cfg;
    const myTurn = st.cur === pid && p.status === 'playing';
    if (st.phase && ['augPick', 'augReroll', 'choose', 'declare', 'augCardPick'].indexOf(a.t) < 0) return fail('증강을 고르는 중입니다');
    switch (a.t) {
      case 'play': {
        if (!myTurn) return fail('차례가 아닙니다');
        const extra = Array.isArray(a.extra) ? a.extra : [];
        if (p.hand.indexOf(a.card) < 0 || extra.some(x => p.hand.indexOf(x) < 0)) return fail('손패에 없는 카드');
        const c0 = CARDS[a.card];
        let virt = null;
        if (a.asSuit) {
          if (!augAvail(p, 'wildSuit')) return fail('만능 무늬가 없습니다');
          if (c0.joker || SUITS.indexOf(a.asSuit) < 0 || extra.length) return fail('바꿀 수 없는 카드');
          virt = { id: c0.id, s: a.asSuit, r: c0.r, joker: null };
        }
        const ctx = ctxFor(st, pid);
        if (!canPlay(ctx, a.card, virt)) return fail('낼 수 없는 카드');
        let multi = false;
        if (extra.length) {
          multi = multiOk(p, a.card, extra, st.attack, true);
          if (!multi) return fail('같이 낼 수 없는 카드');
          if (!cfg.finishOnSpecial && extra.length + 1 === p.hand.length && [a.card].concat(extra).some(x => isSpecial(cfg, CARDS[x]))) return fail('특수 카드로 끝낼 수 없습니다');
        }
        if (virt) useAug(st, p, 'wildSuit', ev, { suit: a.asSuit });
        if (multi === 'tidy') useAug(st, p, 'tidy', ev, { n: extra.length + 1 });
        else if (multi) fx(st, p, multi, ev, { n: extra.length + 1 });
        const all = [a.card].concat(extra);
        let skip = 0, again = false, sevenPlayed = false;
        let last = null;
        for (const cid of all) {
          const c = cid === a.card && virt ? virt : CARDS[cid];
          const realC = CARDS[cid];
          removeFromHand(p, [cid]); st.discard.push(cid); st.idle = 0; st.stats.plays++; p.played++;
          let suit = null;
          if (!realC.joker && realC.r === 7 && cfg.seven) { suit = SUITS.indexOf(a.suit) >= 0 ? a.suit : c.s; sevenPlayed = true; }
          ev.push({ t: 'play', pid, card: cid, suit: cid === all[all.length - 1] ? suit : null, asSuit: cid === a.card && virt ? a.asSuit : null });
          if (st.attack > 0 && !isAttack(cfg, realC)) {
            ev.push({ t: 'block', pid, amount: st.attack });
            if (has(p, 'reflect') && st.lastAttacker >= 0 && st.lastAttacker !== pid && st.players[st.lastAttacker].status === 'playing') {
              const la = st.players[st.lastAttacker];
              const d = drawCards(st, la, 1, ev, now, false);
              fx(st, p, 'reflect', ev, { target: la.id, cards: d.got, n: d.got.length });
              settleHand(st, la, ev, now);
            }
            st.attack = 0;
          }
          if (isAttack(cfg, realC)) {
            const counter = st.attack > 0;
            const add = attackValP(cfg, p, realC, counter); st.attack += add; st.lastAttacker = pid; p.dealtAtk = (p.dealtAtk || 0) + add;
            if (add > attackVal(cfg, realC, counter)) fx(st, p, counter && has(p, 'thorns') ? 'thorns' : realC.joker ? 'jokerPlus' : realC.r === 2 ? 'sharp2' : 'sharpA', ev);
            if (st.attack > st.stats.maxAttack) { st.stats.maxAttack = st.attack; st.stats.maxAttackBy = pid; }
            ev.push({ t: 'attack', pid, add, total: st.attack, counter });
          }
          last = { c, realC, suit };
        }
        const { c, realC, suit } = last;
        if (realC.joker) { if (cfg.anyAfterJoker) st.eff = { s: null, r: null, any: true }; }
        else if (suit) { st.eff = { s: suit, r: 7, any: false }; ev.push({ t: 'suit', pid, suit }); }
        else st.eff = { s: c.s, r: c.r, any: false };
        if (!realC.joker) {
          if (realC.r === 11 && cfg.J) { skip = has(p, 'chain') ? 2 : 1; if (skip === 2) fx(st, p, 'chain', ev); }
          if (realC.r === 12 && cfg.Q) { st.dir *= -1; ev.push({ t: 'reverse', pid, dir: st.dir }); if (activeCount(st) === 2) skip = Math.max(skip, 1); }
          if (realC.r === 13 && cfg.K) again = true;
        }
        if (sevenPlayed && has(p, 'seven') && p.hand.length > 1) { fx(st, p, 'seven', ev); giveChoice(st, p, 1, 'seven', now); }
        settleHand(st, p, ev, now);
        if (checkOver(st, ev, now)) return { ok: true, ev };
        if (skip) { let t = pid; for (let k = 0; k < skip; k++) { t = nextIdx(st, t, 1); ev.push({ t: 'skip', pid, target: t }); } }
        endTurn(st, p, ev, now, skip ? skip + 1 : 1, again);
        return { ok: true, ev };
      }
      case 'draw': {
        if (!myTurn) return fail('차례가 아닙니다');
        const attacked = st.attack > 0;
        if (a.pick2 && (attacked || !augAvail(p, 'pick2'))) return fail('골라 뽑기를 쓸 수 없습니다');
        let n = 1;
        if (attacked) { n = attackIntake(st, p, ev); }
        const want = attacked ? st.attack : 1;
        st.attack = 0;
        if (attacked && n === 0) {
          ev.push({ t: 'draw', pid, n: 0, want, cards: [], attacked, negated: true });
          endTurn(st, p, ev, now, 1, false);
          return { ok: true, ev };
        }
        if (a.pick2) {
          useAug(st, p, 'pick2', ev);
          const d = drawCards(st, p, 2, ev, now, false);
          let keep = d.got.slice();
          if (d.got.length === 2) {
            const ctx = ctxFor(st, pid);
            const ok = d.got.filter(x => canPlay(ctx, x));
            const k = ok.length ? ok[0] : d.got[0];
            const drop = d.got.find(x => x !== k);
            removeFromHand(p, [drop]); st.draw.unshift(drop); keep = [k];
          }
          st.stats.draws++;
          ev.push({ t: 'draw', pid, n: keep.length, want: 1, cards: keep, attacked: false, pick2: true });
          settleHand(st, p, ev, now);
          if (checkOver(st, ev, now)) return { ok: true, ev };
          const ctx2 = ctxFor(st, pid);
          if (keep.length && canPlay(ctx2, keep[0])) { ev.push({ t: 'again', pid }); return { ok: true, ev }; } // 이어서 낸다 (턴 유지)
          endTurn(st, p, ev, now, 1, false);
          return { ok: true, ev };
        }
        const d = drawCards(st, p, n, ev, now, !attacked);
        if (attacked) p.recvAtk = (p.recvAtk || 0) + d.got.length;
        st.stats.draws++;
        ev.push({ t: 'draw', pid, n: d.got.length, want: attacked ? n : 1, cards: d.got, attacked, auto: !!a.auto, reduced: attacked && n < want ? want - n : 0, aug: d.augHit });
        if (d.got.length === 0 && !d.augHit) st.idle++; else st.idle = 0;
        settleHand(st, p, ev, now);
        if (checkOver(st, ev, now)) return { ok: true, ev };
        if (st.idle >= activeCount(st) * 2) { st.stalemate = true; finalize(st, ev, now, 'stalemate'); return { ok: true, ev }; }
        if (!attacked && d.augHit && p.status === 'playing') { ev.push({ t: 'again', pid, aug: true }); st.turnStart = now; return { ok: true, ev }; } // 증강 카드: 이어서 한 번 더
        if (p.status !== 'playing') { fixTurn(st, ev, now); return { ok: true, ev }; }
        endTurn(st, p, ev, now, 1, false);
        return { ok: true, ev };
      }
      case 'declare': {
        if (!p.oc || p.oc.st !== 'win' || p.hand.length !== 1) return fail('지금은 선언할 수 없습니다');
        p.oc.st = 'ok';
        ev.push({ t: 'oneCard', pid });
        if (has(p, 'crown') && !st.phase) {
          const hit = [];
          for (const q of st.players) if (q.id !== pid && q.status === 'playing') { const d = drawCards(st, q, 1, ev, now, false); hit.push({ pid: q.id, cards: d.got }); settleHand(st, q, ev, now); }
          fx(st, p, 'crown', ev, { hits: hit, big: true });
          fixTurn(st, ev, now);
        }
        return { ok: true, ev };
      }
      case 'callout': {
        const tg = st.players[a.target];
        if (!tg || tg.id === pid) return fail('잘못된 대상');
        if (p.status === 'bankrupt') return fail('파산한 플레이어');
        if (!callable(st, tg, now)) return fail('지금은 외칠 수 없습니다');
        tg.oc = null;
        st.stats.callouts++; p.called = (p.called || 0) + 1;
        if (has(p, 'dump') && p.status === 'playing' && p.hand.length >= 2) {
          const give = [];
          const pool = p.hand.slice(); shuffle(st, pool);
          for (const x of pool) { if (give.length >= 2 || p.hand.length - give.length <= 1) break; give.push(x); }
          removeFromHand(p, give); tg.hand.push(...give);
          fx(st, p, 'dump', ev, { target: tg.id, n: give.length });
          ev.push({ t: 'callout', pid, target: tg.id, n: give.length, cards: give, from: pid });
          settleHand(st, p, ev, now);
        } else {
          let n = cfg.oneCardPenalty;
          if (has(p, 'sharpEye')) { n++; fx(st, p, 'sharpEye', ev); }
          if (has(tg, 'ironface')) { n = Math.max(0, n - 1); fx(st, tg, 'ironface', ev); }
          const d = drawCards(st, tg, n, ev, now, false);
          ev.push({ t: 'callout', pid, target: tg.id, n: d.got.length, cards: d.got });
        }
        settleHand(st, tg, ev, now);
        if (checkOver(st, ev, now)) return { ok: true, ev };
        fixTurn(st, ev, now);
        return { ok: true, ev };
      }
      case 'choose': {
        if (!p.choice) return fail('고를 것이 없습니다');
        const cards = Array.isArray(a.cards) ? a.cards : [];
        if (cards.length !== p.choice.n || new Set(cards).size !== cards.length || cards.some(x => p.hand.indexOf(x) < 0)) return fail('카드를 다시 고르세요');
        const kind = p.choice.kind;
        p.choice = null;
        removeFromHand(p, cards); toDiscardBottom(st, cards);
        ev.push({ t: 'discardChoice', pid, cards, kind });
        settleHand(st, p, ev, now);
        if (checkOver(st, ev, now)) return { ok: true, ev };
        fixTurn(st, ev, now);
        return { ok: true, ev };
      }
      case 'augPick': {
        const ph = st.phase;
        if (!ph || !ph.offers[pid] || ph.done[pid]) return fail('고를 수 없습니다');
        const i = a.idx | 0; if (i < 0 || i > 2) return fail('잘못된 선택');
        const id = ph.offers[pid][i];
        ph.done[pid] = true;
        if (id === 'greedy') {
          ev.push({ t: 'augGain', pid, id: 'greedy', src: 'pick' });
          st.stats.augUses.greedy = (st.stats.augUses.greedy || 0) + 1;
          ph.offers[pid].forEach((x, k) => { if (k !== i) grantAug(st, p, x, ev, now, 'greedy'); });
        } else grantAug(st, p, id, ev, now, 'pick');
        ev.push({ t: 'augPicked', pid });
        if (Object.keys(ph.done).every(k => ph.done[k])) endPhase(st, now, ev);
        return { ok: true, ev };
      }
      case 'augCardPick': {
        if (!p.augOffers || !p.augOffers.length) return fail('고를 증강이 없습니다');
        const i = a.idx | 0; if (i < 0 || i > 2) return fail('잘못된 선택');
        pickOffer(st, p, i, now, ev);
        return { ok: true, ev };
      }
      case 'augReroll': {
        const ph = st.phase;
        if (!ph || !ph.offers[pid] || ph.done[pid]) return fail('새로고침할 수 없습니다');
        const i = a.idx | 0; if (i < 0 || i > 2 || ph.rerolled[pid][i]) return fail('이미 새로고침했습니다');
        ph.rerolled[pid][i] = true;
        ph.offers[pid][i] = rollAug(st, p, ph.grades[pid][i], ph.offers[pid]); // 리롤은 같은 등급 안에서
        ev.push({ t: 'augReroll', pid, idx: i });
        return { ok: true, ev };
      }
      case 'aug': return actAug(st, p, a, now, ev);
      default: return fail('알 수 없는 요청');
    }
  }

  /* 액티브 증강 사용 (내 차례에만) */
  function actAug(st, p, a, now, ev) {
    const pid = p.id;
    if (st.cur !== pid || p.status !== 'playing') return fail('내 차례에만 쓸 수 있습니다');
    const id = a.id, A = AUGS[id];
    if (!A || A.kind !== 'active' || !augAvail(p, id)) return fail('쓸 수 있는 증강이 아닙니다');
    if (id === 'wildSuit' || id === 'tidy' || id === 'pick2') return fail('카드를 낼 때/뽑을 때 쓰는 증강입니다');
    const cards = Array.isArray(a.cards) ? a.cards : [];
    const inHand = cards.every(x => p.hand.indexOf(x) >= 0) && new Set(cards).size === cards.length;
    const others = st.players.filter(q => q.id !== pid && q.status === 'playing');
    const tg = a.target != null ? st.players[a.target] : null;
    const validTarget = tg && tg.id !== pid && tg.status === 'playing';
    switch (id) {
      case 'swap1': {
        if (cards.length !== 1 || !inHand) return fail('버릴 카드 1장을 고르세요');
        if (st.attack > 0) return fail('공격 받는 중엔 못 씁니다');
        useAug(st, p, id, ev);
        removeFromHand(p, cards); toDiscardBottom(st, cards);
        const d = drawCards(st, p, 1, ev, now, false);
        ev.push({ t: 'draw', pid, n: d.got.length, want: 1, cards: d.got, attacked: false, swap: true });
        break;
      }
      case 'firstAid': {
        if (st.attack <= 0) return fail('공격을 받을 때만 씁니다');
        const before = st.attack; st.attack = Math.max(1, Math.floor(st.attack / 2));
        useAug(st, p, id, ev, { from: before, to: st.attack });
        break;
      }
      case 'scout': {
        if (!reshuffleIfNeeded(st, ev)) return fail('더미가 비었습니다');
        const top = st.draw[st.draw.length - 1];
        useAug(st, p, id, ev);
        ev.push({ t: 'peek', pid, priv: pid, cards: [top], what: 'draw' });
        break;
      }
      case 'reshuffle': {
        if (st.attack > 0) return fail('공격 받는 중엔 못 씁니다');
        const n = p.hand.length;
        useAug(st, p, id, ev);
        const old = p.hand.splice(0); st.draw = st.draw.concat(old); shuffle(st, st.draw);
        const d = drawCards(st, p, n, ev, now, false);
        ev.push({ t: 'handReset', pid, cards: d.got, n: d.got.length });
        break;
      }
      case 'pickpocket': {
        const nx = st.players[nextIdx(st, pid, 1)];
        if (nx.id === pid || !nx.hand.length) return fail('대상이 없습니다');
        if (cards.length !== 1 || !inHand) return fail('줄 카드 1장을 고르세요');
        const pool = nx.hand.slice(); shuffle(st, pool);
        const seen = pool.slice(0, 3);
        const ctx = ctxFor(st, pid);
        const score = x => (canPlay(ctx, x) ? 10 : 0) + (isAttack(st.cfg, CARDS[x]) ? 5 : 0) + (CARDS[x].joker ? 3 : 0);
        const take = seen.slice().sort((x, y) => score(y) - score(x))[0];
        useAug(st, p, id, ev, { target: nx.id });
        removeFromHand(nx, [take]); removeFromHand(p, cards);
        p.hand.push(take); nx.hand.push(cards[0]);
        ev.push({ t: 'peek', pid, priv: pid, cards: seen, what: 'hand', target: nx.id, took: take, gave: cards[0] });
        ev.push({ t: 'cardMove', from: nx.id, to: pid, n: 1, priv: pid }); ev.push({ t: 'cardMove', from: pid, to: nx.id, n: 1 });
        settleHand(st, nx, ev, now);
        break;
      }
      case 'whirl': {
        if (st.attack > 0) return fail('공격 받는 중엔 못 씁니다');
        st.dir *= -1; p.extra = true;
        useAug(st, p, id, ev, { big: true });
        ev.push({ t: 'reverse', pid, dir: st.dir });
        break;
      }
      case 'counter': {
        if (st.attack <= 0) return fail('공격을 받을 때만 씁니다');
        const la = st.players[st.lastAttacker];
        if (!la || la.id === pid || la.status !== 'playing') return fail('돌려줄 사람이 없습니다');
        const n = st.attack; st.attack = 0;
        useAug(st, p, id, ev, { target: la.id, n, big: true });
        const d = drawCards(st, la, n, ev, now, false); la.recvAtk = (la.recvAtk || 0) + d.got.length;
        ev.push({ t: 'draw', pid: la.id, n: d.got.length, want: n, cards: d.got, attacked: true, by: pid });
        settleHand(st, la, ev, now);
        break;
      }
      case 'xray': {
        if (!validTarget) return fail('대상을 고르세요');
        useAug(st, p, id, ev, { target: tg.id });
        ev.push({ t: 'peek', pid, priv: pid, cards: tg.hand.slice(), what: 'hand', target: tg.id, dur: 5000 });
        break;
      }
      case 'seal': {
        const nx = nextIdx(st, pid, 1);
        if (nx === pid) return fail('대상이 없습니다');
        st.seal = { pid: nx, turnId: null };
        useAug(st, p, id, ev, { target: nx });
        break;
      }
      case 'share': {
        if (!validTarget) return fail('받을 사람을 고르세요');
        if (cards.length !== 2 || !inHand) return fail('줄 카드 2장을 고르세요');
        if (p.hand.length < 3) return fail('1장은 남겨야 합니다');
        useAug(st, p, id, ev, { target: tg.id });
        removeFromHand(p, cards); tg.hand.push(...cards);
        ev.push({ t: 'cardMove', from: pid, to: tg.id, n: 2 });
        settleHand(st, tg, ev, now);
        break;
      }
      case 'snipe': {
        if (!validTarget) return fail('대상을 고르세요');
        useAug(st, p, id, ev, { target: tg.id });
        const d = drawCards(st, tg, 2, ev, now, false); tg.recvAtk = (tg.recvAtk || 0) + d.got.length;
        ev.push({ t: 'draw', pid: tg.id, n: d.got.length, want: 2, cards: d.got, attacked: true, by: pid });
        settleHand(st, tg, ev, now);
        break;
      }
      case 'rotate': {
        if (others.length < 1) return fail('대상이 없습니다');
        const ring = st.players.filter(q => q.status === 'playing'); // 좌석 순
        const hands = ring.map(q => q.hand);
        // 진행 방향으로 한 칸: 각자의 손패가 다음 사람에게
        ring.forEach((q, i) => { const from = (i - st.dir + ring.length) % ring.length; q.hand = hands[from]; });
        useAug(st, p, id, ev, { big: true });
        ev.push({ t: 'handsMoved', kind: 'rotate' });
        for (const q of ring) { q.oc = null; q.choice = null; settleHand(st, q, ev, now); }
        break;
      }
      case 'swapFewest': {
        if (!others.length) return fail('대상이 없습니다');
        const t = others.slice().sort((x, y) => x.hand.length - y.hand.length || x.id - y.id)[0];
        if (t.hand.length <= 1) return fail('상대가 1장이라 못 씁니다');
        const tmp = p.hand; p.hand = t.hand; t.hand = tmp;
        p.oc = null; t.oc = null; p.choice = null; t.choice = null;
        useAug(st, p, id, ev, { target: t.id, big: true });
        ev.push({ t: 'handsMoved', kind: 'swap', a: pid, b: t.id });
        settleHand(st, p, ev, now); settleHand(st, t, ev, now);
        break;
      }
      case 'fate': {
        if (st.attack > 0) return fail('공격 받는 중엔 못 씁니다');
        const r = a.rank | 0;
        if (SUITS.indexOf(a.suit) < 0 || r < 1 || r > 13) return fail('무늬와 숫자를 고르세요');
        st.eff = { s: a.suit, r, any: false };
        useAug(st, p, id, ev, { suit: a.suit, rank: r, big: true });
        break;
      }
      case 'bomb': {
        if (!others.length) return fail('대상이 없습니다');
        useAug(st, p, id, ev, { big: true });
        for (const q of others) {
          const d = drawCards(st, q, 2, ev, now, false); q.recvAtk = (q.recvAtk || 0) + d.got.length;
          ev.push({ t: 'draw', pid: q.id, n: d.got.length, want: 2, cards: d.got, attacked: true, by: pid });
          settleHand(st, q, ev, now);
        }
        break;
      }
      case 'blackhole': {
        if (cards.length !== 3 || !inHand) return fail('카드 3장을 고르세요');
        if (p.hand.length < 4) return fail('1장은 남겨야 합니다');
        useAug(st, p, id, ev, { big: true });
        removeFromHand(p, cards); st.draw = st.draw.concat(cards); shuffle(st, st.draw);
        ev.push({ t: 'cardMove', from: pid, to: 'draw', n: 3 });
        break;
      }
      case 'mirror': {
        if (st.attack <= 0) return fail('공격을 받을 때만 씁니다');
        const nx = nextIdx(st, pid, 1);
        if (nx === pid) return fail('넘길 사람이 없습니다');
        const before = st.attack; st.attack *= 2;
        if (st.attack > st.stats.maxAttack) { st.stats.maxAttack = st.attack; st.stats.maxAttackBy = pid; }
        st.lastAttacker = pid;
        useAug(st, p, id, ev, { from: before, to: st.attack, target: nx, big: true });
        ev.push({ t: 'attack', pid, add: before, total: st.attack });
        beginTurn(st, nx, now, ev);
        return { ok: true, ev };
      }
      case 'copy': {
        const pool = [];
        for (const q of st.players) if (q.id !== pid) for (const x of q.augs) if (x.id !== 'copy' && x.id !== 'greedy') pool.push(x.id);
        if (!pool.length) return fail('복사할 증강이 없습니다');
        const pick = pool[Math.floor(rand(st) * pool.length)];
        useAug(st, p, id, ev, { got: pick, big: true });
        grantAug(st, p, pick, ev, now, 'copy');
        break;
      }
      default: return fail('알 수 없는 증강');
    }
    settleHand(st, p, ev, now);
    if (checkOver(st, ev, now)) return { ok: true, ev };
    fixTurn(st, ev, now);
    if (st.cur === pid) st.turnStart = now; // 증강을 쓰면 턴 시간 다시
    return { ok: true, ev };
  }

  /* 시간 경과 처리: 증강 선택 마감, 고르기 마감, 원카드 선언 마감, 사람 턴 제한 */
  function tick(st, now) {
    const ev = [];
    if (st.over) return ev;
    if (st.phase) {
      if (now >= st.phase.dl) {
        for (const k of Object.keys(st.phase.done)) if (!st.phase.done[k]) {
          const r = act0(st, +k, { t: 'augPick', idx: Math.floor(rand(st) * 3) }, now);
          for (const e of r.ev) ev.push(e);
          if (!st.phase) break;
        }
        if (st.phase) endPhase(st, now, ev);
      }
      return ev;
    }
    for (const p of st.players) {
      if (!st.cfg.oneCardRace && p.oc && p.oc.st === 'win' && now >= p.oc.dl) { p.oc.st = 'vul'; ev.push({ t: 'oneVul', pid: p.id }); }
      if (p.augOffers && p.augOffers.length && now >= p.augOffers[0].dl) {
        const r = act(st, p.id, { t: 'augCardPick', idx: Math.floor(rand(st) * 3), auto: true }, now);
        for (const e of r.ev) ev.push(e);
        if (st.over) return ev;
      }
      if (p.choice && now >= p.choice.dl) {
        const pool = p.hand.slice(); shuffle(st, pool);
        const r = act(st, p.id, { t: 'choose', cards: pool.slice(0, p.choice.n), auto: true }, now);
        for (const e of r.ev) ev.push(e);
        if (st.over) return ev;
      }
    }
    if (st.cfg.timeLimit > 0 && now - st.stats.startAt >= st.cfg.timeLimit * 60000) { finalize(st, ev, now, 'time'); return ev; }
    const cp = st.players[st.cur];
    if (st.cfg.turnSec > 0 && cp && !cp.isAI && cp.status === 'playing' && now - st.turnStart >= turnSecFor(st, cp) * 1000) {
      ev.push({ t: 'timeout', pid: cp.id });
      const r = act(st, cp.id, { t: 'draw', auto: true }, now);
      for (const e of r.ev) ev.push(e);
    }
    return ev;
  }

  /* 플레이어 시점 (남의 손패는 장수만) — AI 판단과 멀티 스냅샷이 이것만 사용 */
  function viewFor(st, pid) {
    const me = st.players[pid];
    const ph = st.phase;
    return {
      cfg: st.cfg, me: pid, hand: me ? me.hand.slice() : [],
      top: st.discard[st.discard.length - 1], discardTop: st.discard.slice(-5), discardCount: st.discard.length,
      drawCount: st.draw.length, eff: Object.assign({}, st.eff), attack: st.attack, dir: st.dir, cur: st.cur,
      turnId: st.turnId, turnStart: st.turnStart, over: st.over, ranks: st.ranks.slice(), deckSize: st.deckSize,
      stats: JSON.parse(JSON.stringify(st.stats)), stalemate: st.stalemate, ver: st.ver, extraDecks: st.extraDecks || 0,
      lastAttacker: st.lastAttacker, seal: st.seal ? Object.assign({}, st.seal) : null, augRounds: st.augRounds,
      mods: me ? modsFor(st, me) : {}, choice: me && me.choice ? Object.assign({}, me.choice) : null,
      augOffer: me && me.augOffers && me.augOffers.length ? JSON.parse(JSON.stringify(me.augOffers[0])) : null, augOfferMore: me && me.augOffers ? Math.max(0, me.augOffers.length - 1) : 0,
      phase: ph ? { no: ph.no, start: ph.start, grades: ph.grades[pid] ? ph.grades[pid].slice() : null, dl: ph.dl, offers: ph.offers[pid] ? ph.offers[pid].slice() : null,
        rerolled: ph.rerolled[pid] ? ph.rerolled[pid].slice() : null, done: Object.assign({}, ph.done) } : null,
      players: st.players.map(p => ({
        id: p.id, name: p.name, isAI: p.isAI, persona: p.persona, color: p.color, count: p.hand.length,
        status: p.status, place: p.place, oc: p.oc ? { st: p.oc.st, dl: p.oc.dl, grace: p.oc.grace || 0 } : null,
        augs: p.augs.map(x => ({ id: x.id, uses: x.uses })), extra: !!p.extra, choosing: !!p.choice, away: !!p.away, picking: !!((p.augOffers && p.augOffers.length) || p.picking),
        s: { played: p.played || 0, drawn: p.drawn || 0, recvAtk: p.recvAtk || 0, dealtAtk: p.dealtAtk || 0, maxHand: p.maxHand || 0, augCards: p.augCards || 0, augUsed: p.augUsed || 0, called: p.called || 0 }
      }))
    };
  }

  function checkCards(st) {
    const all = st.draw.concat(st.discard, st.removed);
    for (const p of st.players) for (const c of p.hand) all.push(c);
    if (all.length !== st.deckSize) return { ok: false, msg: `카드 수 ${all.length} ≠ ${st.deckSize}` };
    const set = new Set(all);
    if (set.size !== st.deckSize) return { ok: false, msg: '중복 카드 발견' };
    for (const c of all) if (!CARDS[c]) return { ok: false, msg: '알 수 없는 카드 ' + c };
    for (const p of st.players) for (const c of p.hand) if (CARDS[c].aug) return { ok: false, msg: '증강 카드가 손패에 있음' };
    return { ok: true };
  }

  /* ---------- AI (공개 정보 view만 사용) ---------- */
  function nextFromView(view, from, steps) {
    const ps = view.players, n = ps.length;
    let i = from;
    for (let s = 0; s < steps; s++) {
      let g = 0;
      do { i = (i + view.dir + n) % n; g++; } while (ps[i].status !== 'playing' && g <= n);
    }
    return i;
  }
  function vHas(view, id) { const a = view.players[view.me].augs.find(x => x.id === id); return a ? a : null; }
  function vAvail(view, id) { const a = vHas(view, id); return !!a && (AUGS[id].kind !== 'active' || a.uses > 0); }
  // 버려도 되는 카드 순서 (공격·조커·7은 아낌)
  function junkOrder(cfg, hand) {
    const w = id => { const c = CARDS[id]; return (c.joker ? 30 : 0) + (isAttack(cfg, c) ? 20 : 0) + (c.r === 7 ? 10 : 0) + (c.r === 3 ? 5 : 0) + (c.r >= 11 ? 3 : 0); };
    return hand.slice().sort((a, b) => w(a) - w(b));
  }
  function aiPickAug(view, rnd) {
    const ph = view.phase; if (!ph || !ph.offers) return null;
    const vals = ph.offers.map(id => AUGS[id].v + rnd() * 2);
    let lo = 0; vals.forEach((v, i) => { if (v < vals[lo]) lo = i; });
    if (!ph.rerolled[lo] && AUGS[ph.offers[lo]].v <= 3 && rnd() < 0.7) return { t: 'augReroll', idx: lo };
    let hi = 0; vals.forEach((v, i) => { if (v > vals[hi]) hi = i; });
    return { t: 'augPick', idx: hi };
  }
  function aiChoose(view, rnd) {
    const cfg = view.cfg, hand = view.hand, me = view.players[view.me];
    const ctx = { cfg, top: view.top, eff: view.eff, attack: view.attack, handLen: hand.length, mods: view.mods };
    const legal = hand.filter(id => canPlay(ctx, id));
    const persona = me.persona;
    const nxId = nextFromView(view, view.me, 1);
    const nextCount = view.players[nxId].count;
    const others = view.players.filter(q => q.id !== view.me && q.status === 'playing');
    const fewest = others.slice().sort((a, b) => a.count - b.count)[0];
    // --- 증강 먼저 (아끼다 못 쓰는 일 없게) ---
    if (view.attack > 0) {
      const counterable = legal.length > 0;
      if (!counterable || view.attack >= 7) {
        if (vAvail(view, 'mirror') && view.attack >= 3) return { t: 'aug', id: 'mirror' };
        if (vAvail(view, 'counter') && view.attack >= 3 && view.lastAttacker >= 0 && view.lastAttacker !== view.me && view.players[view.lastAttacker].status === 'playing') return { t: 'aug', id: 'counter' };
        if (!counterable && vAvail(view, 'firstAid') && view.attack >= 4) return { t: 'aug', id: 'firstAid' };
      }
    } else {
      if (vAvail(view, 'copy') && view.players.some(q => q.id !== view.me && q.augs.some(x => x.id !== 'copy' && x.id !== 'greedy'))) return { t: 'aug', id: 'copy' };
      if (vAvail(view, 'swapFewest') && fewest && fewest.count > 1 && fewest.count <= hand.length - 3) return { t: 'aug', id: 'swapFewest' };
      if (vAvail(view, 'rotate')) {
        const ring = view.players.filter(q => q.status === 'playing');
        const i = ring.findIndex(q => q.id === view.me);
        const from = ring[(i - view.dir + ring.length) % ring.length];
        if (from.id !== view.me && from.count <= hand.length - 3) return { t: 'aug', id: 'rotate' };
      }
      if (vAvail(view, 'blackhole') && hand.length >= 6) return { t: 'aug', id: 'blackhole', cards: junkOrder(cfg, hand).slice(0, 3) };
      if (vAvail(view, 'bomb') && fewest && (fewest.count <= 2 || hand.length <= 3)) return { t: 'aug', id: 'bomb' };
      if (vAvail(view, 'snipe') && fewest && fewest.count <= 3) return { t: 'aug', id: 'snipe', target: fewest.id };
      if (vAvail(view, 'share') && hand.length >= 4 && fewest && fewest.count <= 4) return { t: 'aug', id: 'share', target: fewest.id, cards: junkOrder(cfg, hand).slice(0, 2) };
      if (vAvail(view, 'seal') && nextCount <= 3 && nxId !== view.me) return { t: 'aug', id: 'seal' };
      if (vAvail(view, 'pickpocket') && nextCount <= 3 && nxId !== view.me && hand.length >= 2) return { t: 'aug', id: 'pickpocket', cards: junkOrder(cfg, hand).slice(0, 1) };
      if (vAvail(view, 'whirl') && nextCount <= 2 && legal.length >= 2) return { t: 'aug', id: 'whirl' };
      if (vAvail(view, 'xray') && rnd() < 0.15 && fewest) return { t: 'aug', id: 'xray', target: fewest.id };
      if (vAvail(view, 'scout') && (view.drawCount > 0 || view.discardCount > 1) && rnd() < 0.1) return { t: 'aug', id: 'scout' };
      if (!legal.length) {
        if (vAvail(view, 'fate') && hand.length >= 2) {
          const pick = junkOrder(cfg, hand.filter(x => !CARDS[x].joker)).pop();
          if (pick != null) return { t: 'aug', id: 'fate', suit: CARDS[pick].s, rank: CARDS[pick].r };
        }
        if (vAvail(view, 'wildSuit')) {
          const pool = hand.filter(x => !CARDS[x].joker && !(isAttack(cfg, CARDS[x])));
          const asSuit = view.eff.any ? 'S' : view.eff.s;
          const c = pool.find(x => canPlay(ctx, x, { id: x, s: asSuit, r: CARDS[x].r, joker: null }));
          if (c != null) return { t: 'play', card: c, asSuit, suit: CARDS[c].r === 7 ? asSuit : undefined };
        }
        if (vAvail(view, 'swap1') && hand.length >= 2) return { t: 'aug', id: 'swap1', cards: junkOrder(cfg, hand).slice(0, 1) };
        if (vAvail(view, 'reshuffle') && hand.length >= 6) return { t: 'aug', id: 'reshuffle' };
        if (vAvail(view, 'pick2')) return { t: 'draw', pick2: true };
      }
    }
    if (!legal.length) return { t: 'draw' };
    let best = legal[0], bs = -1e9;
    for (const id of legal) {
      const c = CARDS[id];
      let s = rnd() * 0.8;
      const atk = isAttack(cfg, c);
      if (view.attack > 0) {
        if (!atk) s += persona === 'safe' ? 6 : 3; // 3 방어
        else {
          s += 5 + attackVal(cfg, c) * (persona === 'aggro' ? 1 : -0.3);
          if (c.joker && persona !== 'aggro') s -= 2;
        }
      } else {
        const rest = hand.filter(x => x !== id);
        const follow = rest.filter(x => { const d = CARDS[x]; return d.joker || (c.s && d.s === c.s) || (c.r && d.r === c.r); }).length;
        if (persona === 'safe') { s += follow * 1.2; if (atk && hand.length > 3) s -= 4; if (c.joker) s -= 5; }
        else if (persona === 'aggro') { if (atk) s += 6; if (c.r === 11 || c.r === 12) s += 1.5; s += follow * 0.5; }
        else { // sly
          s += follow * 0.8;
          if (nextCount <= 2) { if (atk) s += 8; if (c.r === 11 && cfg.J) s += 7; }
          else { if (atk) s -= 3; if (c.joker) s -= 4; }
        }
        if (!c.joker && c.r === 13 && cfg.K) {
          const ctx2 = { cfg, top: id, eff: { s: c.s, r: 13, any: false }, attack: 0, handLen: rest.length, mods: view.mods };
          s += rest.some(x => canPlay(ctx2, x)) ? 3 : -2;
        }
        if (!c.joker && c.r === 7 && cfg.seven) s -= 1.5;
        if (c.joker) s -= 1;
        // 여러 장 내기 가능하면 가산
        const meP = { hand, augs: me.augs };
        if (vHas(view, 'twins')) s += rest.filter(x => CARDS[x].r === c.r && !c.joker).length * 2;
        if (vAvail(view, 'tidy') && !c.joker) s += Math.max(0, rest.filter(x => CARDS[x].s === c.s).length - 1) * 1.5;
        void meP;
      }
      if (s > bs) { bs = s; best = id; }
    }
    const c = CARDS[best];
    const out = { t: 'play', card: best };
    // 여러 장
    const rest = hand.filter(x => x !== best);
    if (hand.length === 2 && vHas(view, 'lastTwo')) {
      const d = CARDS[rest[0]];
      if ((c.joker && d.joker) || (!c.joker && !d.joker && (d.s === c.s || d.r === c.r))) out.extra = rest.slice();
    }
    if (!out.extra && vHas(view, 'twins') && !c.joker) {
      const same = rest.filter(x => !CARDS[x].joker && CARDS[x].r === c.r);
      if (same.length && (cfg.finishOnSpecial || same.length + 1 < hand.length)) out.extra = same;
    }
    if (!out.extra && view.attack === 0 && vAvail(view, 'tidy') && !c.joker) {
      const same = rest.filter(x => !CARDS[x].joker && CARDS[x].s === c.s);
      if (same.length >= 2 && (cfg.finishOnSpecial || same.length + 1 < hand.length)) out.extra = same;
    }
    const lastC = out.extra ? CARDS[out.extra[out.extra.length - 1]] : c;
    if (!lastC.joker && lastC.r === 7 && cfg.seven) {
      const cnt = { S: 0, H: 0, D: 0, C: 0 };
      const used = new Set([best].concat(out.extra || []));
      hand.forEach(x => { if (!used.has(x)) { const d = CARDS[x]; if (d.s) cnt[d.s]++; } });
      out.suit = SUITS.reduce((a, b) => (cnt[b] > cnt[a] ? b : a), lastC.s);
    }
    return out;
  }
  function aiPickOffer(view, rnd) {
    const o = view.augOffer; if (!o) return null;
    let hi = 0, best = -1;
    o.offers.forEach((id, i) => { const v = AUGS[id].v + rnd() * 2; if (v > best) { best = v; hi = i; } });
    return { t: 'augCardPick', idx: hi };
  }
  function aiChooseCards(view) {
    return junkOrder(view.cfg, view.hand).slice(0, view.choice ? view.choice.n : 1);
  }

  /* ---------- 테이블 진행기: AI 예약·원카드 반응·검증. UI와 시뮬레이션이 공유 ---------- */
  class Table {
    constructor(st, opts) {
      this.st = st;
      this.o = Object.assign({ aiDelay: [600, 1000], aiReact: [450, 1500], aiMiss: 0.08, seed: 7, aiPick: [900, 2600] }, opts || {});
      this.rng = makeRng(this.o.seed);
      this.timers = []; this.seen = new Set(); this.listeners = []; this.errors = []; this.paused = false;
    }
    on(fn) { this.listeners.push(fn); }
    emit(ev) { for (const fn of this.listeners) { try { fn(ev); } catch (e) { this.errors.push('리스너 오류: ' + e.message); if (typeof console !== 'undefined') console.error(e); } } }
    verify() {
      const r = checkCards(this.st);
      if (!r.ok) { this.errors.push('카드 보존 실패: ' + r.msg); if (typeof console !== 'undefined') console.error('[카드 보존 실패]', r.msg); }
    }
    act(pid, a, now) {
      const res = act(this.st, pid, a, now);
      if (res.ok) { this.verify(); this.emit(res.ev); }
      return res;
    }
    range(r) { return r[0] + this.rng() * (r[1] - r[0]); }
    add(at, kind, key, pid, extra) {
      const k = kind + ':' + key;
      if (this.seen.has(k)) return;
      this.seen.add(k);
      this.timers.push(Object.assign({ at, kind, key, pid }, extra || {}));
    }
    step(now) {
      const st = this.st;
      if (this.paused) return;
      const tev = tick(st, now);
      if (tev.length) { this.verify(); this.emit(tev); }
      if (st.over) return;
      if (st.phase) {
        for (const p of st.players) if (p.isAI && st.phase.offers[p.id] && !st.phase.done[p.id]) this.add(now + this.range(this.o.aiPick), 'pick', st.phase.no + '_' + p.id + '_' + st.ver, p.id, { no: st.phase.no });
      } else {
        const cp = st.players[st.cur];
        if (cp.isAI && cp.status === 'playing') this.add(now + this.range(this.o.aiDelay), 'turn', st.turnId + '.' + st.ver, cp.id, { tid: st.turnId, ver: st.ver });
      }
      for (const p of st.players) {
        if (p.isAI && p.choice) this.add(now + this.range([500, 1200]), 'choose', p.choice.id, p.id, { cid: p.choice.id });
        if (p.isAI && p.augOffers && p.augOffers.length) this.add(now + this.range([700, 1600]), 'offer', p.augOffers[0].id, p.id, { oid: p.augOffers[0].id });
        if (p.isAI && p.oc && p.oc.st === 'win') {
          if (this.rng() > this.o.aiMiss) this.add(now + this.range(st.cfg.oneCardRace ? [250, 1300] : [250, 1800]), 'decl', p.oc.id, p.id);
          else this.seen.add('decl:' + p.oc.id);
        }
        if (callable(st, p, now)) {
          for (const q of st.players) {
            if (q.isAI && q.id !== p.id && q.status !== 'bankrupt')
              this.add(now + this.range(st.cfg.oneCardRace ? [900, 2600] : this.o.aiReact), 'call', p.oc.id + '_' + q.id, q.id, { target: p.id, ocid: p.oc.id });
          }
        }
      }
      this.timers.sort((a, b) => a.at - b.at);
      while (this.timers.length && this.timers[0].at <= now && !st.over) {
        const t = this.timers.shift();
        if (t.kind === 'turn') {
          if (st.phase || st.turnId !== t.tid || st.ver !== t.ver || st.cur !== t.pid || !st.players[t.pid].isAI) continue;
          const a = aiChoose(viewFor(st, t.pid), () => this.rng());
          const res = this.act(t.pid, a, now);
          if (!res.ok) { this.errors.push('AI 잘못된 행동: ' + res.err + ' ' + JSON.stringify(a)); this.act(t.pid, { t: 'draw' }, now); }
        } else if (t.kind === 'pick') {
          if (!st.phase || st.phase.no !== t.no || st.phase.done[t.pid]) continue;
          const a = aiPickAug(viewFor(st, t.pid), () => this.rng());
          const res = a ? this.act(t.pid, a, now) : null;
          if (res && !res.ok) { this.errors.push('AI 증강 선택 오류: ' + res.err); this.act(t.pid, { t: 'augPick', idx: 0 }, now); }
        } else if (t.kind === 'offer') {
          const p = st.players[t.pid];
          if (!p.augOffers || !p.augOffers.length || p.augOffers[0].id !== t.oid) continue;
          const res = this.act(t.pid, aiPickOffer(viewFor(st, t.pid), () => this.rng()), now);
          if (!res.ok) this.errors.push('AI 증강 카드 선택 오류: ' + res.err);
        } else if (t.kind === 'choose') {
          const p = st.players[t.pid];
          if (!p.choice || p.choice.id !== t.cid) continue;
          const res = this.act(t.pid, { t: 'choose', cards: aiChooseCards(viewFor(st, t.pid)) }, now);
          if (!res.ok) this.errors.push('AI 고르기 오류: ' + res.err);
        } else if (t.kind === 'decl') {
          const p = st.players[t.pid];
          if (p.oc && p.oc.id === t.key && p.oc.st === 'win') this.act(t.pid, { t: 'declare' }, now);
        } else if (t.kind === 'call') {
          const tg = st.players[t.target];
          if (!st.phase && tg.oc && tg.oc.id === t.ocid && callable(st, tg, now) && st.players[t.pid].status !== 'bankrupt') this.act(t.pid, { t: 'callout', target: t.target }, now);
        }
      }
    }
  }

  /* 전원 AI 시뮬레이션 (테스트·밸런스) — 가상 시계 */
  function simulate(o) {
    const n = o.n || 4, personas = ['aggro', 'safe', 'sly'];
    const specs = [];
    for (let i = 0; i < n; i++) specs.push({ name: 'AI' + (i + 1), isAI: true, persona: personas[(i + (o.seed || 0)) % 3] });
    const st = createGame(o.cfg || {}, specs, o.seed || 1, 0);
    if (o.giveAll) for (const p of st.players) for (const id of Object.keys(AUGS)) if (id !== 'greedy' && !has(p, id)) p.augs.push({ id, uses: AUGS[id].uses || AUGS[id].puses || 0 });
    const tb = new Table(st, { seed: (o.seed || 1) * 31 + 7 });
    let now = 0;
    const maxMs = o.maxMs || 60 * 60 * 1000;
    if (o.onEvent) tb.on(o.onEvent);
    while (!st.over && now < maxMs) { now += 100; tb.step(now); }
    return { over: st.over, ms: now, turns: st.stats.turns, errors: tb.errors, st, stalemate: st.stalemate };
  }

  root.OneCard = {
    SUITS, SUIT_SYM, SUIT_NAME, RANK_LBL, CARDS, BJ, CJ, AUGC, PERSONA, DEFAULT_CFG, AUGS, AUG_POOL, GRADE_NAME,
    cardName, isAttack, attackVal, attackValP, isSpecial, isDefense, canPlay, ctxFor, legalCards, activeCount, nextIdx, multiOk,
    createGame, act, tick, viewFor, checkCards, callable, aiChoose, aiPickAug, aiPickOffer, Table, simulate, makeRng, has, augAvail, augOf
  };
})(typeof window !== 'undefined' ? window : globalThis);
