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
  const BJ = 52, CJ = 53;
  const CARDS = [];
  for (let i = 0; i < 52; i++) CARDS.push({ id: i, s: SUITS[Math.floor(i / 13)], r: (i % 13) + 1, joker: null });
  CARDS.push({ id: BJ, s: null, r: 0, joker: 'B' });
  CARDS.push({ id: CJ, s: null, r: 0, joker: 'C' });
  const PERSONA = { aggro: '공격형', safe: '안전형', sly: '눈치형' };

  const DEFAULT_CFG = {
    handSize: 7, handSizeBig: 5, bigThreshold: 7,
    limit: 0,               // 파산 손패 (0 = 파산 없음)
    endOnFirst: false,
    timeLimit: 12,          // 분, 0 = 끔. 시간이 되면 남은 사람은 손패 적은 순
    endAtRemain: 2,         // 남은 사람이 이 수 이하가 되면 종료 (0 = 끔, 시작 인원보다 적을 때만)
    atk2: true, atkA: true, jokers: true, def3: true, J: true, Q: true, K: true, seven: true,
    bjVal: 5, cjVal: 7,
    counterCross: true,     // 2↔A 교차 받아치기
    jokerOnlyJoker: true,   // 조커 공격은 조커로만 받아치기
    anyAfterJoker: true,    // 조커(공격 처리 후) 위에는 아무 카드
    sevenAnytime: false,    // 7은 무늬/숫자 안 맞아도 낼 수 있음
    finishOnSpecial: true,  // 특수 카드로 끝내기 허용
    oneCardSec: 3, oneCardPenalty: 2,
    turnSec: 30            // 사람 턴 제한(0 = 끔)
  };

  function cardName(id) {
    const c = CARDS[id];
    if (!c) return '?';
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

  /* ---------- 카드 성질 ---------- */
  function isAttack(cfg, c) {
    if (c.joker) return true;
    if (c.r === 2) return !!cfg.atk2;
    if (c.r === 1) return !!cfg.atkA;
    return false;
  }
  function attackVal(cfg, c) {
    if (c.joker) return c.joker === 'B' ? cfg.bjVal : cfg.cjVal;
    if (c.r === 2) return 2;
    if (c.r === 1) return c.s === 'S' ? 5 : 3;
    return 0;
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
  function isDefense(cfg, c, top) {
    return !!cfg.def3 && !c.joker && c.r === 3 && !top.joker && top.r === 2 && c.s === top.s;
  }

  /* ctx = {cfg, top, eff, attack, handLen} : 공개 정보만으로 판정 (AI도 같은 함수 사용) */
  function canPlay(ctx, cid) {
    const cfg = ctx.cfg, c = CARDS[cid], top = CARDS[ctx.top];
    if (!c || !top) return false;
    if (!cfg.finishOnSpecial && ctx.handLen === 1 && isSpecial(cfg, c)) return false;
    if (ctx.attack > 0) {
      if (isDefense(cfg, c, top)) return true;
      if (!isAttack(cfg, c)) return false;
      if (top.joker) return cfg.jokerOnlyJoker ? !!c.joker : true;
      if (c.joker) return true;
      if (!cfg.counterCross && c.r !== top.r) return false;
      return c.s === top.s || c.r === top.r;
    }
    if (c.joker) return true;
    const e = ctx.eff;
    if (e.any) return true;
    if (c.r === 7 && cfg.seven && cfg.sevenAnytime) return true;
    return c.s === e.s || c.r === e.r;
  }

  function ctxFor(st, pid) {
    return { cfg: st.cfg, top: st.discard[st.discard.length - 1], eff: st.eff, attack: st.attack, handLen: st.players[pid].hand.length };
  }
  function legalCards(st, pid) {
    const p = st.players[pid];
    if (!p || st.over || st.cur !== pid || p.status !== 'playing') return [];
    const ctx = ctxFor(st, pid);
    return p.hand.filter(id => canPlay(ctx, id));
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
  function beginTurn(st, idx, now, ev) {
    st.cur = idx; st.turnId++; st.turnStart = now; st.stats.turns++;
    ev.push({ t: 'turn', pid: idx, turnId: st.turnId });
  }

  function createGame(cfgIn, specs, seed, now) {
    const cfg = Object.assign({}, DEFAULT_CFG, cfgIn || {});
    const st = {
      v: 1, cfg, rs: (seed | 0) || 1, players: [], draw: [], discard: [], cur: 0, dir: 1, attack: 0,
      eff: { s: null, r: null, any: false }, turnId: 0, turnStart: now || 0, over: false, ranks: [], bankruptOrder: [],
      stats: { maxAttack: 0, maxAttackBy: -1, turns: 0, plays: 0, draws: 0, callouts: 0, startAt: now || 0, endAt: 0 },
      idle: 0, deckSize: 0, seq: 0, stalemate: false
    };
    const deck = [];
    for (let i = 0; i < 52; i++) deck.push(i);
    if (cfg.jokers) deck.push(BJ, CJ);
    st.deckSize = deck.length;
    shuffle(st, deck);
    specs.forEach((s, i) => st.players.push({
      id: i, name: s.name, isAI: !!s.isAI, persona: s.persona || 'safe', color: s.color || '#888',
      hand: [], status: 'playing', oc: null, place: 0, played: 0
    }));
    const hs = specs.length >= cfg.bigThreshold ? cfg.handSizeBig : cfg.handSize;
    for (let k = 0; k < hs; k++) for (const p of st.players) p.hand.push(deck.pop());
    // 첫 카드: 특수 카드면 다시 섞고 뒤집기
    for (let guard = 0; guard < 500; guard++) {
      const id = deck.pop(); const c = CARDS[id];
      if (!c.joker && [4, 5, 6, 8, 9, 10].indexOf(c.r) >= 0) { st.discard.push(id); st.eff = { s: c.s, r: c.r, any: false }; break; }
      deck.push(id); shuffle(st, deck);
    }
    if (!st.discard.length) { const id = deck.pop(); st.discard.push(id); const c = CARDS[id]; st.eff = { s: c.s, r: c.r, any: !!c.joker }; }
    st.draw = deck;
    st.cur = Math.floor(rand(st) * st.players.length);
    st.turnId = 1; st.stats.turns = 1;
    return st;
  }

  function drawCards(st, p, n, ev) {
    const got = [];
    for (let k = 0; k < n; k++) {
      if (st.draw.length === 0) {
        if (st.discard.length > 1) {
          const top = st.discard.pop();
          const rest = st.discard;
          st.discard = [top];
          shuffle(st, rest);
          st.draw = rest;
          ev.push({ t: 'reshuffle', n: rest.length });
        } else break;
      }
      const id = st.draw.pop();
      p.hand.push(id); got.push(id);
    }
    return got;
  }

  function finishPlayer(st, p, ev) {
    p.status = 'done'; p.oc = null;
    st.ranks.push(p.id); p.place = st.ranks.length;
    ev.push({ t: 'finish', pid: p.id, place: p.place });
  }
  function bankrupt(st, p, ev) {
    p.status = 'bankrupt'; p.oc = null;
    const cards = p.hand.splice(0);
    shuffle(st, cards);
    st.draw = cards.concat(st.draw); // 뽑는 더미 아래(배열 앞쪽)에 넣기
    st.bankruptOrder.push(p.id);
    ev.push({ t: 'bankrupt', pid: p.id, n: cards.length });
  }
  function finalize(st, ev, now, reason) {
    const rest = st.players.filter(p => p.status === 'playing')
      .sort((a, b) => a.hand.length - b.hand.length || a.id - b.id);
    for (const p of rest) { st.ranks.push(p.id); p.place = st.ranks.length; }
    for (let i = st.bankruptOrder.length - 1; i >= 0; i--) {
      const p = st.players[st.bankruptOrder[i]]; st.ranks.push(p.id); p.place = st.ranks.length;
    }
    st.over = true; st.stats.endAt = now || 0;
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

  function fail(err) { return { ok: false, err, ev: [] }; }

  /* ---------- 액션 처리 (모든 요청을 규칙으로 다시 검사) ---------- */
  function act(st, pid, a, now) {
    const ev = [];
    if (st.over) return fail('게임이 끝났습니다');
    const p = st.players[pid];
    if (!p || !a) return fail('잘못된 요청');
    const cfg = st.cfg;
    switch (a.t) {
      case 'play': {
        if (st.cur !== pid) return fail('차례가 아닙니다');
        if (p.status !== 'playing') return fail('참가 중이 아닙니다');
        const hi = p.hand.indexOf(a.card);
        if (hi < 0) return fail('손패에 없는 카드');
        if (!canPlay(ctxFor(st, pid), a.card)) return fail('낼 수 없는 카드');
        const c = CARDS[a.card];
        let suit = null;
        if (!c.joker && c.r === 7 && cfg.seven) suit = SUITS.indexOf(a.suit) >= 0 ? a.suit : c.s;
        p.hand.splice(hi, 1); st.discard.push(a.card); st.idle = 0; st.stats.plays++; p.played++;
        ev.push({ t: 'play', pid, card: a.card, suit });
        let skip = false, again = false;
        if (st.attack > 0 && !isAttack(cfg, c)) { ev.push({ t: 'block', pid, amount: st.attack }); st.attack = 0; }
        if (isAttack(cfg, c)) {
          const add = attackVal(cfg, c); st.attack += add;
          if (st.attack > st.stats.maxAttack) { st.stats.maxAttack = st.attack; st.stats.maxAttackBy = pid; }
          ev.push({ t: 'attack', pid, add, total: st.attack });
        }
        if (c.joker) { if (cfg.anyAfterJoker) st.eff = { s: null, r: null, any: true }; }
        else if (suit) { st.eff = { s: suit, r: 7, any: false }; ev.push({ t: 'suit', pid, suit }); }
        else st.eff = { s: c.s, r: c.r, any: false };
        if (!c.joker) {
          if (c.r === 11 && cfg.J) skip = true;
          if (c.r === 12 && cfg.Q) { st.dir *= -1; ev.push({ t: 'reverse', pid, dir: st.dir }); if (activeCount(st) === 2) skip = true; }
          if (c.r === 13 && cfg.K) again = true;
        }
        if (p.hand.length === 1) { p.oc = { st: 'win', dl: now + cfg.oneCardSec * 1000, id: ++st.seq }; ev.push({ t: 'oneWindow', pid }); }
        else p.oc = null;
        if (p.hand.length === 0) finishPlayer(st, p, ev);
        if (checkOver(st, ev, now)) return { ok: true, ev };
        if (skip) ev.push({ t: 'skip', pid, target: nextIdx(st, pid, 1) });
        if (again && p.status === 'playing') { ev.push({ t: 'again', pid }); beginTurn(st, pid, now, ev); }
        else beginTurn(st, nextIdx(st, pid, skip ? 2 : 1), now, ev);
        return { ok: true, ev };
      }
      case 'draw': {
        if (st.cur !== pid) return fail('차례가 아닙니다');
        if (p.status !== 'playing') return fail('참가 중이 아닙니다');
        const attacked = st.attack > 0;
        const n = attacked ? st.attack : 1;
        st.attack = 0;
        const got = drawCards(st, p, n, ev);
        st.stats.draws++;
        ev.push({ t: 'draw', pid, n: got.length, want: n, cards: got, attacked, auto: !!a.auto });
        if (got.length === 0) st.idle++; else st.idle = 0;
        if (p.hand.length !== 1) p.oc = null;
        if (cfg.limit > 0 && p.hand.length >= cfg.limit) bankrupt(st, p, ev);
        if (checkOver(st, ev, now)) return { ok: true, ev };
        if (st.idle >= activeCount(st) * 2) { st.stalemate = true; finalize(st, ev, now, 'stalemate'); return { ok: true, ev }; }
        beginTurn(st, nextIdx(st, pid, 1), now, ev);
        return { ok: true, ev };
      }
      case 'declare': {
        if (!p.oc || p.oc.st !== 'win' || p.hand.length !== 1) return fail('지금은 선언할 수 없습니다');
        p.oc.st = 'ok';
        ev.push({ t: 'oneCard', pid });
        return { ok: true, ev };
      }
      case 'callout': {
        const tg = st.players[a.target];
        if (!tg || tg.id === pid) return fail('잘못된 대상');
        if (p.status === 'bankrupt') return fail('파산한 플레이어');
        if (!tg.oc || tg.oc.st !== 'vul') return fail('지적할 수 없습니다');
        tg.oc = null;
        const got = drawCards(st, tg, cfg.oneCardPenalty, ev);
        st.stats.callouts++;
        ev.push({ t: 'callout', pid, target: tg.id, n: got.length, cards: got });
        if (cfg.limit > 0 && tg.hand.length >= cfg.limit) {
          bankrupt(st, tg, ev);
          if (checkOver(st, ev, now)) return { ok: true, ev };
          if (st.cur === tg.id) beginTurn(st, nextIdx(st, tg.id, 1), now, ev);
        }
        return { ok: true, ev };
      }
      default: return fail('알 수 없는 요청');
    }
  }

  /* 시간 경과 처리: 원카드 선언 마감, 사람 턴 제한 */
  function tick(st, now) {
    const ev = [];
    if (st.over) return ev;
    for (const p of st.players) {
      if (p.oc && p.oc.st === 'win' && now >= p.oc.dl) { p.oc.st = 'vul'; ev.push({ t: 'oneVul', pid: p.id }); }
    }
    if (st.cfg.timeLimit > 0 && now - st.stats.startAt >= st.cfg.timeLimit * 60000) { finalize(st, ev, now, 'time'); return ev; }
    const cp = st.players[st.cur];
    if (st.cfg.turnSec > 0 && cp && !cp.isAI && cp.status === 'playing' && now - st.turnStart >= st.cfg.turnSec * 1000) {
      ev.push({ t: 'timeout', pid: cp.id });
      const r = act(st, cp.id, { t: 'draw', auto: true }, now);
      for (const e of r.ev) ev.push(e);
    }
    return ev;
  }

  /* 플레이어 시점 (남의 손패는 장수만) — AI 판단과 멀티 스냅샷이 이것만 사용 */
  function viewFor(st, pid) {
    return {
      cfg: st.cfg, me: pid, hand: st.players[pid] ? st.players[pid].hand.slice() : [],
      top: st.discard[st.discard.length - 1], discardTop: st.discard.slice(-5), discardCount: st.discard.length,
      drawCount: st.draw.length, eff: Object.assign({}, st.eff), attack: st.attack, dir: st.dir, cur: st.cur,
      turnId: st.turnId, turnStart: st.turnStart, over: st.over, ranks: st.ranks.slice(), deckSize: st.deckSize,
      stats: Object.assign({}, st.stats), stalemate: st.stalemate,
      players: st.players.map(p => ({
        id: p.id, name: p.name, isAI: p.isAI, persona: p.persona, color: p.color, count: p.hand.length,
        status: p.status, place: p.place, oc: p.oc ? { st: p.oc.st, dl: p.oc.dl } : null
      }))
    };
  }

  function checkCards(st) {
    const all = st.draw.concat(st.discard);
    for (const p of st.players) for (const c of p.hand) all.push(c);
    if (all.length !== st.deckSize) return { ok: false, msg: `카드 수 ${all.length} ≠ ${st.deckSize}` };
    const set = new Set(all);
    if (set.size !== st.deckSize) return { ok: false, msg: '중복 카드 발견' };
    for (const c of all) if (!CARDS[c]) return { ok: false, msg: '알 수 없는 카드 ' + c };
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
  function aiChoose(view, rnd) {
    const cfg = view.cfg, hand = view.hand, me = view.players[view.me];
    const ctx = { cfg, top: view.top, eff: view.eff, attack: view.attack, handLen: hand.length };
    const legal = hand.filter(id => canPlay(ctx, id));
    if (!legal.length) return { t: 'draw' };
    const persona = me.persona;
    const nextCount = view.players[nextFromView(view, view.me, 1)].count;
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
          const ctx2 = { cfg, top: id, eff: { s: c.s, r: 13, any: false }, attack: 0, handLen: rest.length };
          s += rest.some(x => canPlay(ctx2, x)) ? 3 : -2;
        }
        if (!c.joker && c.r === 7 && cfg.seven) s -= 1.5;
        if (c.joker) s -= 1;
      }
      if (s > bs) { bs = s; best = id; }
    }
    const c = CARDS[best];
    const out = { t: 'play', card: best };
    if (!c.joker && c.r === 7 && cfg.seven) {
      const cnt = { S: 0, H: 0, D: 0, C: 0 };
      hand.forEach(x => { if (x !== best) { const d = CARDS[x]; if (d.s) cnt[d.s]++; } });
      out.suit = SUITS.reduce((a, b) => (cnt[b] > cnt[a] ? b : a), c.s);
    }
    return out;
  }

  /* ---------- 테이블 진행기: AI 예약·원카드 반응·검증. UI와 시뮬레이션이 공유 ---------- */
  class Table {
    constructor(st, opts) {
      this.st = st;
      this.o = Object.assign({ aiDelay: [600, 1000], aiReact: [450, 1500], aiMiss: 0.08, seed: 7 }, opts || {});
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
      const cp = st.players[st.cur];
      if (cp.isAI && cp.status === 'playing') this.add(now + this.range(this.o.aiDelay), 'turn', st.turnId, cp.id);
      for (const p of st.players) {
        if (p.isAI && p.oc && p.oc.st === 'win') {
          if (this.rng() > this.o.aiMiss) this.add(now + this.range([250, 1800]), 'decl', p.oc.id, p.id);
          else this.seen.add('decl:' + p.oc.id);
        }
        if (p.oc && p.oc.st === 'vul') {
          for (const q of st.players) {
            if (q.isAI && q.id !== p.id && q.status !== 'bankrupt')
              this.add(now + this.range(this.o.aiReact), 'call', p.oc.id + '_' + q.id, q.id, { target: p.id, ocid: p.oc.id });
          }
        }
      }
      this.timers.sort((a, b) => a.at - b.at);
      while (this.timers.length && this.timers[0].at <= now && !st.over) {
        const t = this.timers.shift();
        if (t.kind === 'turn') {
          if (st.turnId !== t.key || st.cur !== t.pid || !st.players[t.pid].isAI) continue;
          const a = aiChoose(viewFor(st, t.pid), () => this.rng());
          const res = this.act(t.pid, a, now);
          if (!res.ok) { this.errors.push('AI 잘못된 행동: ' + res.err); this.act(t.pid, { t: 'draw' }, now); }
        } else if (t.kind === 'decl') {
          const p = st.players[t.pid];
          if (p.oc && p.oc.id === t.key && p.oc.st === 'win') this.act(t.pid, { t: 'declare' }, now);
        } else if (t.kind === 'call') {
          const tg = st.players[t.target];
          if (tg.oc && tg.oc.id === t.ocid && tg.oc.st === 'vul' && st.players[t.pid].status !== 'bankrupt') this.act(t.pid, { t: 'callout', target: t.target }, now);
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
    const tb = new Table(st, { seed: (o.seed || 1) * 31 + 7 });
    let now = 0, steps = 0;
    const maxMs = o.maxMs || 60 * 60 * 1000;
    if (o.onEvent) tb.on(o.onEvent);
    while (!st.over && now < maxMs) { now += 100; tb.step(now); steps++; }
    return { over: st.over, ms: now, turns: st.stats.turns, errors: tb.errors, st, stalemate: st.stalemate };
  }

  root.OneCard = {
    SUITS, SUIT_SYM, SUIT_NAME, RANK_LBL, CARDS, BJ, CJ, PERSONA, DEFAULT_CFG,
    cardName, isAttack, attackVal, isSpecial, isDefense, canPlay, ctxFor, legalCards, activeCount, nextIdx,
    createGame, act, tick, viewFor, checkCards, aiChoose, Table, simulate, makeRng
  };
})(typeof window !== 'undefined' ? window : globalThis);
