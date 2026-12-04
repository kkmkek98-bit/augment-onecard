/* ===================== 증강 원카드 — 조커잡기 모드 엔진 (v14~) =====================
 * 원카드 엔진(OneCard)과 같은 모양의 인터페이스: createGame / act / tick / viewFor / checkCards / Table / simulate.
 * 순수 상태 + 순수 함수. DOM 없음. 방장 권위 판정의 기준. 카드 번호는 원카드와 같음(조커 = 53, 증강 카드 = 54~).
 */
(function (root) {
  'use strict';
  const O = root.OneCard;
  const CARDS = O.CARDS, JOKER = O.CJ, AUGC = O.AUGC;
  const MAX_PLAYERS = 8;
  const PERSONA = { aggro: '과감형', safe: '신중형', sly: '능청형' };

  const DEFAULT_CFG = {
    mode: 'joker',
    pairColor: false,   // 짝: 숫자만 같으면 (true면 같은 색까지)
    turnSec: 15,        // 사람 턴 제한 (넘기면 무작위로 가져옴)
    pressureSec: 8,     // '시간 압박' 증강을 가진 사람의 패를 뽑을 때
    timeLimit: 10,      // 분, 0 = 끔. 시간이 되면 남은 사람은 손패 적은 순(조커 든 사람은 꼴찌)
    showHover: true,    // 고르는 손(커서) 위치가 모두에게 보임
    augments: true, augPickSec: 20, augCards: true, augCardN: 2,
    augForce: null, augChance: [0.4, 0.4, 0.2],
    offerSec: 15, redrawSec: 5
  };

  /* ---------- 증강 18개 (실버 6 / 골드 6 / 프리즘 6) — 사용자 확인한 수치안 ---------- */
  // need: pos(상대 패 위치 고르기) / target(사람 고르기) / cards1(내 카드 1장) / auto(뽑을 때 자동으로 물어봄)
  const AUGS = {
    peek: { g: 'S', name: '엿보기', kind: 'active', uses: 2, need: 'pos', desc: '뽑기 전에 상대 카드 1장을 골라 몰래 확인한다', v: 5 },
    redraw: { g: 'S', name: '다시 뽑기', kind: 'active', uses: 1, need: 'auto', desc: '뽑은 카드가 짝이 안 맞으면 돌려놓고 다른 위치에서 다시 뽑을 수 있다', v: 5 },
    pairSense: { g: 'S', name: '짝 감지', kind: 'active', uses: 2, desc: '뽑을 사람의 패에 내 짝이 몇 장 있는지 본다', v: 3 },
    poker: { g: 'S', name: '포커페이스', kind: 'passive', desc: '내가 카드를 고르는 손(커서) 위치가 다른 사람에게 안 보인다', v: 3 },
    pressure: { g: 'S', name: '시간 압박', kind: 'passive', desc: '내 패를 뽑는 사람의 제한 시간이 15초 → 8초', v: 3, small: true },
    gift: { g: 'S', name: '기부', kind: 'active', uses: 1, need: 'target', desc: '조커를 뺀 무작위 1장을 지목한 사람에게 준다', v: 5 },
    see: { g: 'G', name: '투시', kind: 'active', uses: 1, desc: '뽑을 사람의 패 전체를 3초간 본다', v: 6 },
    double: { g: 'G', name: '두 번 뽑기', kind: 'active', uses: 2, desc: '이번 차례에 2장 뽑는다 (짝 기회도, 조커 위험도 2배)', v: 4 },
    tracker: { g: 'G', name: '조커 추적', kind: 'passive', desc: '조커가 지금 누구 손에 있는지 항상 보인다', v: 6 },
    refuse: { g: 'G', name: '거절', kind: 'passive', puses: 2, desc: '내가 조커를 들고 있을 때 상대가 조커 아닌 카드를 고르면 거절하고 다시 고르게 한다 (한 판 2번)', v: 6 },
    trade: { g: 'G', name: '맞교환', kind: 'active', uses: 2, need: 'target', desc: '아무나 1명과 무작위 1장씩 맞바꾼다', v: 5 },
    gift2: { g: 'G', name: '기부 2', kind: 'active', uses: 2, need: 'target', desc: '조커를 뺀 무작위 1장을 지목한 사람에게 준다 (2회)', v: 6 },
    passJ: { g: 'P', name: '조커 떠넘기기', kind: 'active', uses: 1, need: 'target', desc: '내 조커를 지목한 사람의 무작위 1장과 맞바꾼다 (조커가 있을 때만)', v: 8 },
    shield: { g: 'P', name: '방패', kind: 'passive', puses: 1, desc: '조커가 처음 내 손에 들어오면 준 사람에게 자동으로 돌려보낸다 (1번)', v: 8 },
    thief: { g: 'P', name: '도둑의 손', kind: 'active', uses: 2, need: 'target', desc: '이번 차례엔 다음 사람 대신 아무에게서나 뽑는다', v: 6 },
    mind: { g: 'P', name: '독심술', kind: 'active', uses: 3, desc: '이번 차례에 뽑을 패에서 조커 위치가 보인다', v: 8 },
    escape: { g: 'P', name: '탈출 티켓', kind: 'active', uses: 1, need: 'cards1', desc: '손패 2장 이하일 때 조커가 아닌 1장을 짝과 함께 버린다 (짝은 가진 사람 손에서 빠짐)', v: 7 },
    fateSwap: { g: 'P', name: '운명 뒤집기', kind: 'active', uses: 1, desc: '손패가 가장 많은 사람과 패 전체를 맞바꾼다', v: 5 }
  };
  const AUG_POOL = { S: [], G: [], P: [] };
  Object.keys(AUGS).forEach(k => { AUGS[k].id = k; AUG_POOL[AUGS[k].g].push(k); });
  const GRADE_NAME = O.GRADE_NAME;

  function cardName(id) { return id === JOKER ? '조커' : O.cardName(id); }

  /* ---------- 시드 난수 (상태에 저장) ---------- */
  function rand(st) {
    let t = (st.rs = (st.rs + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function shuffle(st, arr) {
    for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand(st) * (i + 1)); const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp; }
    return arr;
  }
  function makeRng(seed) { const o = { rs: seed | 0 }; return () => rand(o); }

  function augOf(p, id) { return p && p.augs ? p.augs.find(a => a.id === id) : null; }
  function has(p, id) { return !!augOf(p, id); }
  function augAvail(p, id) { const a = augOf(p, id); return !!a && a.uses > 0; }

  /* ---------- 짝 ---------- */
  const isRed = s => s === 'H' || s === 'D';
  function pairKey(cfg, id) {
    const c = CARDS[id];
    if (!c || c.joker || c.aug) return null;
    return cfg.pairColor ? c.r + (isRed(c.s) ? 'r' : 'b') : String(c.r);
  }
  function partnerIdx(cfg, hand, id) {
    const k = pairKey(cfg, id); if (k == null) return -1;
    for (let i = 0; i < hand.length; i++) if (hand[i] !== id && pairKey(cfg, hand[i]) === k) return i;
    return -1;
  }
  const giftable = id => id !== JOKER && !CARDS[id].aug;

  /* ---------- 자리 ---------- */
  function playing(st) { return st.players.filter(p => p.status === 'playing'); }
  function nextActive(st, from) {
    const n = st.players.length;
    for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (i !== from && st.players[i].status === 'playing') return i; }
    return -1;
  }
  function jokerHolder(st) { const p = st.players.find(q => q.hand.indexOf(JOKER) >= 0); return p ? p.id : -1; }
  function insertRandom(st, p, id) { p.hand.splice(Math.floor(rand(st) * (p.hand.length + 1)), 0, id); p.s.maxHand = Math.max(p.s.maxHand, p.hand.length); }
  function removeCard(p, id) { const i = p.hand.indexOf(id); if (i >= 0) { p.hand.splice(i, 1); if (p.raised === id) p.raised = null; } return i; }
  function refreshSrc(st) {
    const o = st.srcOverride;
    if (o >= 0 && o !== st.cur && st.players[o] && st.players[o].status === 'playing') st.src = o;
    else { st.srcOverride = -1; st.src = nextActive(st, st.cur); }
  }

  /* ---------- 게임 생성 ---------- */
  function createGame(cfgIn, specs, seed, now) {
    now = now || 0;
    const cfg = Object.assign({}, DEFAULT_CFG, cfgIn || {}); cfg.mode = 'joker';
    const st = {
      mode: 'joker', v: 1, cfg, rs: (seed | 0) || 1, players: [], pile: [], removed: [], cur: 0, src: -1, turnId: 0, turnStart: now,
      over: false, ranks: [], loser: -1, seq: 0, ver: 0, phase: null, augRounds: 0, deckSize: 0,
      noCard: null, takesLeft: 1, srcOverride: -1, hover: null, turnAug: 0, refusedTurn: -1,
      stats: { turns: 0, takes: 0, pairs: 0, firstPairs: 0, jokerMoves: 0, startAt: now, endAt: 0, augUses: {} }
    };
    specs.slice(0, MAX_PLAYERS).forEach((s, i) => st.players.push({
      id: i, name: s.name, isAI: !!s.isAI, persona: s.persona || 'safe', color: s.color || '#888',
      hand: [], status: 'playing', place: 0, augs: [], augOffers: [], raised: null, intel: null, redraw: null,
      s: { taken: 0, pairs: 0, jokerGot: 0, augCards: 0, augUsed: 0, maxHand: 0 }
    }));
    const deck = [];
    for (let i = 0; i < 52; i++) deck.push(i);
    deck.push(JOKER);
    if (cfg.augments && cfg.augCards) for (let i = 0; i < Math.min(5, cfg.augCardN); i++) deck.push(AUGC + i);
    shuffle(st, deck);
    const n = st.players.length, start = Math.floor(rand(st) * n);
    for (let k = 0; deck.length; k++) st.players[(start + k) % n].hand.push(deck.pop());
    st.deckSize = st.players.reduce((s, p) => s + p.hand.length, 0);
    // 처음 짝은 자동으로 버림
    for (const p of st.players) {
      for (let again = true; again;) {
        again = false;
        for (let i = 0; i < p.hand.length; i++) {
          const j = partnerIdx(cfg, p.hand, p.hand[i]);
          if (j >= 0) { const a = p.hand[i], b = p.hand[j]; removeCard(p, a); removeCard(p, b); st.pile.push(a, b); st.stats.firstPairs++; again = true; break; }
        }
      }
      shuffle(st, p.hand);
      p.s.maxHand = p.hand.length;
    }
    const ev = [];
    for (const p of st.players) if (!p.hand.length) finish(st, p, ev, now);
    let c = start; for (let k = 0; k < n && st.players[c].status !== 'playing'; k++) c = (c + 1) % n;
    if (playing(st).length <= 1) { st.cur = c; finalize(st, ev, now, 'last'); return st; }
    if (cfg.augments) startPhase(st, now, ev);
    beginTurn(st, c, now, ev);
    return st;
  }

  /* ---------- 증강 선택 (시작 때 1번, 원카드와 같은 방식) ---------- */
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
    st.phase = ph;
    ev.push({ t: 'augPhase', no: ph.no });
  }
  function endPhase(st, now, ev) {
    const dur = Math.max(0, now - st.phase.start);
    st.stats.startAt += dur; st.turnStart = now;
    for (const p of st.players) {
      if (p.augOffers && p.augOffers[0]) p.augOffers[0].dl += dur;
      if (p.redraw) p.redraw.dl += dur;
    }
    st.phase = null;
    ev.push({ t: 'augPhaseEnd' });
  }
  function grantAug(st, p, id, ev, src) {
    const A = AUGS[id], ex = augOf(p, id);
    if (ex) ex.uses += (A.uses || A.puses || 0);
    else p.augs.push({ id, uses: A.uses || A.puses || 0 });
    ev.push({ t: 'augGain', pid: p.id, id, src: src || 'pick' });
  }
  function offerAug(st, p, now, ev) {
    const offers = [], grades = [];
    for (let i = 0; i < 3; i++) { const g = rollGrade(st); grades.push(g); offers.push(rollAug(st, p, g, offers)); }
    p.augOffers.push({ id: ++st.seq, offers, grades, dl: p.augOffers.length ? 0 : now + st.cfg.offerSec * 1000 });
    ev.push({ t: 'augOffer', pid: p.id });
  }
  function useAug(st, p, id, ev, extra) {
    const a = augOf(p, id);
    if (a && (AUGS[id].kind === 'active' || AUGS[id].puses)) a.uses--;
    st.stats.augUses[id] = (st.stats.augUses[id] || 0) + 1; p.s.augUsed++;
    ev.push(Object.assign({ t: 'augUse', pid: p.id, id }, extra || {}));
  }

  /* ---------- 진행 ---------- */
  function beginTurn(st, idx, now, ev) {
    st.cur = idx; st.turnId++; st.turnStart = now; st.stats.turns++;
    st.noCard = null; st.takesLeft = 1; st.srcOverride = -1; st.hover = null; st.turnAug = 0;
    for (const p of st.players) p.intel = null;
    st.src = nextActive(st, idx);
    ev.push({ t: 'turn', pid: idx, from: st.src, turnId: st.turnId });
  }
  function finish(st, p, ev) {
    p.status = 'done'; p.place = st.ranks.length + 1; st.ranks.push(p.id); p.raised = null; p.redraw = null;
    ev.push({ t: 'finish', pid: p.id, place: p.place });
  }
  function checkDone(st, p, ev) { if (p.status === 'playing' && !p.hand.length) finish(st, p, ev); }
  function finalize(st, ev, now, reason) {
    if (st.over) return;
    const jh = jokerHolder(st);
    const rest = playing(st).sort((a, b) => ((a.id === jh) - (b.id === jh)) || (a.hand.length - b.hand.length) || (a.id - b.id));
    for (const p of rest) { p.place = st.ranks.length + 1; st.ranks.push(p.id); }
    st.loser = jh; st.over = true; st.stats.endAt = now; st.phase = null; st.hover = null;
    for (const p of st.players) { p.redraw = null; p.augOffers = []; }
    ev.push({ t: 'gameOver', reason, loser: jh });
  }
  function checkOver(st, ev, now) { if (!st.over && playing(st).length <= 1) finalize(st, ev, now, 'last'); }
  function endTurn(st, ev, now) {
    checkOver(st, ev, now);
    if (st.over) return;
    const nx = nextActive(st, st.cur);
    if (nx < 0) { finalize(st, ev, now, 'last'); return; }
    beginTurn(st, nx, now, ev);
  }
  // 어떤 행동 뒤든: 끝났는지, 내 차례가 이어지는지 정리
  function settleTurn(st, ev, now) {
    checkOver(st, ev, now);
    if (st.over) return;
    if (st.players[st.cur].status !== 'playing' || st.takesLeft <= 0) { endTurn(st, ev, now); return; }
    refreshSrc(st);
    if (st.src < 0) endTurn(st, ev, now);
  }
  // 조커가 p에게 들어옴 (from에게서). 방패가 있으면 돌려보냄 → true
  function jokerIn(st, p, from, ev) {
    st.stats.jokerMoves++; p.s.jokerGot++;
    if (augAvail(p, 'shield') && from && from.id !== p.id && from.status === 'playing') {
      removeCard(p, JOKER); insertRandom(st, from, JOKER);
      useAug(st, p, 'shield', ev, { target: from.id });
      ev.push({ t: 'move', from: p.id, to: from.id, n: 1 });
      st.stats.jokerMoves++;
      return true;
    }
    return false;
  }
  // 카드가 p 손에 새로 들어온 뒤: 짝이면 버림
  function settlePair(st, p, id, ev, extra) {
    if (p.hand.indexOf(id) < 0) return false;
    const j = partnerIdx(st.cfg, p.hand, id);
    if (j < 0) return false;
    const other = p.hand[j];
    removeCard(p, id); removeCard(p, other);
    st.pile.push(id, other); p.s.pairs++; st.stats.pairs++;
    ev.push(Object.assign({ t: 'pair', pid: p.id, cards: [id, other] }, extra || {}));
    return true;
  }
  // 카드 1장을 from → to로 옮김 (무작위 위치), 조커면 방패 확인, 짝 정리
  function give(st, from, to, id, ev) {
    removeCard(from, id); insertRandom(st, to, id);
    let bounced = false;
    if (id === JOKER) bounced = jokerIn(st, to, from, ev);
    if (!bounced) settlePair(st, to, id, ev);
    return bounced;
  }

  function fail(err) { return { ok: false, err, ev: [] }; }
  function act(st, pid, a, now) {
    const r = act0(st, pid, a || {}, now || 0);
    if (r.ok) st.ver++;
    return r;
  }
  function act0(st, pid, a, now) {
    const ev = [];
    if (st.over) return fail('게임이 끝났습니다');
    const p = st.players[pid];
    if (!p) return fail('잘못된 요청');
    const cfg = st.cfg;
    if (st.phase && ['augPick', 'augReroll', 'augCardPick', 'arrange', 'shuffle', 'raise'].indexOf(a.t) < 0) return fail('증강을 고르는 중입니다');
    const myTurn = st.cur === pid && p.status === 'playing';
    switch (a.t) {
      case 'augPick': {
        const ph = st.phase;
        if (!ph || !ph.offers[pid] || ph.done[pid]) return fail('고를 수 없습니다');
        const i = a.idx | 0; if (i < 0 || i > 2) return fail('잘못된 선택');
        ph.done[pid] = true;
        grantAug(st, p, ph.offers[pid][i], ev, 'pick');
        ev.push({ t: 'augPicked', pid });
        if (Object.keys(ph.done).every(k => ph.done[k])) endPhase(st, now, ev);
        return { ok: true, ev };
      }
      case 'augReroll': {
        const ph = st.phase;
        if (!ph || !ph.offers[pid] || ph.done[pid]) return fail('새로고침할 수 없습니다');
        const i = a.idx | 0; if (i < 0 || i > 2 || ph.rerolled[pid][i]) return fail('이미 새로고침했습니다');
        ph.rerolled[pid][i] = true;
        ph.offers[pid][i] = rollAug(st, p, ph.grades[pid][i], ph.offers[pid]);
        ev.push({ t: 'augReroll', pid, idx: i });
        return { ok: true, ev };
      }
      case 'augCardPick': {
        if (!p.augOffers.length) return fail('고를 증강이 없습니다');
        const i = a.idx | 0; if (i < 0 || i > 2) return fail('잘못된 선택');
        const o = p.augOffers.shift();
        if (p.augOffers.length) p.augOffers[0].dl = now + cfg.offerSec * 1000;
        grantAug(st, p, o.offers[i], ev, 'card');
        return { ok: true, ev };
      }
      case 'arrange': {
        if (p.status !== 'playing') return fail('패가 없습니다');
        const o = a.order;
        if (!Array.isArray(o) || o.length !== p.hand.length || new Set(o).size !== o.length || o.some(x => p.hand.indexOf(x) < 0)) return fail('순서가 맞지 않습니다');
        p.hand = o.slice();
        ev.push({ t: 'arrange', pid });
        return { ok: true, ev };
      }
      case 'shuffle': {
        if (p.status !== 'playing') return fail('패가 없습니다');
        shuffle(st, p.hand);
        ev.push({ t: 'arrange', pid, shuffle: true });
        return { ok: true, ev };
      }
      case 'raise': {
        if (p.status !== 'playing') return fail('패가 없습니다');
        if (a.card == null) p.raised = null;
        else { if (p.hand.indexOf(a.card) < 0) return fail('손패에 없는 카드'); p.raised = p.raised === a.card ? null : a.card; }
        ev.push({ t: 'raise', pid });
        return { ok: true, ev };
      }
      case 'hover': {
        if (!myTurn || !cfg.showHover || p.redraw) return { ok: true, ev };
        const s = st.players[st.src];
        if (a.idx == null || !s) st.hover = null;
        else { const i = a.idx | 0; if (i < 0 || i >= s.hand.length) return fail('잘못된 위치'); st.hover = { by: pid, from: s.id, idx: i }; }
        return { ok: true, ev };
      }
      case 'take': return take(st, p, a, now, ev);
      case 'redraw': {
        if (!p.redraw) return fail('다시 뽑을 수 없습니다');
        const r = p.redraw; p.redraw = null;
        const s = st.players[r.from];
        if (a.yes && augAvail(p, 'redraw') && p.hand.indexOf(r.card) >= 0 && s && s.status === 'playing') {
          removeCard(p, r.card);
          s.hand.splice(Math.min(r.idx, s.hand.length), 0, r.card);
          useAug(st, p, 'redraw', ev, { target: s.id });
          ev.push({ t: 'move', from: p.id, to: s.id, n: 1 });
          st.noCard = r.card; st.turnStart = now; st.hover = null;
          return { ok: true, ev };
        }
        ev.push({ t: 'keep', pid });
        afterTake(st, ev, now);
        return { ok: true, ev };
      }
      case 'aug': return actAug(st, p, a, now, ev, myTurn);
      default: return fail('알 수 없는 요청');
    }
  }

  function allowedIdx(st) {
    const s = st.players[st.src]; if (!s) return [];
    const no = st.noCard != null ? s.hand.indexOf(st.noCard) : -1;
    const out = []; for (let i = 0; i < s.hand.length; i++) if (i !== no) out.push(i);
    return out.length ? out : (s.hand.length ? [0] : []);
  }
  function take(st, p, a, now, ev) {
    if (st.cur !== p.id || p.status !== 'playing') return fail('차례가 아닙니다');
    if (p.redraw) return fail('다시 뽑을지 먼저 정하세요');
    refreshSrc(st);
    const s = st.players[st.src];
    if (!s || s.id === p.id) return fail('뽑을 사람이 없습니다');
    const idx = a.idx | 0;
    if (idx < 0 || idx >= s.hand.length) return fail('잘못된 위치');
    if (allowedIdx(st).indexOf(idx) < 0) return fail('그 카드는 다시 고를 수 없어요');
    const card = s.hand[idx];
    // 거절: 조커를 든 사람이 조커 아닌 카드를 뺏기려 할 때 (한 차례 1번)
    if (card !== JOKER && augAvail(s, 'refuse') && s.hand.indexOf(JOKER) >= 0 && s.hand.length > 1 && st.refusedTurn !== st.turnId) {
      st.refusedTurn = st.turnId; st.noCard = card; st.turnStart = now; st.hover = null;
      useAug(st, s, 'refuse', ev, { target: p.id });
      return { ok: true, ev };
    }
    s.hand.splice(idx, 1); if (s.raised === card) s.raised = null;
    st.hover = null; st.noCard = null; st.stats.takes++; p.s.taken++;
    if (CARDS[card].aug) {
      st.removed.push(card); p.s.augCards++;
      ev.push({ t: 'take', pid: p.id, from: s.id, idx, card, aug: true });
      ev.push({ t: 'augCard', pid: p.id, card });
      offerAug(st, p, now, ev);
      checkDone(st, s, ev);
      afterTake(st, ev, now);
      return { ok: true, ev };
    }
    insertRandom(st, p, card);
    ev.push({ t: 'take', pid: p.id, from: s.id, idx, card, vis: [p.id, s.id] });
    let bounced = false;
    if (card === JOKER) bounced = jokerIn(st, p, s, ev);
    const paired = !bounced && settlePair(st, p, card, ev);
    // 다시 뽑기: 짝이 안 맞았고, 상대에게 다른 카드가 남아 있을 때만
    if (!bounced && !paired && augAvail(p, 'redraw') && s.hand.length >= 1 && s.status === 'playing') {
      p.redraw = { card, from: s.id, idx, dl: now + st.cfg.redrawSec * 1000, id: ++st.seq };
      ev.push({ t: 'redrawAsk', pid: p.id, priv: p.id, card });
      return { ok: true, ev };
    }
    checkDone(st, s, ev);
    afterTake(st, ev, now);
    return { ok: true, ev };
  }
  function afterTake(st, ev, now) {
    for (const q of st.players) checkDone(st, q, ev);
    st.takesLeft--;
    if (st.takesLeft > 0) st.turnStart = now;
    settleTurn(st, ev, now);
  }

  /* ---------- 액티브 증강 ---------- */
  function actAug(st, p, a, now, ev, myTurn) {
    const id = a.id, A = AUGS[id];
    if (!A || A.kind !== 'active') return fail('없는 증강');
    if (!augAvail(p, id)) return fail('증강을 쓸 수 없습니다');
    if (!myTurn) return fail('내 차례에만 쓸 수 있어요');
    if (p.redraw) return fail('다시 뽑을지 먼저 정하세요');
    if (id === 'redraw') return fail('뽑은 뒤에 자동으로 물어봐요');
    refreshSrc(st);
    const s = st.players[st.src];
    const tgt = a.target != null ? st.players[a.target | 0] : null;
    const tgtOk = tgt && tgt.id !== p.id && tgt.status === 'playing';
    const done = () => { st.turnAug++; settleTurn(st, ev, now); return { ok: true, ev }; };
    switch (id) {
      case 'peek': {
        if (!s) return fail('뽑을 사람이 없습니다');
        const i = a.idx | 0; if (i < 0 || i >= s.hand.length) return fail('잘못된 위치');
        const card = s.hand[i];
        useAug(st, p, id, ev, { target: s.id });
        p.intel = { from: s.id, turnId: st.turnId, items: [{ card, kind: 'peek' }] };
        ev.push({ t: 'jpeek', priv: p.id, kind: 'peek', from: s.id, cards: [card] });
        return done();
      }
      case 'pairSense': {
        if (!s) return fail('뽑을 사람이 없습니다');
        const n = s.hand.filter(c => partnerIdx(st.cfg, p.hand, c) >= 0).length;
        useAug(st, p, id, ev, { target: s.id });
        ev.push({ t: 'jpeek', priv: p.id, kind: 'pair', from: s.id, n });
        return done();
      }
      case 'see': {
        if (!s) return fail('뽑을 사람이 없습니다');
        useAug(st, p, id, ev, { target: s.id });
        p.intel = { from: s.id, turnId: st.turnId, dl: now + 3000, items: s.hand.map(c => ({ card: c, kind: 'see' })) };
        ev.push({ t: 'jpeek', priv: p.id, kind: 'see', from: s.id, cards: s.hand.slice() });
        return done();
      }
      case 'mind': {
        if (!s) return fail('뽑을 사람이 없습니다');
        const hasJ = s.hand.indexOf(JOKER) >= 0;
        useAug(st, p, id, ev, { target: s.id });
        p.intel = { from: s.id, turnId: st.turnId, items: hasJ ? [{ card: JOKER, kind: 'mind' }] : [], none: !hasJ };
        ev.push({ t: 'jpeek', priv: p.id, kind: 'mind', from: s.id, has: hasJ });
        return done();
      }
      case 'double': {
        useAug(st, p, id, ev);
        st.takesLeft++;
        return done();
      }
      case 'thief': {
        if (!tgtOk) return fail('뽑을 사람을 고르세요');
        useAug(st, p, id, ev, { target: tgt.id });
        st.srcOverride = tgt.id; st.hover = null; st.noCard = null;
        return done();
      }
      case 'gift': case 'gift2': {
        if (!tgtOk) return fail('줄 사람을 고르세요');
        const pool = p.hand.filter(giftable);
        if (!pool.length) return fail('줄 수 있는 카드가 없어요');
        const card = pool[Math.floor(rand(st) * pool.length)];
        useAug(st, p, id, ev, { target: tgt.id });
        ev.push({ t: 'give', pid: p.id, target: tgt.id, card, vis: [p.id, tgt.id] });
        give(st, p, tgt, card, ev);
        for (const q of [p, tgt]) checkDone(st, q, ev);
        return done();
      }
      case 'trade': {
        if (!tgtOk) return fail('바꿀 사람을 고르세요');
        if (!p.hand.length || !tgt.hand.length) return fail('바꿀 카드가 없어요');
        const mine = p.hand[Math.floor(rand(st) * p.hand.length)], theirs = tgt.hand[Math.floor(rand(st) * tgt.hand.length)];
        useAug(st, p, id, ev, { target: tgt.id });
        ev.push({ t: 'swap', pid: p.id, target: tgt.id, give: mine, get: theirs, vis: [p.id, tgt.id] });
        removeCard(p, mine); removeCard(tgt, theirs);
        insertRandom(st, tgt, mine); insertRandom(st, p, theirs);
        let b1 = false, b2 = false;
        if (mine === JOKER) b1 = jokerIn(st, tgt, p, ev);
        if (theirs === JOKER) b2 = jokerIn(st, p, tgt, ev);
        if (!b1) settlePair(st, tgt, mine, ev);
        if (!b2) settlePair(st, p, theirs, ev);
        for (const q of [p, tgt]) checkDone(st, q, ev);
        return done();
      }
      case 'passJ': {
        if (p.hand.indexOf(JOKER) < 0) return fail('조커가 없어요');
        if (!tgtOk) return fail('떠넘길 사람을 고르세요');
        const theirs = tgt.hand[Math.floor(rand(st) * tgt.hand.length)];
        useAug(st, p, id, ev, { target: tgt.id });
        ev.push({ t: 'swap', pid: p.id, target: tgt.id, give: JOKER, get: theirs, vis: [p.id, tgt.id] });
        removeCard(p, JOKER); removeCard(tgt, theirs);
        insertRandom(st, tgt, JOKER); insertRandom(st, p, theirs);
        const b = jokerIn(st, tgt, p, ev);
        if (theirs !== JOKER) settlePair(st, p, theirs, ev);
        if (b) { /* 방패에 막혀 조커가 돌아옴 */ }
        for (const q of [p, tgt]) checkDone(st, q, ev);
        return done();
      }
      case 'escape': {
        if (p.hand.length > 2) return fail('손패가 2장 이하일 때만 쓸 수 있어요');
        const card = Array.isArray(a.cards) ? a.cards[0] : a.card;
        if (p.hand.indexOf(card) < 0 || !giftable(card)) return fail('조커·증강 카드는 버릴 수 없어요');
        let q = null, other = -1;
        for (const x of st.players) {
          if (x.id === p.id || x.status !== 'playing') continue;
          const j = partnerIdx(st.cfg, x.hand, card);
          if (j >= 0) { q = x; other = x.hand[j]; break; }
        }
        if (!q) return fail('짝을 찾을 수 없어요');
        useAug(st, p, id, ev, { target: q.id });
        removeCard(p, card); removeCard(q, other);
        st.pile.push(card, other); p.s.pairs++; st.stats.pairs++;
        ev.push({ t: 'pair', pid: p.id, cards: [card, other], from: q.id, escape: true });
        for (const x of [p, q]) checkDone(st, x, ev);
        return done();
      }
      case 'fateSwap': {
        const others = playing(st).filter(x => x.id !== p.id);
        if (!others.length) return fail('바꿀 사람이 없어요');
        const mx = Math.max.apply(null, others.map(x => x.hand.length));
        const cand = others.filter(x => x.hand.length === mx);
        const q = cand[Math.floor(rand(st) * cand.length)];
        useAug(st, p, id, ev, { target: q.id });
        const pj = p.hand.indexOf(JOKER) >= 0, qj = q.hand.indexOf(JOKER) >= 0;
        const tmp = p.hand; p.hand = q.hand; q.hand = tmp; p.raised = null; q.raised = null;
        p.s.maxHand = Math.max(p.s.maxHand, p.hand.length);
        ev.push({ t: 'handsSwap', pid: p.id, target: q.id, vis: [p.id, q.id] });
        if (qj) jokerIn(st, p, q, ev);
        if (pj) jokerIn(st, q, p, ev);
        for (const x of [p, q]) checkDone(st, x, ev);
        return done();
      }
    }
    return fail('알 수 없는 증강');
  }

  /* ---------- 시간 경과 ---------- */
  function turnLimit(st, p) {
    const s = st.players[st.src];
    return (s && has(s, 'pressure')) ? st.cfg.pressureSec : st.cfg.turnSec;
  }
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
        st.ver++;
      }
      return ev;
    }
    for (const p of st.players) {
      if (p.augOffers.length && now >= p.augOffers[0].dl) {
        const r = act(st, p.id, { t: 'augCardPick', idx: Math.floor(rand(st) * 3), auto: true }, now);
        for (const e of r.ev) ev.push(e);
      }
      if (p.redraw && now >= p.redraw.dl) {
        const r = act(st, p.id, { t: 'redraw', yes: false, auto: true }, now);
        for (const e of r.ev) ev.push(e);
        if (st.over) return ev;
      }
    }
    if (st.cfg.timeLimit > 0 && now - st.stats.startAt >= st.cfg.timeLimit * 60000) { finalize(st, ev, now, 'time'); st.ver++; return ev; }
    if (st.stats.turns > 3000) { finalize(st, ev, now, 'stalemate'); st.ver++; return ev; }
    const cp = st.players[st.cur];
    if (st.cfg.turnSec > 0 && cp && !cp.isAI && cp.status === 'playing' && !cp.redraw && now - st.turnStart >= turnLimit(st, cp) * 1000) {
      ev.push({ t: 'timeout', pid: cp.id });
      const al = allowedIdx(st);
      if (al.length) {
        const r = act(st, cp.id, { t: 'take', idx: al[Math.floor(rand(st) * al.length)], auto: true }, now);
        for (const e of r.ev) ev.push(e);
      }
    }
    return ev;
  }

  /* ---------- 플레이어 시점 ---------- */
  function viewFor(st, pid) {
    if (st.__view) return st.__view; // 참가자: 방장이 보낸 시점 그대로
    const me = st.players[pid], ph = st.phase, s = st.players[st.src];
    let intel = null;
    if (me && me.intel && st.cur === pid && s && me.intel.from === s.id) {
      intel = { from: s.id, none: !!me.intel.none, dl: me.intel.dl || 0, marks: me.intel.items.map(it => ({ idx: s.hand.indexOf(it.card), card: it.card, kind: it.kind })).filter(m => m.idx >= 0) };
    }
    const hv = st.hover && st.cfg.showHover && (st.hover.by === pid || !has(st.players[st.hover.by], 'poker')) ? Object.assign({}, st.hover) : null;
    return {
      mode: 'joker', cfg: st.cfg, me: pid, hand: me ? me.hand.slice() : [], raised: me ? me.raised : null,
      cur: st.cur, src: st.src, turnId: st.turnId, turnStart: st.turnStart, over: st.over, ranks: st.ranks.slice(), loser: st.loser,
      deckSize: st.deckSize, pileCount: st.pile.length, pileTop: st.pile.slice(-6), removedCount: st.removed.length, ver: st.ver,
      stats: JSON.parse(JSON.stringify(st.stats)), augRounds: st.augRounds, takesLeft: st.takesLeft, turnAug: st.turnAug,
      noIdx: st.noCard != null && s ? s.hand.indexOf(st.noCard) : -1, hover: hv, intel,
      jokerAt: me && has(me, 'tracker') ? jokerHolder(st) : null,
      redraw: me && me.redraw ? Object.assign({}, me.redraw) : null,
      augOffer: me && me.augOffers.length ? JSON.parse(JSON.stringify(me.augOffers[0])) : null, augOfferMore: me ? Math.max(0, me.augOffers.length - 1) : 0,
      phase: ph ? { no: ph.no, start: ph.start, grades: ph.grades[pid] ? ph.grades[pid].slice() : null, dl: ph.dl, offers: ph.offers[pid] ? ph.offers[pid].slice() : null,
        rerolled: ph.rerolled[pid] ? ph.rerolled[pid].slice() : null, done: Object.assign({}, ph.done) } : null,
      players: st.players.map(p => ({
        id: p.id, name: p.name, isAI: p.isAI, persona: p.persona, color: p.color, count: p.hand.length,
        status: p.status, place: p.place, away: !!p.away, picking: !!(p.augOffers.length || p.redraw),
        raisedIdx: p.raised != null ? p.hand.indexOf(p.raised) : -1, loser: st.loser === p.id,
        augs: p.augs.map(x => ({ id: x.id, uses: x.uses })), s: Object.assign({}, p.s)
      }))
    };
  }

  function checkCards(st) {
    const all = st.pile.concat(st.removed);
    for (const p of st.players) for (const c of p.hand) all.push(c);
    if (all.length !== st.deckSize) return { ok: false, msg: `카드 수 ${all.length} ≠ ${st.deckSize}` };
    if (new Set(all).size !== all.length) return { ok: false, msg: '중복 카드 발견' };
    for (const c of all) if (!CARDS[c]) return { ok: false, msg: '알 수 없는 카드 ' + c };
    const jh = st.players.filter(p => p.hand.indexOf(JOKER) >= 0);
    if (!st.over && (jh.length !== 1 || jh[0].status !== 'playing')) return { ok: false, msg: '조커 위치 이상' };
    for (const p of st.players) for (let i = 0; i < p.hand.length; i++) if (partnerIdx(st.cfg, p.hand, p.hand[i]) >= 0) return { ok: false, msg: `${p.name} 손에 짝이 남음` };
    return { ok: true };
  }

  /* ---------- AI (자기 시점 view만 사용) ---------- */
  function vAvail(view, id) { const a = view.players[view.me].augs.find(x => x.id === id); return !!a && (AUGS[id].kind !== 'active' || a.uses > 0); }
  function aiPickAug(view, rnd) {
    const ph = view.phase; if (!ph || !ph.offers) return null;
    const vals = ph.offers.map(id => AUGS[id].v + rnd() * 2);
    let lo = 0; vals.forEach((v, i) => { if (v < vals[lo]) lo = i; });
    if (!ph.rerolled[lo] && AUGS[ph.offers[lo]].v <= 3 && rnd() < 0.7) return { t: 'augReroll', idx: lo };
    let hi = 0; vals.forEach((v, i) => { if (v > vals[hi]) hi = i; });
    return { t: 'augPick', idx: hi };
  }
  function aiPickOffer(view, rnd) {
    const o = view.augOffer; if (!o) return null;
    let hi = 0, best = -1;
    o.offers.forEach((id, i) => { const v = AUGS[id].v + rnd() * 2; if (v > best) { best = v; hi = i; } });
    return { t: 'augCardPick', idx: hi };
  }
  function aiChoose(view, rnd) {
    if (view.redraw) return { t: 'redraw', yes: view.redraw.card === JOKER };
    const meP = view.players[view.me], hand = view.hand, cfg = view.cfg;
    const others = view.players.filter(p => p.id !== view.me && p.status === 'playing');
    const src = view.players[view.src];
    if (!src) return null;
    const hasJ = hand.indexOf(JOKER) >= 0;
    const fewest = () => others.slice().sort((a, b) => a.count - b.count || rnd() - 0.5)[0];
    const most = () => others.slice().sort((a, b) => b.count - a.count || rnd() - 0.5)[0];
    const bold = meP.persona === 'aggro' ? 1.3 : meP.persona === 'safe' ? 0.8 : 1;
    if (!view.turnAug && others.length) {
      const av = id => vAvail(view, id);
      if (av('escape') && hand.length <= 2) { const c = hand.find(giftable); if (c != null) return { t: 'aug', id: 'escape', cards: [c] }; }
      if (hasJ && av('passJ')) return { t: 'aug', id: 'passJ', target: fewest().id };
      if (hasJ && av('fateSwap') && most().count - hand.length <= 3) return { t: 'aug', id: 'fateSwap' };
      if (hasJ && av('trade') && rnd() < 0.7 * bold) return { t: 'aug', id: 'trade', target: others[Math.floor(rnd() * others.length)].id };
      if ((av('gift') || av('gift2')) && hand.some(giftable) && rnd() < 0.5 * bold) return { t: 'aug', id: av('gift') ? 'gift' : 'gift2', target: fewest().id };
      if (av('thief') && others.length > 1 && rnd() < 0.35 * bold) return { t: 'aug', id: 'thief', target: most().id };
      if (av('mind') && rnd() < 0.6 * bold) return { t: 'aug', id: 'mind' };
      if (av('see') && rnd() < 0.5 * bold) return { t: 'aug', id: 'see' };
      if (av('peek') && src.count > 1 && rnd() < 0.5 * bold) return { t: 'aug', id: 'peek', idx: Math.floor(rnd() * src.count) };
      if (av('pairSense') && rnd() < 0.2) return { t: 'aug', id: 'pairSense' };
      if (av('double') && !hasJ && rnd() < 0.4 * bold) return { t: 'aug', id: 'double' };
    }
    const allowed = []; for (let i = 0; i < src.count; i++) if (i !== view.noIdx) allowed.push(i);
    if (!allowed.length) allowed.push(0);
    let pool = allowed;
    if (view.intel && view.intel.from === src.id) {
      const good = view.intel.marks.filter(m => m.card !== JOKER && partnerIdx(cfg, hand, m.card) >= 0 && allowed.indexOf(m.idx) >= 0).map(m => m.idx);
      if (good.length) return { t: 'take', idx: good[0] };
      const bad = view.intel.marks.filter(m => m.card === JOKER).map(m => m.idx);
      const safe = allowed.filter(i => bad.indexOf(i) < 0);
      if (safe.length) pool = safe;
    }
    // 튀어나온 카드는 반쯤은 피한다 (함정일 수도, 아닐 수도)
    if (src.raisedIdx >= 0 && pool.length > 1 && rnd() < 0.5) pool = pool.filter(i => i !== src.raisedIdx);
    return { t: 'take', idx: pool[Math.floor(rnd() * pool.length)] };
  }

  /* ---------- 테이블 진행기 ---------- */
  class Table {
    constructor(st, opts) {
      this.st = st;
      this.o = Object.assign({ aiDelay: [800, 1400], seed: 7, aiPick: [900, 2600], hoverAI: true }, opts || {});
      this.rng = makeRng(this.o.seed);
      this.timers = []; this.seen = new Set(); this.listeners = []; this.errors = []; this.paused = false;
      this.sigs = {}; this.hovered = -1;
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
        if (!p.isAI) continue;
        if (p.augOffers.length) this.add(now + this.range([700, 1600]), 'offer', p.augOffers[0].id, p.id, { oid: p.augOffers[0].id });
        // 손패가 바뀌면 섞고, 가끔 한 장을 튀어나오게 든다 (조커를 들었으면 블러핑)
        if (p.status === 'playing') {
          const sig = p.hand.length + ':' + (p.hand.indexOf(JOKER) >= 0);
          if (this.sigs[p.id] !== sig) { this.sigs[p.id] = sig; this.add(now + this.range([300, 900]), 'arr', p.id + '_' + st.ver, p.id); }
        }
      }
      this.timers.sort((a, b) => a.at - b.at);
      while (this.timers.length && this.timers[0].at <= now && !st.over) {
        const t = this.timers.shift();
        const p = st.players[t.pid];
        if (t.kind === 'turn') {
          if (st.phase || st.turnId !== t.tid || st.ver !== t.ver || st.cur !== t.pid || !p.isAI) continue;
          const a = aiChoose(viewFor(st, t.pid), () => this.rng());
          if (!a) continue;
          // 사람이 볼 수 있게, 가져가기 전에 한 번 고르는 척 (손 위치)
          if (a.t === 'take' && this.o.hoverAI && st.cfg.showHover && this.hovered !== st.turnId) {
            this.hovered = st.turnId;
            this.act(t.pid, { t: 'hover', idx: a.idx }, now);
            continue;
          }
          const res = this.act(t.pid, a, now);
          if (!res.ok) {
            this.errors.push('AI 잘못된 행동: ' + res.err + ' ' + JSON.stringify(a));
            const al = allowedIdx(st);
            if (!st.over && st.cur === t.pid && al.length) this.act(t.pid, { t: 'take', idx: al[0] }, now);
          }
        } else if (t.kind === 'pick') {
          if (!st.phase || st.phase.no !== t.no || st.phase.done[t.pid]) continue;
          const a = aiPickAug(viewFor(st, t.pid), () => this.rng());
          const res = a ? this.act(t.pid, a, now) : null;
          if (res && !res.ok) { this.errors.push('AI 증강 선택 오류: ' + res.err); this.act(t.pid, { t: 'augPick', idx: 0 }, now); }
        } else if (t.kind === 'offer') {
          if (!p.augOffers.length || p.augOffers[0].id !== t.oid) continue;
          const res = this.act(t.pid, aiPickOffer(viewFor(st, t.pid), () => this.rng()), now);
          if (!res.ok) this.errors.push('AI 증강 카드 선택 오류: ' + res.err);
        } else if (t.kind === 'arr') {
          if (p.status !== 'playing' || !p.isAI || st.phase) continue;
          this.act(t.pid, { t: 'shuffle' }, now);
          const r = this.rng(), hj = p.hand.indexOf(JOKER) >= 0, sly = p.persona === 'sly' ? 1.5 : 1;
          let up = null;
          if (hj && r < 0.25 * sly) up = JOKER;
          else if (r < 0.5 * sly && p.hand.length > 1) { const nj = p.hand.filter(c => c !== JOKER); up = nj[Math.floor(this.rng() * nj.length)]; }
          if (up != null || p.raised != null) this.act(t.pid, { t: 'raise', card: up }, now);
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
    const tb = new Table(st, Object.assign({ seed: (o.seed || 1) * 31 + 7 }, o.fast ? { aiDelay: [150, 300], aiPick: [200, 400] } : {}));
    let now = 0;
    const maxMs = o.maxMs || 30 * 60 * 1000;
    if (o.onEvent) tb.on(o.onEvent);
    if (o.setup) o.setup(st);
    while (!st.over && now < maxMs) { now += 100; tb.step(now); }
    return { over: st.over, ms: now, turns: st.stats.turns, errors: tb.errors, st };
  }

  root.JokerGame = {
    MODE: 'joker', MAX_PLAYERS, CARDS, JOKER, AUGC, SUITS: O.SUITS, SUIT_SYM: O.SUIT_SYM, SUIT_NAME: O.SUIT_NAME, RANK_LBL: O.RANK_LBL, PERSONA,
    DEFAULT_CFG, AUGS, AUG_POOL, GRADE_NAME, cardName, pairKey, partnerIdx, nextActive, allowedIdx, jokerHolder,
    createGame, act, tick, viewFor, checkCards, aiChoose, aiPickAug, aiPickOffer, Table, simulate, makeRng, has, augAvail, augOf
  };
})(typeof window !== 'undefined' ? window : globalThis);
