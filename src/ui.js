/* ===================== 증강 원카드 — 화면/연출 ===================== */
(function () {
  'use strict';
  let E = window.OneCard; // 모드에 따라 OneCard / JokerGame (v14~)
  const $ = s => document.querySelector(s);
  const root = $('#root');
  const COLORS = ['#ff6b6b', '#4dabf7', '#51cf66', '#fab005', '#cc5de8', '#ff922b', '#20c997', '#f06595', '#845ef7', '#82c91e'];
  const AI_NAMES = ['호랑이', '토끼', '여우', '곰돌이', '펭귄', '부엉이', '수달', '고양이', '판다'];
  const PERSONAS = ['aggro', 'safe', 'sly'];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('aoc_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('aoc_' + k, JSON.stringify(v)); } catch (e) { } }
  };
  const params = new URLSearchParams(location.search);
  const BOT = params.get('bot') === '1';

  const S = {
    name: store.get('name', ''), aiN: store.get('aiN', 3),
    cfg: Object.assign({}, E.DEFAULT_CFG, (function () { const c = store.get('cfg', {}); const ver = store.get('cfgv', 1); if (ver < 2) delete c.limit; if (ver < 3) ['bjVal', 'cjVal', 'twoVal', 'aceVal', 'spadeAVal', 'twoCounter', 'aceCounter', 'jokerCounter', 'counterWeak'].forEach(k => delete c[k]); if (ver < 4) { delete c.oneCardPenalty; delete c.oneCardRace; store.set('cfg', c); store.set('cfgv', 4); } return c; })()),
    personas: store.get('personas', []), fast: store.get('fast', false),
    mode: store.get('mode', 'onecard') === 'joker' ? 'joker' : 'onecard', jcfg: Object.assign({}, window.JokerGame.DEFAULT_CFG, store.get('jcfg', {}), { mode: 'joker' }),
    vol: store.get('vol', 0.6), mute: store.get('mute', false), roomTotal: store.get('roomTotal', 4), cls: store.get('cls', '')
  };
  if (params.get('mode') === 'joker' || params.get('mode') === 'onecard') S.mode = params.get('mode');
  const capOf = m => (m === 'joker' ? 8 : 10);
  const curCfg = () => (S.mode === 'joker' ? S.jcfg : S.cfg);
  if (params.get('n')) S.aiN = Math.max(1, Math.min(capOf(S.mode) - 1, (+params.get('n') || 4) - 1));
  S.aiN = Math.min(S.aiN, capOf(S.mode) - 1);
  if (params.get('fast') === '1') S.fast = true;
  if (params.get('first') === '1') S.cfg.endOnFirst = true;

  let lastTick = -1;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = '증강 원카드'; });
  let st = null, table = null, me = 0, loopId = 0, dealing = false, scale = 1, resultShown = false, warned1 = false;
  const handEls = new Map();
  const seatEls = [];
  window.__aoc = { get st() { return st; }, get table() { return table; }, get me() { return me; }, get net() { return NET; }, errors: [], startGame: () => startGame(), render: () => render(), ev: evs => onEvents(evs) };
  window.addEventListener('error', e => window.__aoc.errors.push(String(e.message)));

  /* ---------------- 화면 맞춤 ---------------- */
  function fit() {
    scale = Math.min(window.innerWidth / 1600, window.innerHeight / 1000);
    root.style.transform = `scale(${scale})`;
  }
  window.addEventListener('resize', fit); fit();
  ['#root', '#game', '#tableArea'].forEach(q => { const el = document.querySelector(q); if (el) el.addEventListener('scroll', () => { el.scrollTop = 0; el.scrollLeft = 0; }); });

  /* ---------------- 효과음 (Web Audio 합성) ---------------- */
  const SFX = {
    ctx: null, master: null, nb: null,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination); this.apply();
        const len = this.ctx.sampleRate * 0.5; this.nb = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.nb.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { this.ctx = null; }
    },
    apply() { if (this.master) this.master.gain.value = S.mute ? 0 : S.vol; },
    noise(dur, freq, q, gain, delay) {
      if (!this.ctx) return; const t = this.ctx.currentTime + (delay || 0);
      const s = this.ctx.createBufferSource(); s.buffer = this.nb;
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
      const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      s.connect(f); f.connect(g); g.connect(this.master); s.start(t); s.stop(t + dur + 0.02);
    },
    tone(freq, dur, type, gain, delay, slide) {
      if (!this.ctx) return; const t = this.ctx.currentTime + (delay || 0);
      const o = this.ctx.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
      const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.02);
    },
    flip() { this.noise(0.07, 2600, 0.9, 0.55); this.noise(0.04, 900, 1, 0.3, 0.03); },
    draw(n) { for (let i = 0; i < Math.min(n || 1, 6); i++) this.noise(0.09, 1700, 0.7, 0.35, i * 0.07); },
    shuffle() { for (let i = 0; i < 14; i++) this.noise(0.05, 2000 + Math.random() * 1200, 1.2, 0.3, i * 0.035); },
    attack(n) { this.tone(140, 0.28, 'square', 0.25, 0, 60); this.noise(0.2, 300, 0.7, 0.5); if (n >= 6) this.tone(90, 0.4, 'sawtooth', 0.2, 0.08, 40); },
    one() { this.tone(880, 0.12, 'triangle', 0.4); this.tone(1320, 0.22, 'triangle', 0.35, 0.1); },
    stamp() { this.tone(110, 0.25, 'sawtooth', 0.35, 0, 70); this.noise(0.12, 700, 0.8, 0.6); },
    turn() { this.tone(660, 0.09, 'sine', 0.25); this.tone(990, 0.12, 'sine', 0.2, 0.08); },
    win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.25, 'triangle', 0.35, i * 0.12)); [784, 1047, 1318].forEach(f => this.tone(f, 0.9, 'triangle', 0.22, 0.55)); for (let i = 0; i < 8; i++) this.noise(0.08, 6000, 1, 0.12, 0.6 + i * 0.07); },
    bad() { this.tone(300, 0.3, 'sawtooth', 0.25, 0, 120); },
    click() { this.tone(620, 0.05, 'sine', 0.2); },
    skip() { this.noise(0.18, 3200, 0.6, 0.35); this.tone(880, 0.12, 'sine', 0.2, 0.02, 1400); },
    reverse() { this.tone(500, 0.25, 'triangle', 0.25, 0, 900); this.tone(900, 0.25, 'triangle', 0.2, 0.12, 500); },
    again() { this.tone(784, 0.1, 'square', 0.15); this.tone(1046, 0.16, 'square', 0.15, 0.09); },
    seven() { [1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.18, 'sine', 0.18, i * 0.05)); },
    block() { this.tone(1200, 0.06, 'square', 0.2); this.noise(0.25, 4500, 2, 0.35, 0.01); this.tone(600, 0.3, 'triangle', 0.2, 0.02, 450); },
    tick(n) { this.tone(n <= 2 ? 1320 : 990, 0.06, 'square', 0.12); },
    hit(n) { this.tone(70, 0.5, 'sawtooth', 0.35, 0, 35); this.noise(0.4, 250, 0.6, 0.6); if (n >= 9) this.noise(0.6, 120, 0.4, 0.6, 0.12); },
    aug(g) { const base = g === 'P' ? 523 : g === 'G' ? 440 : 392; [0, 4, 7, 12].forEach((k, i) => this.tone(base * Math.pow(2, k / 12), 0.18, 'triangle', 0.28, i * 0.06)); this.noise(0.3, 5000, 0.5, 0.15, 0.05); },
    augPhase() { [0, 7, 12, 16, 19].forEach((k, i) => this.tone(392 * Math.pow(2, k / 12), 0.22, 'sine', 0.25, i * 0.07)); }
  };
  document.addEventListener('pointerdown', () => SFX.init(), { once: false });

  /* ---------------- 카드 그리기 ---------------- */
  const PIPS = {
    2: [[50, 20], [50, 80]], 3: [[50, 20], [50, 50], [50, 80]], 4: [[30, 20], [70, 20], [30, 80], [70, 80]],
    5: [[30, 20], [70, 20], [50, 50], [30, 80], [70, 80]], 6: [[30, 20], [70, 20], [30, 50], [70, 50], [30, 80], [70, 80]],
    7: [[30, 20], [70, 20], [50, 35], [30, 50], [70, 50], [30, 80], [70, 80]],
    8: [[30, 20], [70, 20], [50, 35], [30, 50], [70, 50], [50, 65], [30, 80], [70, 80]],
    9: [[30, 20], [70, 20], [30, 40], [70, 40], [50, 50], [30, 60], [70, 60], [30, 80], [70, 80]],
    10: [[30, 20], [70, 20], [50, 30], [30, 40], [70, 40], [30, 60], [70, 60], [50, 70], [30, 80], [70, 80]]
  };
  function cardEl(id, faceUp) {
    const d = document.createElement('div');
    if (faceUp === false) { d.className = 'card back'; return d; }
    const c = E.CARDS[id];
    if (c.joker) {
      d.className = 'card joker ' + (c.joker === 'B' ? 'bj' : 'cj');
      d.innerHTML = E.MODE === 'joker' ? `<div class="jv">JOKER</div><div class="jk"><div class="star">★</div><div class="t">조커</div><div class="t" style="font-size:22px">🤡</div></div>`
        : `<div class="jv">JOKER</div><div class="jk"><div class="star">★</div><div class="t">${c.joker === 'B' ? '흑백' : '컬러'} 조커</div><div class="t" style="font-size:16px">+${c.joker === 'B' ? S.cfg.bjVal : S.cfg.cjVal}</div></div>`;
    } else if (c.aug) {
      d.className = 'card augc';
      d.innerHTML = `<div class="ai">✨</div><div class="at">증강 카드</div>`;
    } else {
      const red = c.s === 'H' || c.s === 'D', sym = E.SUIT_SYM[c.s], lb = E.RANK_LBL[c.r];
      d.className = 'card' + (red ? ' red' : '');
      let center;
      if (c.r >= 11) center = `<div class="face"><b>${lb}</b><i>${sym}</i></div>`;
      else if (c.r === 1) center = `<div class="pip" style="font-size:${c.s === 'S' ? 84 : 66}px">${sym}</div>`;
      else center = PIPS[c.r].map(([x, y]) => `<span style="position:absolute;left:${x}%;top:${y}%;transform:translate(-50%,-50%)${y > 50 ? ' rotate(180deg)' : ''};font-size:22px;line-height:1">${sym}</span>`).join('');
      d.innerHTML = `<div class="idx tl"><b>${lb}</b><i>${sym}</i></div>${center}<div class="idx br"><b>${lb}</b><i>${sym}</i></div>`;
    }
    d.dataset.id = id;
    return d;
  }
  function cardLbl(id) {
    const c = E.CARDS[id];
    if (c.joker) return `<b style="color:${c.joker === 'B' ? '#212529' : '#e03131'}">${E.cardName(id)}</b>`;
    return `<b style="color:${c.s === 'H' || c.s === 'D' ? '#d6303a' : '#1d2452'}">${E.cardName(id)}</b>`;
  }
  const tiltOf = id => ((id * 37) % 13) - 6;
  function sortKey(id) {
    const c = E.CARDS[id];
    if (c.joker) return 1000 + id;
    const rk = c.r === 1 ? 14 : c.r;
    return E.SUITS.indexOf(c.s) * 20 + rk;
  }

  /* ---------------- 로비 ---------------- */
  const OPT_DEF = [
    { h: '진행' },
    { k: 'endOnFirst', l: '1명 나오면 즉시 종료' },
    { k: 'timeLimit', l: '시간 제한', o: [0, 8, 10, 12, 15, 20], u: '분', z: '끔' },
    { k: 'endAtRemain', l: '남은 인원 종료', o: [0, 2, 3], u: '명', z: '끔' },
    { k: 'limit', l: '파산', o: [0, 20, 25, 30], u: '장 이상', z: '없음' },
    { k: 'turnSec', l: '턴 제한', o: [0, 15, 20, 30, 45, 60], u: '초', z: '끔' },
    { k: 'oneCardRace', l: '원카드는 먼저 외치는 사람이 이김' },
    { k: 'oneCardSec', l: '(끔일 때) 본인 유예', o: [2, 3, 4, 5, 6], u: '초' },
    { k: 'oneCardPenalty', l: '원카드 벌칙', o: [1, 2, 3], u: '장' },
    { k: 'augments', l: '✨ 증강 사용' },
    { h: '특수 카드' },
    { k: 'atk2', l: '2 공격 (+2)' }, { k: 'atkA', l: 'A 공격 (+3)' },
    { k: 'jokers', l: '조커 공격 (+5)' }, { k: 'counterWeak', l: '받아칠 땐 약하게 (2 +1 · A +2 · 조커 +3)' }, { k: 'def3', l: '3 방어 (같은 무늬 2)' },
    { k: 'J', l: 'J 건너뛰기' }, { k: 'Q', l: 'Q 방향 반대' }, { k: 'K', l: 'K 한 번 더' }, { k: 'seven', l: '7 무늬 바꾸기' },
    { h: '세부 규칙' },
    { k: 'counterCross', l: '2↔A 교차 받아치기' }, { k: 'jokerOnlyJoker', l: '조커 공격은 조커로만' },
    { k: 'anyAfterJoker', l: '조커 다음엔 아무 카드' }, { k: 'sevenAnytime', l: '7은 언제든 낼 수 있음' },
    { k: 'finishOnSpecial', l: '특수 카드로 끝내기 허용' },
    { k: 'autoRecycle', l: '버린 카드 자동 회수 (최근 한 바퀴만 남김)' },
    { k: 'extraDeck', l: '카드가 모자라면 새 덱 추가 (최대 5덱)' },
    { h: '화면' }, { k: '_fast', l: 'AI 빠르게' }
  ];
  function buildOpts() {
    const box = $('#opts'); box.innerHTML = '';
    const cfgT = curCfg();
    const sw = document.createElement('div'); sw.className = 'modeSw';
    sw.innerHTML = `<button data-m="onecard" class="${S.mode === 'onecard' ? 'on' : ''}">🃏 원카드</button><button data-m="joker" class="${S.mode === 'joker' ? 'on' : ''}">🤡 조커잡기</button>`;
    sw.querySelectorAll('button').forEach(b => b.onclick = () => setLobbyMode(b.dataset.m));
    box.appendChild(sw);
    for (const d of (S.mode === 'joker' ? optDefJ() : OPT_DEF)) {
      if (d.h) { const h = document.createElement('div'); h.className = 'optH'; h.textContent = d.h; box.appendChild(h); continue; }
      const lab = document.createElement('label'); lab.className = 'opt';
      if (d.o) {
        const sel = document.createElement('select');
        d.o.forEach(v => { const o = document.createElement('option'); o.value = v; o.textContent = (v === 0 && d.z) ? d.z : v + d.u; sel.appendChild(o); });
        sel.value = cfgT[d.k];
        sel.onchange = () => { cfgT[d.k] = +sel.value; saveLobby(); };
        lab.append(d.l + ' ', sel);
      } else {
        const cb = document.createElement('input'); cb.type = 'checkbox';
        cb.checked = d.k === '_fast' ? S.fast : !!cfgT[d.k];
        cb.onchange = () => { if (d.k === '_fast') S.fast = cb.checked; else cfgT[d.k] = cb.checked; saveLobby(); };
        const sp = document.createElement('span'); sp.textContent = d.l;
        lab.append(cb, sp);
      }
      box.appendChild(lab);
    }
  }
  function buildSeatPreview() {
    const box = $('#seatPreview'); box.innerHTML = '';
    $('#aiN').textContent = S.aiN;
    const meDiv = document.createElement('div'); meDiv.className = 'pv';
    meDiv.innerHTML = `<i style="background:${COLORS[0]}">1</i>${esc(S.name || '나')}`;
    box.appendChild(meDiv);
    for (let i = 0; i < S.aiN; i++) {
      const d = document.createElement('div'); d.className = 'pv';
      d.innerHTML = `<i style="background:${COLORS[i + 1]}">${i + 2}</i>${AI_NAMES[i]} `;
      if (S.mode === 'joker') { box.appendChild(d); continue; }
      const sel = document.createElement('select');
      [['rand', '랜덤'], ['aggro', '공격형'], ['safe', '안전형'], ['sly', '눈치형']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); });
      sel.value = S.personas[i] || 'rand';
      sel.onchange = () => { S.personas[i] = sel.value; saveLobby(); };
      d.appendChild(sel); box.appendChild(d);
    }
  }
  function saveLobby() {
    if (typeof NET !== 'undefined' && NET.role === 'host' && NET.inRoom) setTimeout(() => NET.broadcastRoom(), 0);
    store.set('name', S.name); store.set('aiN', S.aiN); store.set('cfg', S.cfg); store.set('personas', S.personas); store.set('fast', S.fast);
    store.set('mode', S.mode); store.set('jcfg', S.jcfg);
  }
  $('#inName').value = S.name;
  $('#inName').oninput = () => { S.name = $('#inName').value.trim().slice(0, 8); saveLobby(); buildSeatPreview(); };
  $('#aiMinus').onclick = () => { S.aiN = Math.max(1, S.aiN - 1); saveLobby(); buildSeatPreview(); SFX.click(); };
  $('#aiPlus').onclick = () => { S.aiN = Math.min(capOf(S.mode) - 1, S.aiN + 1); saveLobby(); buildSeatPreview(); SFX.click(); };
  $('#btnStart').onclick = () => { SFX.init(); startGame(); };
  $('#btnHost').onclick = () => { SFX.init(); NET.browse(); };
  $('#btnRules0').onclick = () => showRules(curCfg());
  buildOpts(); buildSeatPreview(); applyLobbyMode();

  /* ---------------- 모달 ---------------- */
  let modalKind = null;
  function openModal(html, kind) { $('#modalBox').innerHTML = html; $('#modal').classList.remove('hidden'); modalKind = kind || 'info'; }
  function closeModal() { $('#modal').classList.add('hidden'); $('#modalBox').innerHTML = ''; modalKind = null; }
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && modalKind !== 'suit') closeModal(); });

  function rulesHTML(cfg) {
    if (cfg && cfg.mode === 'joker') return rulesHTMLJ(cfg);
    const on = v => v ? '' : ' class="off"';
    const rows = [
      ['덱', `트럼프 52장${cfg.jokers ? ' + 조커 2장 = 54장' : ' (조커 없음)'}`, true],
      ['시작 손패', `${cfg.handSize}장 (${cfg.bigThreshold}명 이상이면 ${cfg.handSizeBig}장)`, true],
      ['기본', '버린 더미 맨 위 카드와 무늬 또는 숫자가 같은 카드 1장. 없거나 내기 싫으면 1장 뽑고 턴 종료', true],
      ['승리', cfg.endOnFirst ? '손패를 다 털면 승리 — 1명 나오면 즉시 종료(나머지는 손패 적은 순)' : '손패를 다 털면 승리 — 순위가 정해질 때까지 계속', true],
      ['원카드', cfg.oneCardRace ? `1장 남는 순간 누구나 "원카드!"를 누를 수 있음(스페이스바) — 본인이 먼저 누르면 안전, 다른 사람이 먼저 누르면 본인이 ${cfg.oneCardPenalty}장 먹음` : `1장 남으면 ${cfg.oneCardSec}초 안에 "원카드!" — 못 누르면 다른 사람이 "원카드 공격!" → ${cfg.oneCardPenalty}장 벌칙`, true],
      ['시간 제한', cfg.timeLimit ? `${cfg.timeLimit}분 — 시간이 되면 남은 사람은 손패 적은 순으로 순위` : '없음', cfg.timeLimit > 0],
      ['남은 인원 종료', cfg.endAtRemain ? `남은 사람이 ${cfg.endAtRemain}명이 되면 종료 — 손패 적은 순으로 순위 (시작 인원이 그보다 많을 때만)` : '없음', cfg.endAtRemain > 0],
      ['파산', cfg.limit > 0 ? `손패 ${cfg.limit}장 이상이면 탈락 (카드는 뽑는 더미 아래로)` : '없음 — 카드가 아무리 쌓여도 탈락하지 않음', cfg.limit > 0],
      ['2', `공격: 다음 사람 +${cfg.twoVal}장${cfg.counterWeak ? ` (받아칠 땐 +${cfg.twoCounter})` : ''}`, cfg.atk2],
      ['A', `공격: +${cfg.aceVal}장${cfg.spadeAVal !== cfg.aceVal ? ` (♠A +${cfg.spadeAVal})` : ''}${cfg.counterWeak ? ` (받아칠 땐 +${cfg.aceCounter})` : ''}`, cfg.atkA],
      ['조커', `${cfg.bjVal === cfg.cjVal ? `+${cfg.bjVal}장` : `흑백 +${cfg.bjVal}장 / 컬러 +${cfg.cjVal}장`}, 무늬 무관${cfg.counterWeak ? ` (받아칠 땐 +${cfg.jokerCounter})` : ''}`, cfg.jokers],
      ['받아치기', `공격 받는 중엔 공격 카드(무늬·숫자 맞게)로 누적 받아치기. 못 받으면 누적 장수만큼 받기${cfg.counterWeak ? '<br><b>받아칠 때는 약하게 쌓임: 2 +' + cfg.twoCounter + ' · A +' + cfg.aceCounter + ' · 조커 +' + cfg.jokerCounter + '</b>' : ''}<br>2↔A 교차: ${cfg.counterCross ? '가능' : '불가(같은 숫자끼리만)'} · 조커 공격: ${cfg.jokerOnlyJoker ? '조커로만' : '모든 공격 카드로'} 받아치기`, true],
      ['3', '방어: 같은 무늬 2 공격을 막음 (A·조커는 못 막음)', cfg.def3],
      ['J', '다음 사람 건너뛰기 (2명이면 내가 한 번 더)', cfg.J],
      ['Q', '진행 방향 반대 (2명이면 내가 한 번 더)', cfg.Q],
      ['K', '한 번 더 (같은 사람이 이어서)', cfg.K],
      ['7', `무늬 바꾸기 (원하는 무늬 선언)${cfg.sevenAnytime ? ' — 언제든 낼 수 있음' : ' — 무늬/숫자 맞을 때만'}`, cfg.seven],
      ['조커 다음', cfg.anyAfterJoker ? '아무 카드나 낼 수 있음' : '조커 아래 카드 기준으로 냄', cfg.jokers],
      ['마지막 카드', cfg.finishOnSpecial ? '특수 카드로 끝내도 됨' : '특수 카드로는 끝낼 수 없음', true],
      ['증강', cfg.augments ? `시작 때 3택1 한 번 — 칸마다 등급을 따로 뽑음(실버 ${Math.round(cfg.augChance[0] * 100)}% · 골드 ${Math.round(cfg.augChance[1] * 100)}% · 프리즘 ${Math.round(cfg.augChance[2] * 100)}%), 카드마다 새로고침 1회(같은 등급 안에서)` : '끔', cfg.augments],
      ['증강 카드', cfg.augments && cfg.augCards ? `덱에 증강 카드 섞음 (2~5명 3장, 6~10명 5장) — 뽑으면 공개하고 랜덤 증강(같은 확률). 내 차례에 1장 뽑다 나오면 이어서 한 번 더, 공격으로 받다 나오면 장수는 그대로 채움` : '없음', cfg.augments && cfg.augCards],
      ['새 덱', cfg.extraDeck ? '뽑을 카드가 하나도 없으면(모두 손패에 있으면) 새 덱 한 벌을 섞어 넣음 — 최대 5덱까지' : '추가 안 함 — 카드가 없으면 그만큼 못 받음', cfg.extraDeck],
      ['버린 카드', cfg.autoRecycle ? '최근 한 바퀴(남은 인원 수만큼)만 남기고, 오래된 카드는 매 턴 섞어서 뽑는 더미 아래로 — 공격을 받을 때 더미가 모자라지 않게' : '뽑는 더미가 바닥나면 그때 섞어서 재활용', true],
      ['턴 제한', cfg.turnSec ? `${cfg.turnSec}초 (넘기면 자동으로 뽑기)` : '없음', true]
    ];
    return `<table class="rules">${rows.map(r => `<tr><th>${r[0]}</th><td${on(r[2])}>${r[1]}</td></tr>`).join('')}</table>`;
  }
  function showRules(cfg) {
    openModal(`<h2>📜 현재 적용 규칙</h2>${rulesHTML(cfg)}
      <div class="note" style="margin-top:8px">줄 그어진 항목은 꺼진 규칙입니다.</div><div class="mrow"><button class="jelly" id="mClose">닫기</button></div>`);
    $('#mClose').onclick = closeModal;
  }
  function showSettings() {
    openModal(`<h2>⚙️ 설정</h2>
      <div class="setRow">🔊 볼륨 <input type="range" id="sVol" min="0" max="1" step="0.05" value="${S.vol}" style="flex:1"></div>
      <label class="setRow"><input type="checkbox" id="sMute" ${S.mute ? 'checked' : ''} style="width:20px;height:20px"> 소리 끄기</label>
      <label class="setRow"><input type="checkbox" id="sFast" ${S.fast ? 'checked' : ''} style="width:20px;height:20px"> AI 빠르게</label>
      <div class="mrow"><button class="jelly" id="mClose">닫기</button></div>`);
    $('#sVol').oninput = e => { S.vol = +e.target.value; SFX.apply(); store.set('vol', S.vol); };
    $('#sMute').onchange = e => { S.mute = e.target.checked; SFX.apply(); store.set('mute', S.mute); };
    $('#sFast').onchange = e => { S.fast = e.target.checked; store.set('fast', S.fast); applySpeed(); };
    $('#mClose').onclick = closeModal;
  }
  function applySpeed() {
    if (!table) return;
    table.o.aiDelay = S.fast ? [160, 300] : isJ() ? [800, 1400] : [600, 1000];
    table.o.aiReact = S.fast ? [300, 900] : [450, 1500];
  }
  $('#btnRules').onclick = () => showRules(st ? st.cfg : curCfg());
  $('#btnSet').onclick = showSettings;
  $('#btnExit').onclick = () => {
    openModal(`<h2>${NET.role === 'solo' ? '로비로 나갈까요?' : NET.role === 'host' ? '방을 닫고 나갈까요?' : '방에서 나갈까요?'}</h2><div class="note">${NET.role === 'host' ? '방장이 나가면 모두의 게임이 끝납니다.' : NET.role === 'client' ? '내 자리는 AI가 이어서 합니다.' : '진행 중인 게임은 사라집니다.'}</div><div class="mrow"><button class="jelly w" id="mNo">계속하기</button><button class="jelly r" id="mYes">나가기</button></div>`);
    $('#mNo').onclick = closeModal; $('#mYes').onclick = () => { closeModal(); NET.leave(); toLobby(); };
  };
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
    const chat = b.dataset.tab === 'chat';
    $('#chatRow').classList.toggle('hidden', !chat);
    $('#logBody').style.display = chat ? 'none' : '';
    $('#chatBody').classList.toggle('hidden', !chat);
    if (chat) { $('#chatDot').classList.add('hidden'); $('#chatBody').scrollTop = $('#chatBody').scrollHeight; if (NET.role !== 'solo') $('#chatIn').focus(); }
  });

  /* ---------------- 게임 시작/종료 ---------------- */
  function showScreen(id) {
    ['#lobby', '#rooms', '#room', '#join', '#game', '#result'].forEach(q => $(q).classList.toggle('hidden', q !== id));
  }
  function toLobby() {
    clearInterval(loopId); loopId = 0; st = null; table = null; resultShown = false;
    if (NET.role !== 'solo') NET.leave();
    showScreen('#lobby');
  }
  function stopGame() { clearInterval(loopId); loopId = 0; st = null; table = null; resultShown = false; }
  function startGame() {
    NET.role = 'solo';
    const specs = [{ name: S.name || '나', isAI: BOT, persona: 'safe', color: COLORS[0] }];
    for (let i = 0; i < Math.min(S.aiN, capOf(S.mode) - 1); i++) {
      let p = S.mode === 'joker' ? 'rand' : (S.personas[i] || 'rand');
      if (p === 'rand') p = PERSONAS[Math.floor(Math.random() * 3)];
      specs.push({ name: AI_NAMES[i], isAI: true, persona: p, color: COLORS[i + 1] });
    }
    beginGame(specs, curCfg(), 0);
  }
  // 방장/혼자: 실제 상태와 진행기를 만든다
  function beginGame(specs, cfg, meIdx, onReady) {
    me = meIdx;
    setEngine(cfg.mode === 'joker' ? 'joker' : 'onecard');
    const seed = (Math.random() * 2147483647) | 0;
    st = E.createGame(cfg, specs, seed, performance.now());
    table = new E.Table(st, { seed: seed ^ 0x2f6b1d });
    applySpeed();
    table.on(evs => { onEvents(evs); if (NET.role === 'host') NET.pushAll(evs); });
    prepScreen(specs.length);
    introAnim(() => {
      dealing = false; render(true);
      st.turnStart = performance.now(); st.stats.startAt = st.turnStart; warned1 = false;
      if (st.phase) { st.phase.start = st.turnStart; st.phase.dl = st.turnStart + st.cfg.augPickSec * 1000; }
      afterIntro();
      if (onReady) onReady();
    });
  }
  // 참가자: 방장이 보내 준 시점으로 화면만 그린다
  function beginClientGame(view, now) {
    me = view.me; table = null;
    setEngine(view.mode === 'joker' ? 'joker' : 'onecard');
    st = NET.stFromView(view, now);
    prepScreen(view.players.length);
    introAnim(() => { dealing = false; render(true); afterIntro(); });
  }
  function prepScreen(n) {
    resultShown = false; mode = null; lastPhaseNo = 0;
    showScreen('#game');
    $('#logBody').innerHTML = ''; $('#fx').innerHTML = ''; $('#banner').innerHTML = ''; $('#splash').innerHTML = '';
    handEls.forEach(el => el.remove()); handEls.clear();
    buildSeats();
    $('#chatIn').disabled = NET.role === 'solo'; $('#chatSend').disabled = NET.role === 'solo';
    $('#chatIn').placeholder = NET.role === 'solo' ? '멀티플레이에서 사용할 수 있어요' : '메시지 (엔터로 전송)';
    log(`${isJ() ? '🤡 조커잡기' : '게임'} 시작! ${n}명 · 시작 손패 ${st.players[me].hand.length}장${isJ() ? ` (처음 짝은 자동으로 버림)` : ''}${NET.role !== 'solo' ? ` · 방 ${NET.code}` : ''}`, 'sys');
    dealing = true; render();
  }
  function afterIntro() {
    mode = null; lastPhaseNo = 0;
    log(`${nm(st.cur)} 먼저 시작`, 'sys');
    if (st.cur === me) SFX.turn();
    clearInterval(loopId);
    loopId = setInterval(loop, 80);
  }
  function loop() {
    if (!st) return;
    const now = performance.now();
    try { if (!dealing && table) table.step(now); } catch (e) { console.error(e); window.__aoc.errors.push(e.message); }
    if (NET.role === 'client' && !dealing) NET.clientTick(now);
    updateTimers(now);
  }

  /* ---------------- 좌표 ---------------- */
  const CX = 615, CY = 375, RX = 488, RY = 300;
  function seatXY(pid) {
    const n = st.players.length, k = (pid - me + n) % n;
    if (k === 0) return { x: 615, y: 860 };
    const th = (90 + k * 360 / n) * Math.PI / 180;
    return { x: CX + RX * Math.cos(th), y: CY + RY * Math.sin(th) };
  }
  function centerOf(el) {
    const r = el.getBoundingClientRect(), rr = root.getBoundingClientRect();
    return { x: (r.left + r.width / 2 - rr.left) / scale, y: (r.top + r.height / 2 - rr.top) / scale };
  }
  const nm = pid => { const p = st.players[pid]; return `<span class="who" style="background:${p.color}">${pid + 1}</span>${esc(p.name)}`; };

  /* ---------------- 렌더 ---------------- */
  function buildSeats() {
    const box = $('#seats'); box.innerHTML = ''; seatEls.length = 0;
    st.players.forEach(p => {
      if (p.id === me) { seatEls[p.id] = $('#meBox'); return; }
      const d = document.createElement('div'); d.className = 'seat'; d.style.setProperty('--pc', p.color);
      const xy = seatXY(p.id); d.style.left = xy.x + 'px'; d.style.top = xy.y + 'px';
      d.innerHTML = `<div class="badge">${p.id + 1}</div><div class="nm">${esc(p.name)}</div><div class="tag ${p.isAI ? p.persona : 'me'}">${p.isAI ? 'AI · ' + E.PERSONA[p.persona] : '사람'}</div>
        <div class="cnt"><div class="minis"></div><span><b>0</b>장</span></div><div class="stw"></div><div class="ocw"></div><div class="sAugs"></div>`;
      d.addEventListener('click', () => onSeatClick(p.id));
      box.appendChild(d); seatEls[p.id] = d;
    });
    const mp = st.players[me];
    $('#meBox .badge').style.background = mp.color; $('#meBox .badge').textContent = me + 1; $('#meBox .nm').textContent = mp.name + (BOT ? ' (자동)' : '');
  }
  function render(fanIn) {
    if (!st) return;
    if (isJ()) { renderJ(fanIn); return; }
    const v = E.viewFor(st, me);
    const myP = v.players[me];
    const myTurn = v.cur === me && myP.status === 'playing' && !v.over;
    // 자리
    v.players.forEach(p => {
      if (p.id === me) return;
      const el = seatEls[p.id]; if (!el) return;
      const shown = dealing ? 0 : p.count;
      el.classList.toggle('cur', v.cur === p.id && !v.over && p.status === 'playing');
      el.classList.toggle('done', p.status === 'done'); el.classList.toggle('bankrupt', p.status === 'bankrupt');
      el.querySelector('.cnt b').textContent = shown;
      el.querySelector('.cnt').classList.toggle('warn', shown >= (v.cfg.limit > 0 ? v.cfg.limit - 4 : 15));
      el.querySelector('.minis').innerHTML = Array.from({ length: Math.min(4, Math.ceil(shown / 3)) }, (_, i) => `<span style="left:${4 + i * 4}px;top:${-i * 1}px"></span>`).join('');
      el.querySelector('.stw').innerHTML = p.status === 'done' ? `<div class="st done">${p.place}등</div>` : p.status === 'bankrupt' ? '<div class="st bk">파산</div>' : '';
      const tg = el.querySelector('.tag'); const tgt = p.away ? '🔌 끊김 · AI 대신' : p.isAI ? 'AI · ' + E.PERSONA[p.persona] : '사람'; if (tg.textContent !== tgt) { tg.textContent = tgt; tg.className = 'tag ' + (p.away ? 'away' : p.isAI ? p.persona : 'me'); }
      el.querySelector('.sAugs').innerHTML = p.augs.map(a => `<span class="g-${E.AUGS[a.id].g}${E.AUGS[a.id].kind === 'active' && a.uses <= 0 ? ' u' : ''}" title="${E.AUGS[a.id].name} — ${E.AUGS[a.id].desc}">${AUG_ICON[a.id] || '✨'}</span>`).join('');
      el.classList.toggle('pick', !!(mode && mode.kind === 'target' && p.status === 'playing'));
      el.querySelector('.ocw').innerHTML = p.picking ? '<div class="ocdot" style="background:#7048e8">🎴 증강 고르는 중</div>' : p.oc && p.status === 'playing' ? (p.oc.st === 'ok' ? '<div class="ocdot">원카드</div>' : p.oc.st === 'vul' ? '<div class="ocdot" style="background:#e03131">선언 놓침!</div>' : (v.cfg.oneCardRace && p.oc.st === 'win' ? '<div class="ocdot" style="background:#f08c00">⚠ 1장!</div>' : '')) : '';
    });
    $('#meBox').classList.toggle('cur', myTurn);
    $('#meBox .sub').textContent = myP.status === 'done' ? `${myP.place}등!` : myP.status === 'bankrupt' ? '파산' : `손패 ${dealing ? 0 : myP.count}장`;
    // 조명
    const sp = $('#spot'); const sxy = v.over ? { x: 615, y: 375 } : seatXY(v.cur);
    sp.style.left = sxy.x + 'px'; sp.style.top = sxy.y + 'px';
    $('#dirRing').classList.toggle('ccw', v.dir < 0);
    // 더미
    const pd = $('#pileDraw'); pd.innerHTML = '';
    const layers = v.drawCount ? Math.min(6, Math.ceil(v.drawCount / 8)) : 0;
    for (let i = 0; i < layers; i++) { const c = cardEl(0, false); c.style.left = (-i * 1.5) + 'px'; c.style.top = (-i * 2) + 'px'; pd.appendChild(c); }
    if (!layers) pd.innerHTML = '<div class="card" style="background:rgba(255,255,255,.08);border:3px dashed rgba(255,255,255,.4);box-shadow:none"></div>';
    pd.insertAdjacentHTML('beforeend', `<div class="pcount">뽑는 더미 ${v.drawCount}</div>`);
    const legal = myTurn ? E.legalCards(st, me) : [];
    pd.classList.toggle('can', myTurn && !legal.length);
    const dd = $('#pileDiscard'); dd.innerHTML = '';
    v.discardTop.slice(-4).forEach(id => { const c = cardEl(id); c.style.transform = `rotate(${tiltOf(id)}deg)`; dd.appendChild(c); });
    dd.insertAdjacentHTML('beforeend', `<div class="pcount">버린 더미 ${v.discardCount}</div>`);
    // 현재 무늬
    const ec = $('#effChip');
    if (v.eff.any) ec.innerHTML = '🃏 조커 — <span>아무 카드나</span>';
    else { const red = v.eff.s === 'H' || v.eff.s === 'D'; ec.innerHTML = `현재 <span class="sym ${red ? 'red' : ''}">${E.SUIT_SYM[v.eff.s]}</span><span>${E.SUIT_NAME[v.eff.s]} · ${E.RANK_LBL[v.eff.r]}</span> <span style="font-size:15px;color:#868e96">${v.dir > 0 ? '⟳ 시계 방향' : '⟲ 반시계 방향'}</span>`; }
    // 공격 누적
    const ab = $('#attackBig');
    ab.classList.toggle('hidden', !(v.attack > 0));
    if (v.attack > 0) ab.querySelector('.n').textContent = '+' + v.attack;
    // 손패
    renderHand(dealing ? [] : v.hand, legal, fanIn);
    // 버튼·메시지
    const tm = $('#turnMsg');
    if (v.over) tm.innerHTML = '게임 종료!';
    else if (myP.status === 'done') tm.innerHTML = `🎉 ${myP.place}등! <span style="font-size:17px">관전 중 — ${esc(v.players[v.cur].name)}의 차례</span>`;
    else if (myP.status === 'bankrupt') tm.innerHTML = `💥 파산 — 관전 중`;
    else if (myTurn) tm.innerHTML = v.attack > 0 ? `<span class="hot">공격 +${v.attack}!</span> 받아치거나 ${v.attack}장 받기` : (legal.length ? '<span class="hot">내 차례!</span> 낼 카드를 고르세요' : '<span class="hot">내 차례!</span> 낼 카드가 없어요 — 뽑기');
    else tm.innerHTML = `${esc(v.players[v.cur].name)}의 차례${v.attack > 0 ? ` · <span class="hot">공격 +${v.attack}</span>` : ''}`;
    const bd = $('#btnDraw');
    bd.disabled = !myTurn || BOT;
    bd.textContent = myTurn && v.attack > 0 ? `${v.attack}장 받기` : '카드 뽑기';
    bd.classList.toggle('r', myTurn && v.attack > 0);
    $('#btnOne').classList.toggle('hidden', !(myP.oc && myP.oc.st === 'win') || BOT);
    const tnow = performance.now();
    const vul = v.players.filter(p => p.id !== me && p.status === 'playing' && p.oc && (p.oc.st === 'vul' || (v.cfg.oneCardRace && p.oc.st === 'win' && tnow >= (p.oc.grace || 0))));
    const bc = $('#btnCall');
    bc.classList.toggle('hidden', !vul.length || myP.status === 'bankrupt' || BOT);
    if (vul.length) { bc.textContent = v.cfg.oneCardRace ? `🔔 원카드! (${vul[0].name})` : `원카드 공격! → ${vul[0].name}`; bc.dataset.target = vul[0].id; }
    if (modalKind === 'suit' && !myTurn) closeModal();
    // 증강
    const myAugTurn = myTurn && !v.phase && !BOT;
    $('#btnPick2').classList.toggle('hidden', !(myAugTurn && v.attack === 0 && E.augAvail(st.players[me], 'pick2')));
    if (E.augAvail(st.players[me], 'pick2')) $('#btnPick2').textContent = `🎯 골라 뽑기 (${E.augOf(st.players[me], 'pick2').uses})`;
    const canMulti = myAugTurn && (E.has(st.players[me], 'twins') || (E.augAvail(st.players[me], 'tidy') && v.attack === 0) || (E.has(st.players[me], 'lastTwo') && v.hand.length === 2));
    $('#btnMulti').classList.toggle('hidden', !canMulti);
    if (mode && mode.kind !== 'choice' && (!myTurn || v.phase)) mode = null;
    if (v.choice && !BOT && (!mode || mode.kind !== 'choice')) mode = { kind: 'choice', need: v.choice.n, sel: [], ck: v.choice.kind };
    if (!v.choice && mode && mode.kind === 'choice') mode = null;
    renderAugBox(v, myAugTurn);
    renderPick(v);
    renderMode();
    seatEls.forEach((el, i) => { if (el && i !== me) el.classList.toggle('pick', !!(mode && mode.kind === 'target' && v.players[i].status === 'playing')); });
  }

  function renderHand(hand, legal, fanIn) {
    const ids = hand.slice().sort((a, b) => sortKey(a) - sortKey(b));
    const keep = new Set(ids);
    handEls.forEach((el, id) => { if (!keep.has(id)) { el.remove(); handEls.delete(id); } });
    const n = ids.length;
    const sp = n > 1 ? Math.min(76, 900 / (n - 1)) : 0;
    const total = sp * (n - 1) + 100;
    const x0 = 615 - total / 2;
    const rStep = Math.min(4.5, 44 / Math.max(n, 1));
    const legalSet = new Set(legal);
    const myTurn = st && st.cur === me && !st.over;
    const box = $('#hand');
    box.classList.toggle('picking', !!(mode && mode.kind !== 'target'));
    const fresh = [];
    ids.forEach((id, i) => {
      let el = handEls.get(id);
      if (!el) {
        el = cardEl(id); handEls.set(id, el); box.appendChild(el); fresh.push(el);
        el.addEventListener('click', () => onCardClick(id));
      }
      const off = i - (n - 1) / 2;
      const rot = off * rStep;
      el._rot = rot;
      el.style.left = (x0 + i * sp) + 'px';
      const edge = n > 1 ? off / ((n - 1) / 2) : 0;
      el.style.top = (822 + edge * edge * Math.min(26, n * 2.2)) + 'px';
      el.style.setProperty('--rot', rot + 'deg');
      el.style.zIndex = 10 + i;
      const okk = legalSet.has(id) && !BOT;
      el.classList.toggle('ok', okk);
      el.classList.toggle('dim', !!myTurn && !legalSet.has(id) && !(mode && mode.kind !== 'target'));
      el.classList.toggle('sel', !!(mode && mode.sel && mode.sel.indexOf(id) >= 0));
    });
    if (fanIn) fresh.forEach((el, i) => flyIn(el, i * 40));
    return fresh;
  }
  function flyIn(el, delay) {
    const from = centerOf($('#pileDraw'));
    const left = parseFloat(el.style.left) + 50, top = parseFloat(el.style.top) + 72;
    el.animate([
      { transform: `translate(${from.x - left}px,${from.y - top}px) rotate(-20deg) scale(.9)` },
      { transform: `rotate(${el._rot}deg)` }
    ], { duration: 380, delay, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
  }

  /* ---------------- 입력 ---------------- */
  function onCardClick(id) {
    if (!st || st.over || dealing || BOT) return;
    if (mode) { modeCardClick(id); return; }
    if (st.phase) return;
    if (st.cur !== me) return;
    if (E.legalCards(st, me).indexOf(id) < 0) { SFX.bad(); const el = handEls.get(id); if (el) el.animate([{ marginLeft: '0' }, { marginLeft: '-6px' }, { marginLeft: '6px' }, { marginLeft: '0' }], { duration: 220 }); return; }
    const c = E.CARDS[id];
    if (!c.joker && c.r === 7 && st.cfg.seven) {
      openModal(`<h2>무늬를 선언하세요</h2><div class="suitPick">${E.SUITS.map(s => `<button data-s="${s}" class="${s === 'H' || s === 'D' ? 'red' : ''}">${E.SUIT_SYM[s]}<small>${E.SUIT_NAME[s]}</small></button>`).join('')}</div>
        <div class="mrow"><button class="jelly w sm" id="mCancel">취소</button></div>`, 'suit');
      document.querySelectorAll('.suitPick button').forEach(b => b.onclick = () => { closeModal(); send({ t: 'play', card: id, suit: b.dataset.s }); });
      $('#mCancel').onclick = closeModal;
      return;
    }
    send({ t: 'play', card: id });
  }
  function send(a) {
    if (!st) return;
    if (NET.role === 'client') { NET.sendAct(a); return; }
    if (!table) return;
    const r = table.act(me, a, performance.now());
    if (!r.ok) { SFX.bad(); log('⚠ ' + r.err, 'sys'); }
  }
  $('#btnDraw').onclick = () => { mode = null; send({ t: 'draw' }); };
  $('#btnPick2').onclick = () => { mode = null; send({ t: 'draw', pick2: true }); };
  $('#btnMulti').onclick = () => { if (mode && mode.kind === 'multi') mode = null; else mode = { kind: 'multi', sel: [] }; render(); };
  $('#pileDraw').onclick = () => { if (st && st.cur === me && !st.over && !BOT) send({ t: 'draw' }); };
  $('#btnOne').onclick = () => send({ t: 'declare' });
  $('#btnCall').onclick = () => send({ t: 'callout', target: +$('#btnCall').dataset.target });
  document.addEventListener('keydown', e => {
    if (!st || $('#game').classList.contains('hidden')) return;
    if (e.code === 'Space' && !$('#btnOne').classList.contains('hidden')) { e.preventDefault(); send({ t: 'declare' }); }
    else if (e.code === 'Space' && !$('#btnCall').classList.contains('hidden')) { e.preventDefault(); send({ t: 'callout', target: +$('#btnCall').dataset.target }); }
  });

  /* ---------------- 타이머 표시 ---------------- */
  function updateTimers(now) {
    if (!st) return;
    const p = st.players[me];
    const myTurn = st.cur === me && !st.over && p.status === 'playing' && !dealing;
    const tw = $('#timer');
    const tsec = isJ() ? (E.has(st.players[st.src] || {}, 'pressure') ? st.cfg.pressureSec : st.cfg.turnSec) : st.cfg.turnSec + (E.has(p, 'relaxed') ? 15 : 0);
    if (myTurn && st.cfg.turnSec > 0 && !BOT && !st.phase && !p.redraw) {
      const left = Math.max(0, tsec * 1000 - (now - st.turnStart));
      tw.classList.remove('hidden'); tw.classList.toggle('low', left < 8000);
      tw.firstChild.style.width = (left / (tsec * 10)) + '%';
      tw.title = Math.ceil(left / 1000) + '초';
      const sLeft = Math.ceil(left / 1000);
      if (sLeft <= 5 && sLeft > 0 && sLeft !== lastTick) { lastTick = sLeft; SFX.tick(sLeft); tw.classList.remove('tick'); void tw.offsetWidth; tw.classList.add('tick'); }
    } else tw.classList.add('hidden');
    // 남은 시간
    const tl = st.cfg.timeLimit, cb = $('#clockBox');
    const er = st.cfg.endAtRemain > 0 && st.players.length > st.cfg.endAtRemain ? `남은 사람 ${st.cfg.endAtRemain}명이면 종료` : '';
    if (tl > 0) {
      const left = dealing ? tl * 60000 : Math.max(0, tl * 60000 - ((st.over ? st.stats.endAt : st.phase ? st.phase.start : now) - st.stats.startAt));
      const s = Math.ceil(left / 1000);
      $('#clockT').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      cb.classList.toggle('low', left < 60000 && !st.over);
      if (!warned1 && !dealing && !st.over && left < 60000) { warned1 = true; banner('⏱ 1분 남았어요!', '#ff8787'); SFX.bad(); log('남은 시간 1분!', 'hot'); }
      $('#clockS').innerHTML = `${tl}분 지나면 종료${er ? '<br>' + er : ''}`;
    } else {
      $('#clockT').textContent = '∞'; cb.classList.remove('low');
      $('#clockS').innerHTML = er || '시간 제한 없음';
    }
    if (st.phase) { const bar = document.querySelector('#augPick .apTimer i'); if (bar) bar.style.width = Math.max(0, (st.phase.dl - now) / (st.cfg.augPickSec * 10)) + '%'; }
    else if (st.players[me].augOffers && st.players[me].augOffers.length) { const bar = document.querySelector('#augPick .apTimer i'); if (bar) bar.style.width = Math.max(0, (st.players[me].augOffers[0].dl - now) / 150) + '%'; }
    if (st.players[me].choice && mode && mode.kind === 'choice') { const t = $('#modeBar .cd'); if (t) t.textContent = Math.max(0, Math.ceil((st.players[me].choice.dl - now) / 1000)) + '초'; }
    if (isJ()) jTimers(now, p);
    if (p.oc && p.oc.st === 'win') $('#btnOne').textContent = st.cfg.oneCardRace ? '원카드! (스페이스)' : `원카드! ${Math.max(0, (p.oc.dl - now) / 1000).toFixed(1)}`;
    // 먼저 외치기: 남의 1장 상태가 보호 시간(원카드 여유)을 지나면 버튼이 떠야 하므로 주기적으로 확인
    if (st.cfg.oneCardRace && st.players.some(q => q.id !== me && q.oc && q.oc.st === 'win' && q.oc.grace > now - 200 && q.oc.grace <= now)) render();
  }

  /* ---------------- 연출 ---------------- */
  const banners = []; let bannerBusy = false;
  function banner(text, color) { banners.push([text, color]); if (!bannerBusy) nextBanner(); }
  function nextBanner() {
    const b = banners.shift(); if (!b) { bannerBusy = false; return; }
    bannerBusy = true;
    const box = $('#banner'); box.innerHTML = '';
    const d = document.createElement('div'); d.className = 'bn'; d.textContent = b[0]; if (b[1]) d.style.color = b[1];
    box.appendChild(d);
    setTimeout(nextBanner, banners.length > 2 ? 380 : 650);
    setTimeout(() => d.remove(), 1300);
  }
  function shake(level) {
    const ta = $('#tableArea'); const c = level >= 2 ? 'shake2' : 'shake1';
    ta.classList.remove('shake1', 'shake2'); void ta.offsetWidth; ta.classList.add(c);
    setTimeout(() => ta.classList.remove(c), 600);
  }
  function flashRed() { const f = document.createElement('div'); f.className = 'flash'; $('#tableArea').appendChild(f); setTimeout(() => f.remove(), 550); }
  function confetti() {
    const cols = ['#ff6b6b', '#ffd43b', '#51cf66', '#4dabf7', '#cc5de8', '#ff922b'];
    for (let i = 0; i < 90; i++) {
      const d = document.createElement('div'); d.className = 'confetti';
      d.style.left = Math.random() * 1600 + 'px'; d.style.background = cols[i % cols.length];
      d.style.animationDuration = (2.2 + Math.random() * 2.2) + 's'; d.style.animationDelay = (Math.random() * 0.8) + 's';
      d.style.width = (8 + Math.random() * 8) + 'px';
      root.appendChild(d); setTimeout(() => d.remove(), 5400);
    }
  }
  function seatBubble(pid, text) {
    const el = seatEls[pid]; if (!el) return;
    const b = document.createElement('div'); b.className = 'bubble'; b.textContent = text; el.appendChild(b);
    setTimeout(() => b.remove(), 1900);
  }
  function seatStamp(pid, text) {
    const el = seatEls[pid]; if (!el) return;
    const b = document.createElement('div'); b.className = 'stamp'; b.textContent = text; el.appendChild(b);
    setTimeout(() => b.remove(), 2300);
  }
  function ghost(from, to, opt) {
    opt = opt || {};
    const g = cardEl(opt.id == null ? 0 : opt.id, opt.id != null);
    $('#fx').appendChild(g);
    const sc = opt.scale || 0.55;
    const rot = opt.spin ? (Math.random() * 360 - 180) : 0;
    const a = g.animate([
      { transform: `translate(${from.x - 50}px,${from.y - 72}px) rotate(0deg) scale(1)`, opacity: 1 },
      { transform: `translate(${to.x - 50}px,${to.y - 72}px) rotate(${rot}deg) scale(${sc})`, opacity: opt.fade ? 0 : 1 }
    ], { duration: opt.dur || 420, delay: opt.delay || 0, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'both' });
    a.onfinish = () => g.remove();
    setTimeout(() => g.remove(), (opt.dur || 420) + (opt.delay || 0) + 300);
  }
  function landAnim(cardId, src) {
    const el = $('#pileDiscard').querySelector(`.card[data-id="${cardId}"]`);
    if (!el || !src) return;
    const dst = centerOf(el);
    const t = tiltOf(cardId);
    el.animate([
      { transform: `translate(${(src.x - dst.x) / 1}px,${(src.y - dst.y) / 1}px) rotate(${t - 160}deg) scale(1.08)`, offset: 0 },
      { transform: `translate(0,-8px) rotate(${t}deg) scale(1.1)`, offset: 0.75 },
      { transform: `translate(0,2px) rotate(${t}deg) scale(.97)`, offset: 0.88 },
      { transform: `rotate(${t}deg) scale(1)`, offset: 1 }
    ], { duration: 460, easing: 'cubic-bezier(.25,.8,.35,1)' });
  }
  function introAnim(done) {
    const pile = { x: 540, y: 375 };
    SFX.shuffle();
    // 리플 셔플: 두 묶음이 갈라졌다가 엇갈려 합쳐짐
    const fx = $('#fx');
    const parts = [];
    for (let i = 0; i < 10; i++) {
      const g = cardEl(0, false); fx.appendChild(g); parts.push(g);
      const side = i % 2 ? 1 : -1;
      g.animate([
        { transform: `translate(${pile.x - 50}px,${pile.y - 72}px)` },
        { transform: `translate(${pile.x - 50 + side * 70}px,${pile.y - 72 - (i >> 1) * 3}px) rotate(${side * 12}deg)`, offset: 0.4 },
        { transform: `translate(${pile.x - 50 + side * 70}px,${pile.y - 72 - (i >> 1) * 3}px) rotate(${side * 12}deg)`, offset: 0.55 },
        { transform: `translate(${pile.x - 50}px,${pile.y - 72 - i * 1.2}px)` }
      ], { duration: 760, delay: i * 12, easing: 'ease-in-out', fill: 'both' });
    }
    setTimeout(() => {
      parts.forEach(p => p.remove());
      const n = st.players.length, hs = isJ() ? Math.ceil(st.deckSize / n) : st.players[0].hand.length;
      const per = S.fast ? 18 : 34;
      let k = 0;
      for (let r = 0; r < hs; r++) for (let i = 0; i < n; i++) {
        const pid = (st.cur + i) % n;
        ghost(pile, seatXY(pid), { delay: k * per, dur: 300, scale: pid === me ? 0.9 : 0.45 });
        if (k % 3 === 0) setTimeout(() => SFX.flip(), k * per);
        k++;
      }
      setTimeout(done, k * per + 320);
    }, 820);
  }

  /* ---------------- 이벤트 처리 ---------------- */
  function onEvents(evs) {
    if (!st) return;
    if (isJ()) { onEventsJ(evs); return; }
    // 렌더 전에 출발 위치 기록
    const src = new Map();
    for (const e of evs) if (e.t === 'play') {
      const hel = e.pid === me ? handEls.get(e.card) : null;
      src.set(e, hel ? centerOf(hel) : seatXY(e.pid));
    }
    render();
    let delay = 0;
    for (const e of evs) {
      const p = st.players[e.pid];
      switch (e.t) {
        case 'play':
          landAnim(e.card, src.get(e)); SFX.flip();
          log(`${nm(e.pid)} ${cardLbl(e.card)}${e.suit ? ` → <b>${E.SUIT_SYM[e.suit]}</b> 선언` : ''}`);
          break;
        case 'draw': {
          const from = centerOf($('#pileDraw'));
          if (e.pid === me) {
            e.cards.forEach((id, i) => { const el = handEls.get(id); if (el) flyIn(el, i * 90); });
          } else {
            for (let i = 0; i < Math.min(e.n, 10); i++) ghost(from, seatXY(e.pid), { delay: i * (e.attacked ? 55 : 80), spin: e.attacked, dur: e.attacked ? 520 : 420 });
          }
          SFX.draw(e.n);
          if (e.negated) { banner(`✨ ${p.name} 공격 무효!`, '#d0bfff'); log(`${nm(e.pid)} 공격 무효!`, 'hot'); break; }
          if (e.attacked && e.n >= 5) { shake(e.n >= 8 ? 2 : 1); SFX.hit(e.n); if (e.pid === me) flashRed(); }
          if (e.attacked) { log(`${nm(e.pid)} ${e.by != null ? '' : '공격 '}<b style="color:#e03131">${e.n}장</b> 받음${e.n < e.want ? ` (더미 부족, ${e.want}장 중)` : ''}`, 'hot'); banner(`${p.name} +${e.n}장!`, '#ff8787'); }
          else if (!(e.aug && !e.n)) log(`${nm(e.pid)} ${e.n ? '1장 뽑음' : '뽑을 카드 없음'}${e.auto ? ' (시간 초과)' : ''}`, e.auto ? 'sys' : '');
          break;
        }
        case 'attack': {
          const ab = $('#attackBig'); ab.classList.remove('apop'); void ab.offsetWidth; ab.classList.add('apop');
          const prev = e.total - e.add;
          if (e.counter) log(`↩️ ${nm(e.pid)} 받아치기! +${e.add} → 누적 +${e.total}`, 'hot');
          ab.querySelector('.tr').textContent = prev > 0 ? `+${prev} →` : '';
          ab.classList.toggle('big', e.total >= 6 && e.total < 9); ab.classList.toggle('huge', e.total >= 9);
          if (e.total >= 9) { shake(2); flashRed(); } else if (e.total >= 6) shake(1);
          SFX.attack(e.total); break;
        }
        case 'block': banner('🛡 방어!', '#74c0fc'); SFX.block(); log(`${nm(e.pid)} 3으로 공격 ${e.amount}장 방어!`, 'hot'); break;
        case 'skip': banner(`⏭ ${st.players[e.target].name} 건너뛰기!`); SFX.skip(); seatBubble(e.target, '😵 패스!'); log(`${nm(e.target)} 건너뜀`, 'sys'); break;
        case 'reverse': banner(e.dir > 0 ? '⟳ 방향 반대!' : '⟲ 방향 반대!'); SFX.reverse(); $('#dirRing').animate([{ transform: 'translate(-50%,-50%) scale(1)' }, { transform: 'translate(-50%,-50%) scale(1.15)' }, { transform: 'translate(-50%,-50%) scale(1)' }], { duration: 500 }); log('진행 방향 반대', 'sys'); break;
        case 'again': SFX.again(); banner(e.aug ? `🎴 ${p.name} 이어서 한 번 더!` : `🔁 ${p.name} 한 번 더!`); break;
        case 'suit': SFX.seven(); banner(`${E.SUIT_SYM[e.suit]} ${E.SUIT_NAME[e.suit]}로 변경!`, e.suit === 'H' || e.suit === 'D' ? '#ff8787' : '#fff'); break;
        case 'oneCard': seatBubble(e.pid, '원카드!'); SFX.one(); log(`${nm(e.pid)} 원카드!`); break;
        case 'oneVul': log(`${nm(e.pid)} 원카드 선언을 놓쳤다!`, 'hot'); if (e.pid !== me) SFX.click(); break;
        case 'callout': {
          seatStamp(e.target, st.cfg.oneCardRace ? `+${e.n}장!` : '원카드 공격!'); seatBubble(e.pid, '원카드!'); SFX.stamp(); if (e.target === me) { shake(1); flashRed(); }
          const from = centerOf($('#pileDraw'));
          if (e.target === me) e.cards.forEach((id, i) => { const el = handEls.get(id); if (el) flyIn(el, i * 90); });
          else for (let i = 0; i < e.n; i++) ghost(from, seatXY(e.target), { delay: i * 90 });
          log(st.cfg.oneCardRace ? `🔔 ${nm(e.pid)}가 먼저 외쳤다! ${nm(e.target)} ${e.n}장 먹음` : `${nm(e.pid)} → ${nm(e.target)} 원카드 공격! 벌칙 ${e.n}장`, 'hot');
          break;
        }
        case 'finish': banner(`🏆 ${p.name} ${e.place}등!`, '#ffd43b'); log(`${nm(e.pid)} 손패를 다 털었다! ${e.place}등`, 'hot'); if (e.pid === me) SFX.win(); else SFX.one(); break;
        case 'bankrupt': {
          banner(`💥 ${p.name} 파산!`, '#ff8787'); SFX.bad(); log(`${nm(e.pid)} 파산! (${e.n}장 → 뽑는 더미 아래로)`, 'hot');
          const to = centerOf($('#pileDraw'));
          for (let i = 0; i < Math.min(e.n, 8); i++) ghost(seatXY(e.pid), to, { delay: i * 50, scale: 1 });
          break;
        }
        case 'reshuffle': banner('🔀 버린 카드 섞기'); SFX.shuffle(); log(`버린 카드 ${e.n}장을 섞어 뽑는 더미로`, 'sys');
          $('#pileDraw').animate([{ transform: 'translate(-50%,-50%) rotate(0)' }, { transform: 'translate(-50%,-50%) rotate(-8deg)' }, { transform: 'translate(-50%,-50%) rotate(8deg)' }, { transform: 'translate(-50%,-50%) rotate(0)' }], { duration: 500 });
          break;
        case 'timeout': log(`${nm(e.pid)} 시간 초과`, 'sys'); break;
        case 'newDeck': banner(`🃏 카드가 모자라서 새 덱 추가! (+${e.n}장)`, '#ffd43b'); SFX.shuffle(); log(`🃏 모든 카드가 손패에 있어서 새 덱 ${e.n}장을 섞어 넣었어요 (${e.k}번째 추가)`, 'hot');
          $('#pileDraw').animate([{ transform: 'translate(-50%,-50%) scale(1)' }, { transform: 'translate(-50%,-50%) scale(1.2)' }, { transform: 'translate(-50%,-50%) scale(1)' }], { duration: 500 }); break;
        case 'recycle': { const from = centerOf($('#pileDiscard')), to = centerOf($('#pileDraw')); for (let i = 0; i < Math.min(e.n, 2); i++) ghost(from, to, { delay: 250 + i * 70, scale: 0.95, dur: 380 }); break; }
        case 'net': if (e.kind === 'drop') { banner(`🔌 ${p.name} 연결 끊김 — AI가 대신해요`, '#adb5bd'); log(`🔌 ${nm(e.pid)} 연결 끊김 — AI가 이어서 해요`, 'sys'); } else { banner(`🔌 ${p.name} 돌아왔어요!`, '#8ce99a'); log(`🔌 ${nm(e.pid)} 다시 연결됨`, 'sys'); } break;
        case 'augPhase': banner('✨ 증강 선택!', '#ffd43b'); SFX.augPhase(); log('✨ 증강 선택 — 칸마다 등급이 달라요', 'hot'); break;
        case 'augPhaseEnd': log('증강 선택 끝! 게임 계속', 'sys'); break;
        case 'augGain': {
          const A = E.AUGS[e.id];
          if (e.src === 'card') splash(e.pid, e.id, '🎴 증강 카드에서 획득!');
          else if (e.src === 'copy') { /* augUse에서 표시 */ }
          if (e.pid === me || e.src !== 'pick') log(`${nm(e.pid)} ${AUG_ICON[e.id] || '✨'} <b>${A.name}</b> 획득${e.src === 'greedy' ? ' (욕심쟁이)' : e.src === 'card' ? ' (증강 카드)' : ''}`);
          break;
        }
        case 'augPicked': if (e.pid === me) SFX.click(); break;
        case 'augCard': banner(`🎴 ${p.name} 증강 카드!`, '#d0bfff'); SFX.augPhase(); log(`🎴 ${nm(e.pid)} 증강 카드를 뽑았다! 3개 중 하나를 고르는 중`, 'hot'); break;
        case 'augOffer': break;
        case 'augUse': {
          const A = E.AUGS[e.id];
          let sub = '';
          if (e.target != null) sub = `→ ${st.players[e.target].name}`;
          if (e.id === 'firstAid' || e.id === 'mirror') sub = `+${e.from} → +${e.to}`;
          if (e.id === 'counter') sub = `+${e.n} → ${st.players[e.target].name}에게 반격!`;
          if (e.id === 'fate') sub = `${E.SUIT_SYM[e.suit]}${E.RANK_LBL[e.rank]}로!`;
          if (e.id === 'copy') sub = `${AUG_ICON[e.got] || ''} ${E.AUGS[e.got].name} 복사!`;
          if (e.id === 'wildSuit') sub = `${E.SUIT_SYM[e.suit]} 무늬로 낸다`;
          if (A.kind === 'active') splash(e.pid, e.id, sub); else popup(e.pid, e.id);
          log(`${nm(e.pid)} ${AUG_ICON[e.id] || '✨'} <b>${A.name}</b> ${A.kind === 'active' ? '사용' : '발동'} ${esc(sub)}`, 'hot');
          break;
        }
        case 'augFx': {
          const A = E.AUGS[e.id];
          if (A.small && !e.big) popup(e.pid, e.id); else splash(e.pid, e.id, e.target != null ? `→ ${st.players[e.target].name}` : '');
          if (!A.small) log(`${nm(e.pid)} ${AUG_ICON[e.id] || '✨'} <b>${A.name}</b> 발동`, 'hot');
          break;
        }
        case 'peek': if (e.priv === me) showPeek(e); break;
        case 'cardMove': {
          const from = e.from === 'draw' ? centerOf($('#pileDraw')) : seatXY(e.from);
          const to = e.to === 'draw' ? centerOf($('#pileDraw')) : seatXY(e.to);
          for (let i = 0; i < e.n; i++) ghost(from, to, { delay: i * 90, scale: 0.6 });
          break;
        }
        case 'handsMoved': banner(e.kind === 'rotate' ? '🎡 손패 대이동!' : '🔃 손패 바꿔치기!', '#d0bfff'); SFX.shuffle(); handEls.forEach(el => el.remove()); handEls.clear(); render(true); break;
        case 'handReset': if (e.pid === me) { handEls.forEach(el => el.remove()); handEls.clear(); render(true); } SFX.shuffle(); break;
        case 'discardChoice': {
          const to = centerOf($('#pileDiscard'));
          for (let i = 0; i < e.cards.length; i++) ghost(seatXY(e.pid), to, { delay: i * 90, id: e.cards[i], scale: 0.8, fade: true });
          log(`${nm(e.pid)} ${e.cards.map(cardLbl).join(' ')} 버림 (${{ light: '가벼운 손', seven: '무늬 마술사', magnet: '자석' }[e.kind] || ''})`);
          SFX.flip(); break;
        }
        case 'turn': if (e.pid === me && !dealing) { SFX.turn(); lastTick = -1; if (document.hidden) document.title = '🔔 내 차례! — 증강 원카드'; } break;
        case 'gameOver':
          log({ stalemate: '더 이상 진행할 수 없어 손패 수로 순위 결정', time: '⏱ 시간 종료! 남은 사람은 손패 적은 순', remain: `남은 사람 ${st.cfg.endAtRemain}명 — 손패 적은 순으로 순위 결정` }[e.reason] || '게임 종료!', 'hot');
          if (e.reason === 'time') banner('⏱ 시간 종료!', '#ffd43b');
          setTimeout(showResult, 1700);
          break;
      }
    }
  }

  /* ---------------- 증강 화면 ---------------- */
  const AUG_ICON = {
    light: '🪶', armor: '🛡️', oc6: '⏳', sharpEye: '👁️', ironface: '🗿', seven: '🎩', relaxed: '☕', pick2: '🎯', swap1: '🔄', sharp2: '🔪', sharpA: '🗡️', jokerPlus: '🤡', three: '🧱', firstAid: '🩹', scout: '🔭', reshuffle: '🔀',
    wildSuit: '🌈', pickpocket: '🧤', thorns: '🌵', whirl: '🌪️', reflect: '💢', counter: '🥊', twins: '👯', xray: '🩻', chain: '⛓️', dump: '📦', cap: '🧢', wild7: '7️⃣', seal: '🔒', share: '🎁', snipe: '🏹', magnet: '🧲',
    rotate: '🎡', swapFewest: '🔃', greedy: '💰', fate: '🔮', undying: '👼', bomb: '💣', blackhole: '🕳️', mirror: '🪞', crown: '👑', tidy: '🧹', lastTwo: '✌️', copy: '📋', immune: '✨', comeback: '🚀'
  };
  let mode = null, lastPhaseNo = 0;
  const kindLbl = (id, uses) => { const A = E.AUGS[id]; return A.kind === 'active' ? `액티브 · ${uses == null ? A.uses : uses}회` : A.kind === 'instant' ? '즉시' : A.puses ? `패시브 · ${uses == null ? A.puses : uses}회` : '패시브'; };
  // 지금 쓸 수 있는 액티브인지 (UI 버튼 활성화용, 최종 판정은 엔진)
  function usableNow(id, v) {
    const A = E.AUGS[id];
    if (A.kind !== 'active' || id === 'pick2' || id === 'tidy') return false;
    const atkOnly = ['firstAid', 'counter', 'mirror'];
    if (atkOnly.indexOf(id) >= 0) return v.attack > 0;
    if (['swap1', 'reshuffle', 'whirl', 'fate'].indexOf(id) >= 0 && v.attack > 0) return false;
    if (id === 'share') return v.hand.length >= 3;
    if (id === 'blackhole') return v.hand.length >= 4;
    return true;
  }
  function renderAugBox(v, myAugTurn) {
    const box = $('#augList'); if (!box) return;
    const mine = v.players[me].augs;
    if (!mine.length) { box.innerHTML = `<div class="note">${v.cfg.augments ? '아직 증강이 없어요' : '증강 꺼짐'}</div>`; return; }
    box.innerHTML = mine.map(a => {
      const A = E.AUGS[a.id];
      const usedUp = (A.kind === 'active' || A.puses) && a.uses <= 0;
      const btn = A.kind === 'active' && a.uses > 0 ? (isJ() ? (a.id === 'redraw' ? '<span class="note">뽑은 뒤</span>' : `<button class="jelly sm y" data-use="${a.id}" ${myAugTurn && usableJ(a.id, v) ? '' : 'disabled'}>사용</button>`) : a.id === 'pick2' ? '<span class="note">뽑을 때</span>' : a.id === 'tidy' ? '<span class="note">여러 장 내기</span>' : a.id === 'wildSuit' ? `<button class="jelly sm y" data-use="${a.id}" ${myAugTurn && v.attack === 0 ? '' : 'disabled'}>사용</button>` : `<button class="jelly sm y" data-use="${a.id}" ${myAugTurn && usableNow(a.id, v) ? '' : 'disabled'}>사용</button>`) : '';
      return `<div class="augRow g-${A.g}${usedUp ? ' used' : ''}" data-tip="${a.id}"><div class="ic">${AUG_ICON[a.id] || '✨'}</div><div class="tx"><div class="an">${A.name}</div><div class="ak">${kindLbl(a.id, a.uses)}${usedUp ? ' · 다 씀' : (A.kind === 'active' || A.puses) ? ` · ${a.uses}회 남음` : ''}</div></div>${btn}</div>`;
    }).join('');
    box.querySelectorAll('[data-use]').forEach(b => b.onclick = ev => { ev.stopPropagation(); startUse(b.dataset.use); });
    box.querySelectorAll('[data-tip]').forEach(r => { r.onmouseenter = () => showTip(r, r.dataset.tip); r.onmouseleave = hideTip; r.onclick = () => showTip(r, r.dataset.tip); });
  }
  function showTip(el, id) {
    hideTip();
    const A = E.AUGS[id]; const t = document.createElement('div'); t.id = 'augTip';
    t.innerHTML = `<b>${AUG_ICON[id] || ''} ${A.name}</b><span class="gtag g-${A.g}">${E.GRADE_NAME[A.g]}</span> <span class="gtag">${kindLbl(id)}</span><div style="margin-top:6px">${A.desc}</div>`;
    root.appendChild(t);
    const c = centerOf(el);
    t.style.left = (c.x - 320) + 'px'; t.style.top = Math.max(10, c.y - 40) + 'px';
  }
  function hideTip() { const t = $('#augTip'); if (t) t.remove(); }

  function renderPick(v) {
    const box = $('#augPick');
    const ph = v.phase;
    if (!ph && v.augOffer && !dealing && !BOT) { renderOffer(v, box); return; }
    if (!ph || dealing) { box.classList.add('hidden'); box.innerHTML = ''; box.dataset.key = ''; return; }
    box.classList.remove('hidden');
    const mineDone = !ph.offers || ph.done[me];
    const key = [ph.no, mineDone, (ph.offers || []).join(), (ph.rerolled || []).join(), Object.values(ph.done).join()].join('|');
    if (box.dataset.key === key) return;
    const firstShow = lastPhaseNo !== ph.no; lastPhaseNo = ph.no;
    box.dataset.key = key;
    const who = v.players.filter(p => ph.done[p.id] !== undefined).map(p => `<span class="${ph.done[p.id] ? 'ok' : ''}"><i style="background:${p.color}">${p.id + 1}</i>${esc(p.name)} ${ph.done[p.id] ? '✓' : '…'}</span>`).join('');
    const gsum = ph.grades ? ph.grades.map(g => `<span class="gtag g-${g}" style="font-size:18px;vertical-align:middle">${E.GRADE_NAME[g]}</span>`).join(' ') : '';
    const luck = ph.grades ? (ph.grades.every(g => g === 'P') ? '🌈 프리즘 대박!' : ph.grades.every(g => g === 'S') ? '🥲 실버만… 증강 카드를 노려 보세요' : '') : '';
    const head = `<div><div class="apT">✨ 증강 선택 ${gsum}</div>${luck ? `<div class="apWait" style="text-align:center;font-size:20px">${luck}</div>` : ''}<div class="apTimer"><i></i></div></div>`;
    let body;
    if (mineDone) {
      const mine = v.players[me].augs;
      body = `<div class="apWait">${ph.offers ? '선택 완료! 다른 사람을 기다리는 중…' : '관전 중 — 다른 사람이 증강을 고르는 중…'}</div>` + (mine.length ? `<div class="apWho">${mine.map(a => `<span class="g-${E.AUGS[a.id].g}">${AUG_ICON[a.id] || ''} ${E.AUGS[a.id].name}</span>`).join('')}</div>` : '');
    } else {
      body = `<div class="apCards">${ph.offers.map((id, i) => { const A = E.AUGS[id]; return `<div class="apSlot${firstShow ? ' in' : ''}" style="animation-delay:${i * 90}ms"><div class="apCard g-${A.g}" data-i="${i}"><div class="apIcon">${AUG_ICON[id] || '✨'}</div><div class="apName">${A.name}</div><div class="apKind">${E.GRADE_NAME[A.g]} · ${kindLbl(id)}</div><div class="apDesc">${A.desc}</div><div class="apPick">👆 클릭해서 선택</div></div><button class="apRR" data-rr="${i}" ${ph.rerolled[i] || BOT ? 'disabled' : ''}>🔄 ${ph.rerolled[i] ? '새로고침 끝' : '새로고침 <small>(' + E.GRADE_NAME[A.g] + ' 안에서)</small>'}</button></div>`; }).join('')}</div>`;
    }
    box.innerHTML = head + body + `<div class="apWho">${who}</div>`;
    box.querySelectorAll('.apCard').forEach(c => c.onclick = ev => { if (BOT || ev.target.closest('[data-rr]')) return; SFX.click(); send({ t: 'augPick', idx: +c.dataset.i }); });
    box.querySelectorAll('[data-rr]').forEach(b => b.onclick = ev => { ev.stopPropagation(); SFX.shuffle(); send({ t: 'augReroll', idx: +b.dataset.rr }); });
  }

  // 증강 카드를 뽑았을 때: 나만 보는 새로고침 없는 3택1 (판은 계속 진행)
  function renderOffer(v, box) {
    const o = v.augOffer;
    const key = 'offer|' + o.id;
    box.classList.remove('hidden');
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    const gsum = o.grades.map(g => `<span class="gtag g-${g}" style="font-size:18px;vertical-align:middle">${E.GRADE_NAME[g]}</span>`).join(' ');
    box.innerHTML = `<div><div class="apT">🎴 증강 카드! ${gsum}</div><div class="apWait" style="text-align:center;font-size:18px">하나 고르세요 (새로고침 없음)${v.augOfferMore ? ` · 남은 증강 카드 ${v.augOfferMore}장` : ''}</div><div class="apTimer"><i></i></div></div>
      <div class="apCards">${o.offers.map((id, i) => { const A = E.AUGS[id]; return `<div class="apSlot in" style="animation-delay:${i * 90}ms"><div class="apCard g-${A.g}" data-i="${i}"><div class="apIcon">${AUG_ICON[id] || '✨'}</div><div class="apName">${A.name}</div><div class="apKind">${E.GRADE_NAME[A.g]} · ${kindLbl(id)}</div><div class="apDesc">${A.desc}</div><div class="apPick">👆 클릭해서 선택</div></div></div>`; }).join('')}</div>`;
    box.querySelectorAll('.apCard').forEach(c => c.onclick = () => { SFX.click(); send({ t: 'augCardPick', idx: +c.dataset.i }); });
  }
  /* 증강 사용 흐름: 대상/카드 고르기 */
  const MODE_TXT = {
    swap1: '버릴 카드 1장을 고르세요', pickpocket: '대신 줄 카드 1장을 고르세요', blackhole: '더미에 넣을 카드 3장을 고르세요',
    share: '줄 카드 2장을 고르세요', xray: '손패를 볼 사람을 고르세요', snipe: '2장 뽑게 할 사람을 고르세요', shareT: '카드를 줄 사람을 고르세요',
    wildSuit: '무늬를 바꿔 낼 카드를 고르세요'
  };
  function startUse(id) {
    if (!st || st.cur !== me || BOT) return;
    hideTip();
    const A = E.AUGS[id];
    SFX.click();
    switch (A.need) {
      case 'cards1': mode = { kind: 'cards', aug: id, need: 1, sel: [] }; break;
      case 'cards3': mode = { kind: 'cards', aug: id, need: 3, sel: [] }; break;
      case 'target': mode = { kind: 'target', aug: id }; break;
      case 'pos': mode = { kind: 'pos', aug: id }; break;
      case 'target+cards2': mode = { kind: 'target', aug: id, then: 2 }; break;
      case 'wild': mode = { kind: 'wild', aug: id, sel: [] }; break;
      case 'suitRank': openFate(); return;
      default: mode = null; send({ t: 'aug', id }); return;
    }
    render();
  }
  function openFate() {
    let suit = null;
    openModal(`<h2>🔮 운명 조작 — 맨 위 카드를 무엇으로?</h2><div class="suitPick">${E.SUITS.map(s => `<button data-s="${s}" class="${s === 'H' || s === 'D' ? 'red' : ''}">${E.SUIT_SYM[s]}<small>${E.SUIT_NAME[s]}</small></button>`).join('')}</div>
      <div class="suitPick" id="rankPick" style="flex-wrap:wrap;max-width:760px">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(r => `<button data-r="${r}" style="width:52px;height:56px;font-size:24px;font-weight:900;color:var(--navy)">${E.RANK_LBL[r]}</button>`).join('')}</div>
      <div class="mrow"><button class="jelly w sm" id="mCancel">취소</button></div>`, 'fate');
    document.querySelectorAll('.suitPick button[data-s]').forEach(b => b.onclick = () => { suit = b.dataset.s; document.querySelectorAll('.suitPick button[data-s]').forEach(x => x.style.background = x === b ? '#fff3bf' : '#fff'); });
    document.querySelectorAll('#rankPick button').forEach(b => b.onclick = () => { if (!suit) { SFX.bad(); return; } closeModal(); send({ t: 'aug', id: 'fate', suit, rank: +b.dataset.r }); });
    $('#mCancel').onclick = closeModal;
  }
  function renderMode() {
    const mb = $('#modeBar');
    if (!mode) { mb.classList.add('hidden'); return; }
    let txt = '', okBtn = '', cancel = '<button class="jelly sm w" id="mbNo">취소</button>';
    if (mode.kind === 'choice') {
      txt = `${{ light: '🪶 가벼운 손', seven: '🎩 무늬 마술사', magnet: '🧲 자석' }[mode.ck] || ''} — 버릴 카드 ${mode.need}장을 고르세요 <span class="cd" style="color:#e03131"></span>`;
      cancel = '';
      if (mode.need > 1) okBtn = `<button class="jelly sm g" id="mbOk" ${mode.sel.length === mode.need ? '' : 'disabled'}>확인 (${mode.sel.length}/${mode.need})</button>`;
    } else if (mode.kind === 'cards') {
      txt = `${AUG_ICON[mode.aug]} ${MODE_TXT[mode.aug] || ''}`;
      if (mode.need > 1) okBtn = `<button class="jelly sm g" id="mbOk" ${mode.sel.length === mode.need ? '' : 'disabled'}>확인 (${mode.sel.length}/${mode.need})</button>`;
    } else if (mode.kind === 'target') txt = `${AUG_ICON[mode.aug]} ${mode.then ? MODE_TXT.shareT : MODE_TXT[mode.aug]} — 자리를 클릭`;
    else if (mode.kind === 'wild') txt = `${AUG_ICON.wildSuit} ${MODE_TXT.wildSuit}`;
    else if (mode.kind === 'pos') txt = `${AUG_ICON[mode.aug]} ${MODE_TXT[mode.aug]}`;
    else if (mode.kind === 'multi') {
      txt = `👯 같이 낼 카드를 고르세요 (첫 카드는 낼 수 있어야 함)`;
      okBtn = `<button class="jelly sm g" id="mbOk" ${mode.sel.length >= 2 ? '' : 'disabled'}>${mode.sel.length}장 내기</button>`;
    }
    mb.innerHTML = `<span>${txt}</span>${okBtn}${cancel}`;
    mb.classList.remove('hidden');
    if ($('#mbNo')) $('#mbNo').onclick = () => { mode = null; render(); };
    if ($('#mbOk')) $('#mbOk').onclick = () => submitMode();
  }
  function submitMode() {
    if (!mode) return;
    const m = mode;
    if (m.kind === 'choice') { mode = null; send({ t: 'choose', cards: m.sel.slice() }); return; }
    if (m.kind === 'cards') { mode = null; send(Object.assign({ t: 'aug', id: m.aug, cards: m.sel.slice() }, m.target != null ? { target: m.target } : {})); return; }
    if (m.kind === 'multi') {
      const all = m.sel.slice(), last = E.CARDS[all[all.length - 1]];
      const go = suit => { mode = null; send({ t: 'play', card: all[0], extra: all.slice(1), suit }); };
      if (!last.joker && last.r === 7 && st.cfg.seven) suitPicker(s => go(s)); else go();
    }
  }
  function suitPicker(cb, title) {
    openModal(`<h2>${title || '무늬를 선언하세요'}</h2><div class="suitPick">${E.SUITS.map(s => `<button data-s="${s}" class="${s === 'H' || s === 'D' ? 'red' : ''}">${E.SUIT_SYM[s]}<small>${E.SUIT_NAME[s]}</small></button>`).join('')}</div>
      <div class="mrow"><button class="jelly w sm" id="mCancel">취소</button></div>`, 'suit');
    document.querySelectorAll('.suitPick button').forEach(b => b.onclick = () => { closeModal(); cb(b.dataset.s); });
    $('#mCancel').onclick = closeModal;
  }
  function modeCardClick(id) {
    const m = mode;
    if (m.kind === 'target' || m.kind === 'pos') { SFX.bad(); return; }
    if (m.kind === 'wild') {
      const c = E.CARDS[id];
      if (c.joker) { SFX.bad(); return; }
      suitPicker(s => {
        const ctx = E.ctxFor(st, me);
        if (!E.canPlay(ctx, id, { id, s, r: c.r, joker: null })) { SFX.bad(); log('⚠ 그 무늬로도 낼 수 없는 카드예요', 'sys'); return; }
        mode = null; send({ t: 'play', card: id, asSuit: s, suit: c.r === 7 ? s : undefined });
      }, `${E.cardName(id)} → 어떤 무늬로 낼까요?`);
      return;
    }
    const i = m.sel.indexOf(id);
    if (i >= 0) m.sel.splice(i, 1);
    else {
      if (m.kind === 'multi' && !m.sel.length && E.legalCards(st, me).indexOf(id) < 0) { SFX.bad(); log('⚠ 첫 카드는 지금 낼 수 있는 카드여야 해요', 'sys'); return; }
      if (m.need && m.sel.length >= m.need) m.sel.shift();
      m.sel.push(id);
    }
    SFX.click();
    if (m.need === 1 && m.sel.length === 1) { submitMode(); return; }
    render();
  }
  function onSeatClick(pid) {
    if (!mode || mode.kind !== 'target' || !st || st.players[pid].status !== 'playing') return;
    SFX.click();
    if (mode.then) { mode = { kind: 'cards', aug: mode.aug, need: mode.then, sel: [], target: pid }; render(); return; }
    const id = mode.aug; mode = null;
    send({ t: 'aug', id, target: pid });
  }
  function showPeek(e) {
    if (splashBusy) { setTimeout(() => showPeek(e), 250); return; } // 스플래시가 끝난 뒤에 보여줌 (겹침 방지)
    const box = $('#peekBox');
    let title = '';
    if (e.what === 'draw') title = '🔭 뽑는 더미 맨 위 카드';
    else if (e.took != null) title = `🧤 ${esc(st.players[e.target].name)}의 카드 3장 — 초록 테두리를 가져왔어요`;
    else title = `🩻 ${esc(st.players[e.target].name)}의 손패 (${e.cards.length}장)`;
    box.innerHTML = `<h3>${title}</h3><div class="pc"></div>`;
    const pc = box.querySelector('.pc');
    e.cards.slice().sort((a, b) => sortKey(a) - sortKey(b)).forEach(id => { const c = cardEl(id); if (id === e.took) c.classList.add('took'); pc.appendChild(c); });
    box.classList.remove('hidden');
    clearTimeout(showPeek.t); showPeek.t = setTimeout(() => box.classList.add('hidden'), e.dur || 3500);
  }
  /* 큰 스플래시 (차례대로 — 겹치지 않게 줄 세움) / 작은 팝업 (자리 옆, 겹치면 위로 쌓음) */
  const splashQ = []; let splashBusy = false;
  function splash(pid, id, sub) { splashQ.push([pid, id, sub]); if (!splashBusy) nextSplash(); }
  function nextSplash() {
    const it = splashQ.shift(); if (!it) { splashBusy = false; return; }
    splashBusy = true;
    const [pid, id, sub] = it; const A = E.AUGS[id]; const p = st && st.players[pid];
    const d = document.createElement('div'); d.className = 'spl g-' + A.g;
    d.innerHTML = `<div class="si">${AUG_ICON[id] || '✨'}</div><div class="sn">${A.name}!</div>${p ? `<div class="sw" style="background:${p.color}">${p.id + 1} ${esc(p.name)}</div>` : ''}<div class="ss">${esc(sub || A.desc)}</div>`;
    $('#splash').appendChild(d);
    SFX.aug(A.g);
    setTimeout(nextSplash, splashQ.length > 1 ? 700 : 1200);
    setTimeout(() => d.remove(), 1750);
  }
  const popStack = {};
  function popup(pid, id) {
    const A = E.AUGS[id]; const xy = seatXY(pid);
    const k = popStack[pid] = (popStack[pid] || 0) + 1;
    const d = document.createElement('div'); d.className = 'pop g-' + A.g;
    d.textContent = `${AUG_ICON[id] || '✨'} ${A.name}`;
    if (pid === me) { d.style.left = '150px'; d.style.top = (712 - (k - 1) * 30) + 'px'; } else { d.style.left = xy.x + 'px'; d.style.top = (xy.y - 58 - (k - 1) * 30) + 'px'; }
    $('#tableArea').appendChild(d);
    SFX.click();
    setTimeout(() => { d.remove(); popStack[pid] = Math.max(0, popStack[pid] - 1); }, 1650);
  }

  /* ===================== 멀티플레이 (PeerJS, 방장 권위) =====================
   * 방장: 진짜 상태(st)와 Table을 가진다. 판정·셔플·분배·증강 추첨 전부 방장.
   * 참가자: "이거 할게" 요청만 보낸다. 방장은 사람마다 viewFor(자기 손패만) + 걸러낸 이벤트를 보낸다.
   * 하트비트 2초, 9초 무응답이면 AI가 이어받고, 다시 들어오면 돌려준다.
   */
  const NET = {
    role: 'solo', peer: null, code: '', inRoom: false, inGame: false,
    members: [],          // 방장: [{token, name, conn, lastSeen, pid, host, away}]
    hostConn: null, lastHost: 0, offset: 0, lastVer: -1, lastActVer: -1, actPending: false, myToken: '',
    roomState: null, hbId: 0, chatAt: 0, reconnTimer: 0, rx: [],
    peerId(code) { return 'aoc-onecard-' + code; },
    peerOpts() {
      if (params.get('peerhost')) return { host: params.get('peerhost'), port: +(params.get('peerport') || 9000), path: '/', secure: false, debug: 0, config: { iceServers: [] } };
      return {
        debug: 0, config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
            { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
          ]
        }
      };
    },
    token() {
      let t = store.get('tok', '');
      if (!t) { t = Math.random().toString(36).slice(2, 12); store.set('tok', t); }
      return t;
    },
    newCode() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c = ''; for (let i = 0; i < 5; i++) c += a[Math.floor(Math.random() * a.length)]; return c; },
    inviteLink() { return location.origin + location.pathname + '?room=' + this.code + (params.get('peerhost') ? `&peerhost=${params.get('peerhost')}&peerport=${params.get('peerport') || 9000}` : ''); },
    banner(text, kind) {
      const b = $('#netBanner');
      if (!text) { b.classList.add('hidden'); return; }
      b.textContent = text; b.className = kind || ''; b.classList.remove('hidden');
    },
    noPeerLib() { return typeof window.Peer !== 'function'; },

    /* ---------------- 방장 ---------------- */
    // 방 칸(1~10번방): peer id = aoc-onecard-<반코드>-r<번호>
    ns() { return (S.cls || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'open'; },
    slotCode(n) { return this.ns() + '-r' + n; },
    label(code) { const m = /-r(\d+)$/.exec(code || ''); return m ? m[1] + '번방' : code; },
    noLibModal() { openModal('<h2>멀티플레이를 쓸 수 없어요</h2><div class="note">PeerJS를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.</div><div class="mrow"><button class="jelly" id="mClose">닫기</button></div>'); $('#mClose').onclick = closeModal; },
    createRoom(slot, tries) {
      if (this.noPeerLib()) { this.noLibModal(); return; }
      this.leave();
      this.role = 'host'; this.code = slot ? this.slotCode(slot) : this.newCode(); this.myToken = this.token();
      this.members = [{ token: this.myToken, name: S.name || '방장', conn: null, lastSeen: performance.now(), host: true }];
      this.banner('방을 만드는 중…');
      const peer = this.peer = new window.Peer(this.peerId(this.code), this.peerOpts());
      peer.on('open', () => { this.banner(''); this.enterRoom(); this.startHB(); });
      peer.on('connection', conn => this.onConn(conn));
      peer.on('error', e => {
        if (e.type === 'unavailable-id' && slot) { this.leave(); this.browse(); openModal(`<h2>${slot}번방은 방금 누가 만들었어요</h2><div class="note">목록을 새로 불러왔어요. 다른 방을 골라 주세요.</div><div class="mrow"><button class="jelly" id="mClose">확인</button></div>`); $('#mClose').onclick = closeModal; return; }
        if (e.type === 'unavailable-id' && (tries || 0) < 3) { this.createRoom(null, (tries || 0) + 1); return; }
        if (e.type === 'peer-unavailable') return;
        this.banner('연결 오류: ' + (e.type || e.message), 'bad');
      });
      peer.on('disconnected', () => { if (this.role === 'host') { this.banner('시그널 서버와 끊김 — 다시 연결 중…', 'bad'); try { peer.reconnect(); } catch (e) { } } });
    },
    onConn(conn) {
      conn.on('data', d => this.hostRecv(conn, d));
      conn.on('close', () => { const m = this.members.find(x => x.conn === conn); if (m) m.conn = null; });
      conn.on('error', () => { });
    },
    hostRecv(conn, d) {
      if (!d || typeof d !== 'object') return;
      let m = this.members.find(x => x.conn === conn);
      if (d.t === 'probe') {
        this.send(conn, { t: 'info', mode: S.mode, host: this.members[0].name, n: this.members.filter(x => x.host || (x.conn && x.conn.open)).length, total: Math.max(S.roomTotal || 4, this.members.length), inGame: this.inGame });
        setTimeout(() => { try { conn.close(); } catch (e) { } }, 400);
        return;
      }
      if (d.t === 'hello') {
        const tok = String(d.token || '').slice(0, 20);
        const name = String(d.name || '손님').replace(/[<>]/g, '').trim().slice(0, 8) || '손님';
        const old = this.members.find(x => x.token === tok);
        if (old) { // 다시 들어옴
          old.conn = conn; old.lastSeen = performance.now();
          if (st && this.inGame && old.pid != null && st.players[old.pid]) {
            const p = st.players[old.pid];
            if (p.away) { p.away = false; p.isAI = false; this.sysEvent({ t: 'net', kind: 'back', pid: old.pid }); }
            this.send(conn, { t: 'start', view: E.viewFor(st, old.pid), now: performance.now(), code: this.code });
          } else this.broadcastRoom();
          return;
        }
        if (this.inGame) { this.send(conn, { t: 'reject', msg: '게임이 진행 중이에요. 이번 판이 끝나면 다시 들어와 주세요.' }); setTimeout(() => conn.close(), 500); return; }
        if (this.members.length >= capOf(S.mode)) { this.send(conn, { t: 'reject', msg: `방이 꽉 찼어요 (최대 ${capOf(S.mode)}명).` }); setTimeout(() => conn.close(), 500); return; }
        let nm2 = name, k = 2; while (this.members.some(x => x.name === nm2)) nm2 = name.slice(0, 6) + k++;
        this.members.push({ token: tok, name: nm2, conn, lastSeen: performance.now() });
        this.addChat({ sys: true, text: `${nm2} 님이 들어왔어요` }, true);
        this.broadcastRoom();
        return;
      }
      if (!m) return;
      m.lastSeen = performance.now();
      if (d.t === 'hb') return;
      if (d.t === 'chat') {
        const now = performance.now();
        if (m.chatAt && now - m.chatAt < 400) return;
        m.chatAt = now;
        const text = String(d.text || '').slice(0, 60).trim(); if (!text) return;
        const idx = this.members.indexOf(m);
        this.addChat({ name: m.name, color: COLORS[idx % 10], seat: idx + 1, text }, true);
        return;
      }
      if (d.t === 'act' && st && table && this.inGame && m.pid != null) {
        const p = st.players[m.pid];
        if (!p || p.away) return;
        const r = table.act(m.pid, d.a || {}, performance.now());
        if (!r.ok) this.send(conn, { t: 'err', msg: r.err });
      }
    },
    send(conn, msg) { try { if (conn && conn.open) conn.send(msg); } catch (e) { } },
    roomInfo() {
      return {
        t: 'room', code: this.code, mode: S.mode, total: Math.min(capOf(S.mode), Math.max(S.roomTotal || 4, this.members.length)), cfg: curCfg(),
        players: this.members.map((m, i) => ({ name: m.name, color: COLORS[i % 10], host: !!m.host, online: !!m.host || !!(m.conn && m.conn.open), seat: i + 1 }))
      };
    },
    broadcastRoom() {
      if (this.role !== 'host') return;
      const info = this.roomInfo();
      this.roomState = info;
      for (const m of this.members) if (m.conn) this.send(m.conn, info);
      if (this.inRoom) renderRoom(info);
    },
    enterRoom() {
      this.inRoom = true; this.inGame = false;
      stopGame(); showScreen('#room');
      if (this.role === 'host') {
        $('#rOpts').appendChild($('#opts')); // 옵션은 방장만 수정
        this.broadcastRoom();
      }
    },
    hostStart() {
      if (this.role !== 'host') return;
      this.members = this.members.filter(m => m.host || (m.conn && m.conn.open)); // 끊긴 사람 정리
      if (this.members.length > capOf(S.mode)) { openModal(`<h2>사람이 너무 많아요</h2><div class="note">조커잡기는 최대 ${capOf(S.mode)}명이에요.</div><div class="mrow"><button class="jelly" id="mClose">확인</button></div>`); $('#mClose').onclick = closeModal; return; }
      const total = Math.min(capOf(S.mode), Math.max(S.roomTotal || 4, this.members.length));
      const specs = [];
      this.members.forEach((m, i) => { m.pid = i; specs.push({ name: m.name, isAI: !!(m.host && BOT), persona: 'safe', color: COLORS[i % 10] }); });
      let ai = 0;
      while (specs.length < total) { const i = specs.length; specs.push({ name: AI_NAMES[ai++ % AI_NAMES.length], isAI: true, persona: PERSONAS[Math.floor(Math.random() * 3)], color: COLORS[i % 10] }); }
      this.inRoom = false; this.inGame = true;
      $('#lobbyOptsHome').appendChild($('#opts'));
      beginGame(specs, curCfg(), 0, () => this.pushAll([]));
      // 참가자들에게 시작 알림 (각자 자기 시점)
      for (const m of this.members) if (m.conn && m.pid != null) this.send(m.conn, { t: 'start', view: E.viewFor(st, m.pid), now: performance.now(), code: this.code });
    },
    // 비공개 정보 거르기: 남의 카드 id는 절대 안 보냄
    sanitize(evs, pid) {
      const out = [];
      for (const e of evs) {
        if (e.priv != null && e.priv !== pid) continue;
        const o = Object.assign({}, e);
        if (o.cards && (o.t === 'draw' || o.t === 'handReset') && o.pid !== pid) delete o.cards;
        if (o.cards && o.t === 'callout' && o.target !== pid && o.from !== pid) delete o.cards;
        if (o.vis) { if (o.vis.indexOf(pid) < 0) { delete o.card; delete o.cards; delete o.give; delete o.get; } delete o.vis; }
        if (o.t === 'augFx') { if (o.cards && o.target !== pid) delete o.cards; if (o.hits) o.hits = o.hits.map(h => ({ pid: h.pid, cards: h.pid === pid ? h.cards : undefined })); }
        out.push(o);
      }
      return out;
    },
    pushAll(evs) {
      if (this.role !== 'host' || !st) return;
      const now = performance.now();
      for (const m of this.members) {
        if (!m.conn || m.pid == null || !m.conn.open) continue;
        this.send(m.conn, { t: 'up', evs: this.sanitize(evs, m.pid), view: E.viewFor(st, m.pid), now });
      }
    },
    sysEvent(e) { onEvents([e]); this.pushAll([e]); },
    toRoom() {
      if (this.role === 'host') {
        this.inGame = false;
        for (const m of this.members) if (m.conn) this.send(m.conn, { t: 'toRoom' });
        // 끊긴 사람은 방에서 정리
        this.members = this.members.filter(m => m.host || (m.conn && m.conn.open));
        this.enterRoom();
      } else if (this.role === 'client') {
        this.inRoom = true; stopGame(); showScreen('#room');
        if (this.roomState) renderRoom(this.roomState);
      }
    },
    startHB() {
      clearInterval(this.hbId);
      this.hbId = setInterval(() => {
        const now = performance.now();
        if (this.role === 'host') {
          let roomDirty = false;
          for (const m of this.members) {
            if (m.host) continue;
            const silent = now - m.lastSeen > 9000;
            if (silent && this.inGame && st && m.pid != null && st.players[m.pid] && !st.players[m.pid].away && !st.over) {
              const p = st.players[m.pid]; p.away = true; p.isAI = true; p.persona = 'safe';
              this.sysEvent({ t: 'net', kind: 'drop', pid: m.pid });
            }
            if (silent && !this.inGame && this.members.includes(m)) { m.drop = true; roomDirty = true; }
          }
          if (roomDirty) { const gone = this.members.filter(m => m.drop); this.members = this.members.filter(m => !m.drop); gone.forEach(g => this.addChat({ sys: true, text: `${g.name} 님이 나갔어요` }, true)); this.broadcastRoom(); }
          else if (!this.inGame) this.broadcastRoom();
          if (this.inGame) this.pushAll([]); // 하트비트 겸 상태 동기화
          else for (const m of this.members) if (m.conn) this.send(m.conn, { t: 'hb' });
        } else if (this.role === 'client') {
          if (this.hostConn && this.hostConn.open) this.send(this.hostConn, { t: 'hb' });
          if ((this.inRoom || this.inGame) && now - this.lastHost > 9000) {
            this.banner('방장과 연결이 끊겼어요 — 다시 연결하는 중…', 'bad');
            this.reconnect();
          }
        }
      }, 2000);
    },

    /* ---------------- 방 목록 (1~10번방) ---------------- */
    browse() {
      if (this.noPeerLib()) { this.noLibModal(); return; }
      this.leave();
      this.role = 'browse'; this.slots = new Array(10).fill(null).map(() => ({ st: 'probe' }));
      $('#lName').value = S.name; $('#lCls').value = S.cls;
      showScreen('#rooms'); renderSlots();
      const peer = this.peer = new window.Peer(undefined, this.peerOpts());
      peer.on('open', () => this.probeAll());
      peer.on('error', e => {
        if (e.type !== 'peer-unavailable') return;
        const m = /(aoc-onecard-\S+)/.exec(String(e.message || ''));
        const n = m ? this.slotOfId(m[1]) : 0;
        if (n) this.setSlot(n, { st: 'empty' });
      });
      clearInterval(this.browseTimer);
      this.browseTimer = setInterval(() => { if (this.role === 'browse' && !$('#rooms').classList.contains('hidden')) this.probeAll(); }, 6000);
    },
    slotOfId(id) { for (let n = 1; n <= 10; n++) if (this.peerId(this.slotCode(n)) === id) return n; return 0; },
    setSlot(n, v) { if (this.role !== 'browse') return; this.slots[n - 1] = v; renderSlots(); },
    probeAll() {
      if (this.role !== 'browse' || !this.peer || !this.peer.open) return;
      for (let n = 1; n <= 10; n++) this.probe(n);
    },
    probe(n) {
      const id = this.peerId(this.slotCode(n));
      let done = false;
      const conn = this.peer.connect(id, { serialization: 'json', reliable: true });
      const fin = v => { if (done) return; done = true; try { conn.close(); } catch (e) { } if (v) this.setSlot(n, v); };
      conn.on('open', () => this.send(conn, { t: 'probe' }));
      conn.on('data', d => { if (d && d.t === 'info') fin({ mode: d.mode === 'joker' ? 'joker' : 'onecard', st: d.inGame ? 'game' : 'wait', host: String(d.host || '').slice(0, 8), n: d.n | 0, total: d.total | 0 }); });
      conn.on('error', () => fin({ st: 'empty' }));
      setTimeout(() => fin(this.slots[n - 1] && this.slots[n - 1].st === 'probe' ? { st: 'empty' } : null), 3000); // 없는 방은 시그널 서버가 5초 뒤에야 알려 줘서, 3초 안에 응답 없으면 빈 방으로 봄
    },

    /* ---------------- 참가자 ---------------- */
    showJoin(code) {
      this.code = String(code).replace(/[^A-Za-z0-9-]/g, '').slice(0, 40);
      showScreen('#join');
      $('#jCode').textContent = this.label(this.code).endsWith('번방') ? this.label(this.code) : '방 ' + this.code;
      $('#jName').value = S.name;
      $('#jMsg').textContent = '';
      if (params.get('autojoin') === '1') setTimeout(() => $('#jGo').click(), 300);
    },
    join() {
      if (this.noPeerLib()) { $('#jMsg').textContent = 'PeerJS를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.'; return; }
      S.name = ($('#jName').value || '').trim().slice(0, 8); saveLobby();
      if (!S.name) { $('#jMsg').textContent = '이름을 입력해 주세요'; return; }
      this.role = 'client'; this.myToken = this.token(); this.lastHost = performance.now();
      $('#jMsg').textContent = '연결하는 중…'; $('#jGo').disabled = true;
      if (this.peer) { try { this.peer.destroy(); } catch (e) { } }
      const peer = this.peer = new window.Peer(undefined, this.peerOpts());
      peer.on('open', () => this.connectHost());
      peer.on('error', e => {
        if (e.type === 'peer-unavailable') { $('#jMsg').textContent = '방을 찾을 수 없어요. 링크를 확인하거나 방장이 방을 열었는지 확인해 주세요.'; $('#jGo').disabled = false; return; }
        $('#jMsg').textContent = '연결 오류: ' + (e.type || e.message); $('#jGo').disabled = false;
      });
      peer.on('disconnected', () => { if (this.role === 'client') { try { peer.reconnect(); } catch (e) { } } });
      this.startHB();
    },
    connectHost() {
      const conn = this.hostConn = this.peer.connect(this.peerId(this.code), { serialization: 'json', reliable: true });
      conn.on('open', () => { this.lastHost = performance.now(); this.send(conn, { t: 'hello', token: this.myToken, name: S.name }); this.banner(''); });
      conn.on('data', d => this.clientRecv(d));
      conn.on('close', () => { if (this.role === 'client') this.banner('방장과 연결이 끊겼어요 — 다시 연결하는 중…', 'bad'); });
    },
    reconnect() {
      if (this.role !== 'client' || !this.peer) return;
      const now = performance.now();
      if (now - (this.reconnAt || 0) < 3000) return;
      this.reconnAt = now;
      if (this.peer.disconnected) { try { this.peer.reconnect(); } catch (e) { } }
      try { if (this.hostConn) this.hostConn.close(); } catch (e) { }
      if (!this.peer.destroyed) this.connectHost();
    },
    clientRecv(d) {
      if (!d || typeof d !== 'object') return;
      this.lastHost = performance.now();
      if (window.__aocRx) window.__aocRx.push(d);
      switch (d.t) {
        case 'room': this.roomState = d; if (!this.inGame) { if (!this.inRoom) { this.inRoom = true; showScreen('#room'); } renderRoom(d); } break;
        case 'reject': if (this.inGame || this.inRoom) { stopGame(); this.leave(); showScreen('#lobby'); openModal(`<h2>${esc(d.msg)}</h2><div class="mrow"><button class="jelly" id="mClose">확인</button></div>`); $('#mClose').onclick = closeModal; } else { $('#jMsg').textContent = d.msg; $('#jGo').disabled = false; this.leave(); } break;
        case 'start': this.inRoom = false; this.inGame = true; this.lastVer = -1; this.lastActVer = -1; this.actPending = false; this.code = d.code || this.code; beginClientGame(d.view, d.now); break;
        case 'up': {
          if (!this.inGame || !st) return;
          const ns = this.stFromView(d.view, d.now);
          const changed = d.view.ver !== this.lastVer || d.evs.length;
          this.lastVer = d.view.ver;
          st = ns; this.actPending = false;
          if (d.evs.length) onEvents(d.evs);
          else if (changed && !dealing) render();
          if (st.over && !resultShown) setTimeout(showResult, 1700);
          break;
        }
        case 'err': this.actPending = false; SFX.bad(); log('⚠ ' + d.msg, 'sys'); break;
        case 'chat': this.addChat(d.msg, false); break;
        case 'toRoom': this.toRoom(); break;
        case 'hb': break;
      }
    },
    // 방장이 보낸 시점(view)으로 엔진 모양의 상태를 다시 만든다 (남의 손패는 장수만큼 빈 카드)
    stFromView(v, hostNow) {
      if (v.mode === 'joker') return jStFromView(v, hostNow);
      const off = performance.now() - hostNow; this.offset = off;
      const t = x => (x ? x + off : x);
      const me2 = v.me;
      const ph = v.phase ? {
        no: v.phase.no, start: t(v.phase.start), dl: t(v.phase.dl), done: v.phase.done,
        offers: v.phase.offers ? { [me2]: v.phase.offers } : {}, grades: v.phase.grades ? { [me2]: v.phase.grades } : {}, rerolled: v.phase.rerolled ? { [me2]: v.phase.rerolled } : {}
      } : null;
      const discard = new Array(Math.max(0, v.discardCount - v.discardTop.length)).fill(-1).concat(v.discardTop);
      return {
        cfg: v.cfg, players: v.players.map(p => ({
          id: p.id, name: p.name, isAI: p.isAI, persona: p.persona, color: p.color, status: p.status, place: p.place, away: p.away,
          hand: p.id === me2 ? v.hand.slice() : new Array(p.count).fill(-1),
          oc: p.oc ? { st: p.oc.st, dl: t(p.oc.dl), grace: t(p.oc.grace), id: 0 } : null,
          augs: p.augs.map(a => ({ id: a.id, uses: a.uses })), extra: p.extra,
          played: p.s.played, drawn: p.s.drawn, recvAtk: p.s.recvAtk, dealtAtk: p.s.dealtAtk, maxHand: p.s.maxHand, augCards: p.s.augCards, augUsed: p.s.augUsed, called: p.s.called,
          choice: p.id === me2 && v.choice ? Object.assign({}, v.choice, { dl: t(v.choice.dl) }) : null, picking: p.picking,
          augOffers: p.id === me2 && v.augOffer ? [Object.assign({}, v.augOffer, { dl: t(v.augOffer.dl) })].concat(new Array(v.augOfferMore || 0).fill({ id: -1, offers: [], grades: [], dl: 0 })) : []
        })),
        draw: new Array(v.drawCount).fill(-1), discard, removed: [], eff: v.eff, attack: v.attack, dir: v.dir, cur: v.cur,
        turnId: v.turnId, turnStart: t(v.turnStart), over: v.over, ranks: v.ranks, deckSize: v.deckSize, ver: v.ver,
        stats: Object.assign({}, v.stats, { startAt: t(v.stats.startAt), endAt: t(v.stats.endAt) }),
        phase: ph, seal: v.seal, lastAttacker: v.lastAttacker, stalemate: v.stalemate, augRounds: v.augRounds, extraDecks: v.extraDecks
      };
    },
    sendAct(a) {
      if (!this.hostConn || !this.hostConn.open) { SFX.bad(); log('⚠ 방장과 연결이 끊겨 있어요', 'sys'); return; }
      this.actPending = true; this.lastActVer = st ? st.ver : -1;
      this.send(this.hostConn, { t: 'act', a });
    },
    // 참가자 자동 플레이 (테스트용 ?bot=1): 내 시점만 보고 엔진 AI로 결정
    clientTick(now) {
      if (!BOT || !st || st.over || this.actPending) return;
      if (st.ver === this.botVer && now - (this.botAt || 0) < 1500) return;
      const v = E.viewFor(st, me);
      let a = null;
      if (v.phase && v.phase.offers && !v.phase.done[me]) a = E.aiPickAug(v, Math.random);
      else if (v.augOffer) a = E.aiPickOffer(v, Math.random);
      else if (v.choice) a = { t: 'choose', cards: v.hand.slice(0, v.choice.n) };
      else if (v.players[me].oc && v.players[me].oc.st === 'win') a = { t: 'declare' };
      else if (!v.phase && v.cur === me && v.players[me].status === 'playing') a = E.aiChoose(v, Math.random);
      if (!a) return;
      this.botVer = st.ver; this.botAt = now;
      this.sendAct(a);
    },

    /* ---------------- 공통 ---------------- */
    chat(text) {
      text = String(text || '').trim().slice(0, 60); if (!text) return;
      if (this.role === 'host') this.addChat({ name: this.members[0].name, color: COLORS[0], seat: 1, text }, true);
      else if (this.role === 'client' && this.hostConn) this.send(this.hostConn, { t: 'chat', text });
    },
    addChat(msg, broadcast) {
      if (broadcast && this.role === 'host') for (const m of this.members) if (m.conn) this.send(m.conn, { t: 'chat', msg });
      const html = msg.sys ? `<div class="ln sys">${esc(msg.text)}</div>` : `<div class="ln"><span class="who" style="background:${msg.color}">${msg.seat}</span><b>${esc(msg.name)}</b> ${esc(msg.text)}</div>`;
      for (const q of ['#chatBody', '#rChat']) {
        const box = $(q); if (!box) continue;
        box.insertAdjacentHTML('beforeend', html);
        while (box.children.length > 100) box.firstChild.remove();
        box.scrollTop = box.scrollHeight;
      }
      if (!msg.sys && $('#chatBody').classList.contains('hidden') && !$('#game').classList.contains('hidden')) $('#chatDot').classList.remove('hidden');
      if (!msg.sys) SFX.click();
    },
    leave() {
      clearInterval(this.hbId); clearInterval(this.browseTimer);
      if (this.role === 'host') for (const m of this.members) if (m.conn) { this.send(m.conn, { t: 'reject', msg: '방장이 방을 닫았어요.' }); }
      const p = this.peer; this.peer = null;
      if (p) setTimeout(() => { try { p.destroy(); } catch (e) { } }, 300);
      if ($('#lobbyOptsHome') && $('#opts').parentNode !== $('#lobbyOptsHome')) $('#lobbyOptsHome').appendChild($('#opts'));
      this.role = 'solo'; this.inRoom = false; this.inGame = false; this.members = []; this.hostConn = null;
      this.banner('');
    }
  };
  function renderSlots() {
    const box = $('#slotGrid'); if (!box || !NET.slots) return;
    box.innerHTML = NET.slots.map((s, i) => {
      const n = i + 1;
      if (s.st === 'probe') return `<div class="slot probe"><div class="no">${n}번방</div><div class="sub">확인 중…</div></div>`;
      if (s.st === 'empty') return `<button class="slot empty" data-make="${n}"><div class="no">${n}번방</div><div class="sub">빈 방</div><div class="act">🏠 방 만들기</div></button>`;
      const ml = `<div class="sub">${s.mode === 'joker' ? '🤡 조커잡기' : '🃏 원카드'}</div>`;
      if (s.st === 'game') return `<div class="slot game dis"><div class="no">${n}번방</div>${ml}<div class="sub">👑 ${esc(s.host)}</div><div class="sub">🎮 게임 중 · ${s.n}명</div></div>`;
      return `<button class="slot wait" data-join="${n}"><div class="no">${n}번방</div>${ml}<div class="sub">👑 ${esc(s.host)}</div><div class="sub">👥 ${s.n}명 대기 중 (총 ${Math.max(s.total, s.n)}자리)</div><div class="act">참가하기 →</div></button>`;
    }).join('');
    box.querySelectorAll('[data-make]').forEach(b => b.onclick = () => { if (!saveListName()) return; SFX.click(); NET.createRoom(+b.dataset.make); });
    box.querySelectorAll('[data-join]').forEach(b => b.onclick = () => { if (!saveListName()) return; SFX.click(); const code = NET.slotCode(+b.dataset.join); NET.leave(); NET.showJoin(code); $('#jName').value = S.name; NET.join(); });
  }
  function saveListName() {
    S.name = ($('#lName').value || '').trim().slice(0, 8);
    if (!S.name) { $('#lName').focus(); $('#lName').style.borderColor = '#e03131'; return false; }
    saveLobby(); return true;
  }
  $('#lName').oninput = () => { $('#lName').style.borderColor = ''; };
  $('#lCls').onchange = () => { S.cls = ($('#lCls').value || '').trim().slice(0, 10); store.set('cls', S.cls); NET.slots = NET.slots.map(() => ({ st: 'probe' })); renderSlots(); NET.probeAll(); };
  $('#lRefresh').onclick = () => { NET.slots = NET.slots.map(() => ({ st: 'probe' })); renderSlots(); NET.probeAll(); };
  $('#lBack').onclick = () => { NET.leave(); showScreen('#lobby'); };
  function renderRoom(info) {
    $('#rCode').textContent = NET.label(info.code);
    $('#rLink').value = NET.inviteLink();
    const isHost = NET.role === 'host';
    const total = info.total;
    $('#rTotal').textContent = total;
    $('#rTotalRow').classList.toggle('hidden', !isHost);
    $('#rCount').textContent = `${info.mode === 'joker' ? '🤡 조커잡기' : '🃏 원카드'} · 사람 ${info.players.length}명 + AI ${Math.max(0, total - info.players.length)}명`;
    const seats = [];
    for (let i = 0; i < Math.max(total, info.players.length); i++) {
      const p = info.players[i];
      if (p) seats.push(`<div class="rs"><i style="background:${p.color}">${i + 1}</i><b>${esc(p.name)}</b>${p.host ? ' 👑' : ''}${p.online ? '' : ' <span class="note">연결 중…</span>'}</div>`);
      else seats.push(`<div class="rs ai"><i style="background:${COLORS[i % 10]}">${i + 1}</i><b>${AI_NAMES[(i - info.players.length) % AI_NAMES.length]}</b> <span class="note">AI</span></div>`);
    }
    $('#rSeats').innerHTML = seats.join('');
    $('#rStart').classList.toggle('hidden', !isHost);
    $('#rWait').classList.toggle('hidden', isHost);
    if (!isHost) $('#rOpts').innerHTML = `<div style="overflow:auto;max-height:420px">${rulesHTML(info.cfg)}</div>`;
  }
  $('#rCopy').onclick = () => {
    const link = $('#rLink').value;
    const done = () => { $('#rCopy').textContent = '✅ 복사됨!'; setTimeout(() => $('#rCopy').textContent = '🔗 링크 복사', 1500); };
    try { navigator.clipboard.writeText(link).then(done, () => { $('#rLink').select(); document.execCommand('copy'); done(); }); } catch (e) { $('#rLink').select(); document.execCommand('copy'); done(); }
  };
  $('#rMinus').onclick = () => { S.roomTotal = Math.max(2, Math.max(NET.members.length, (S.roomTotal || 4) - 1)); store.set('roomTotal', S.roomTotal); NET.broadcastRoom(); };
  $('#rPlus').onclick = () => { S.roomTotal = Math.min(capOf(S.mode), (S.roomTotal || 4) + 1); store.set('roomTotal', S.roomTotal); NET.broadcastRoom(); };
  $('#rStart').onclick = () => { SFX.init(); NET.hostStart(); };
  $('#rLeave').onclick = () => { NET.leave(); showScreen('#lobby'); };
  $('#jGo').onclick = () => { SFX.init(); NET.join(); };
  $('#jName').addEventListener('keydown', e => { if (e.key === 'Enter') $('#jGo').click(); });
  $('#jBack').onclick = () => { NET.leave(); history.replaceState(null, '', location.pathname); showScreen('#lobby'); };
  const sendChat = (inp) => { const v = inp.value; inp.value = ''; NET.chat(v); };
  $('#rChatSend').onclick = () => sendChat($('#rChatIn'));
  $('#rChatIn').addEventListener('keydown', e => { if (e.key === 'Enter') sendChat($('#rChatIn')); });
  $('#chatSend').onclick = () => sendChat($('#chatIn'));
  $('#chatIn').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') sendChat($('#chatIn')); });

  /* ---------------- 로그 ---------------- */
  function log(html, cls) {
    const lb = $('#logBody');
    const d = document.createElement('div'); d.className = 'ln' + (cls ? ' ' + cls : ''); d.innerHTML = html;
    lb.appendChild(d);
    while (lb.children.length > 300) lb.firstChild.remove();
    lb.scrollTop = lb.scrollHeight;
  }

  /* ---------------- 결과 ---------------- */
  function showResult() {
    if (!st || resultShown) return;
    if (isJ()) { showResultJ(); return; }
    resultShown = true;
    const v = E.viewFor(st, me);
    const mins = Math.max(0, (st.stats.endAt - st.stats.startAt) / 60000);
    const list = v.ranks.map((pid, k) => {
      const p = v.players[pid];
      const ex = p.status === 'bankrupt' ? '파산' : p.status === 'done' ? '완주' : `남은 손패 ${p.count}장`;
      return `<div class="rk ${p.place === 1 ? 'p1' : ''}" style="animation-delay:${0.25 + k * 0.08}s"><span class="pl">${p.place === 1 ? '🥇' : p.place === 2 ? '🥈' : p.place === 3 ? '🥉' : p.place + '등'}</span><i style="background:${p.color}">${pid + 1}</i><span class="nm">${esc(p.name)}${pid === me ? ' (나)' : ''} <span style="font-size:15px">${p.augs.map(a => AUG_ICON[a.id] || '').join('')}</span></span><span class="st2">낸 카드 ${p.s.played} · 받은 공격 ${p.s.recvAtk} · 준 공격 ${p.s.dealtAtk}</span><span class="ex">${ex}</span></div>`;
    }).join('');
    // 웃고 넘길 칭호 (운 나쁜 사람에게도 하나씩)
    const award = (icon, title, key, unit, min) => {
      const ps = v.players.slice().sort((a, b) => b.s[key] - a.s[key]);
      const top = ps[0]; if (!top || top.s[key] < (min || 1)) return '';
      return `<div class="aw"><span class="ai">${icon}</span><div><b>${title}</b><span><i style="background:${top.color}">${top.id + 1}</i>${esc(top.name)} · ${top.s[key]}${unit}</span></div></div>`;
    };
    const awards = [award('💣', '폭격기', 'dealtAtk', '장 공격', 4), award('😭', '불운상', 'recvAtk', '장 받음', 4), award('🎒', '짐꾼', 'maxHand', '장까지 쌓음', 10),
      award('🍀', '행운아', 'augCards', '장 증강 카드', 1), award('✨', '증강 장인', 'augUsed', '회 발동', 2), award('👀', '매의 눈', 'called', '회 원카드 공격', 1)].join('');
    const ma = st.stats.maxAttack ? `+${st.stats.maxAttack} (${esc(st.players[st.stats.maxAttackBy].name)})` : '없음';
    const myPlace = v.players[me].place;
    const mu = Object.entries(st.stats.augUses).sort((a, b) => b[1] - a[1])[0];
    const mvp = mu ? `${AUG_ICON[mu[0]] || '✨'} ${E.AUGS[mu[0]].name} (${mu[1]}회)` : '없음';
    $('#resCard').innerHTML = `<h1>${myPlace === 1 ? '🎉 승리!' : '게임 종료'}</h1><div class="note">내 순위: ${myPlace}등 · 진행 ${mins.toFixed(1)}분 · ${st.stats.turns}턴</div>
      <div id="resList">${list}</div>
      ${awards ? `<div id="awards">${awards}</div>` : ''}
      <div id="resHi"><div class="hi"><b>💥 가장 큰 공격</b><span>${ma}</span></div><div class="hi"><b>📣 원카드 공격</b><span>${st.stats.callouts}회</span></div><div class="hi"><b>✨ MVP 증강</b><span>${mvp}</span></div></div>
      <div class="mrow">${NET.role === 'solo' ? '<button class="jelly w" id="rLobby">로비로</button><button class="jelly g" id="rAgain">▶ 다시 하기</button>' : NET.role === 'host' ? '<button class="jelly w" id="rRoom">🏠 방으로</button><button class="jelly g" id="rAgain">▶ 같은 멤버로 다시 하기</button>' : '<button class="jelly w" id="rRoom">🏠 방으로</button><span class="note">방장이 다시 시작하면 바로 들어가요</span>'}</div>`;
    $('#result').classList.remove('hidden');
    if ($('#rLobby')) $('#rLobby').onclick = toLobby;
    if ($('#rRoom')) $('#rRoom').onclick = () => { stopGame(); NET.toRoom(); };
    if ($('#rAgain')) $('#rAgain').onclick = () => { $('#result').classList.add('hidden'); if (NET.role === 'host') NET.hostStart(); else startGame(); };
    if (myPlace === 1) SFX.win(); else SFX.one();
    confetti();
  }

/*JUI*/
  if (params.get('room')) NET.showJoin(params.get('room'));
  else if (params.get('auto') === '1') setTimeout(startGame, 200);
})();
