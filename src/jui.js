  /* ===================== 조커잡기 모드 화면 (v14~) =====================
   * ui.js 안에 빌드 때 끼워 넣음 (같은 클로저: st, me, table, NET, cardEl, seatEls, handEls, render, log, banner, SFX … 공유)
   */
  const JG = window.JokerGame;
  function isJ() { return !!(st && st.mode === 'joker'); }
  Object.assign(AUG_ICON, {
    peek: '👀', redraw: '🔁', pairSense: '💞', poker: '😐', pressure: '⏱️', gift: '🎀',
    see: '🔍', double: '👐', tracker: '📡', refuse: '🙅', trade: '🤝', gift2: '💝',
    passJ: '🤡', shield: '🛡️', thief: '🦝', mind: '🧠', escape: '🎫', fateSwap: '🎲'
  });
  Object.assign(MODE_TXT, {
    peek: '엿볼 카드를 가운데에서 고르세요', gift: '카드를 줄 사람을 고르세요', gift2: '카드를 줄 사람을 고르세요', trade: '맞바꿀 사람을 고르세요',
    passJ: '조커를 떠넘길 사람을 고르세요', thief: '뽑을 사람을 고르세요', escape: '버릴 카드 1장을 고르세요 (가진 사람 손의 짝과 함께 버려져요)'
  });
  function optDefJ() { return [
    { h: '진행' },
    { k: 'timeLimit', l: '시간 제한', o: [0, 5, 8, 10, 15], u: '분', z: '끔' },
    { k: 'turnSec', l: '턴 제한', o: [0, 10, 15, 20, 30], u: '초', z: '끔' },
    { k: 'pairColor', l: '짝은 같은 색끼리만 (♠♣ / ♥♦)' },
    { k: 'showHover', l: '고르는 손 위치 보이기 (심리전)' },
    { k: 'augments', l: '✨ 증강 사용' },
    { k: 'augCards', l: '🎴 증강 카드 2장 섞기' },
    { h: '화면' }, { k: '_fast', l: 'AI 빠르게' }
  ]; }
  function setEngine(m) {
    E = m === 'joker' ? window.JokerGame : window.OneCard;
    jFanEls.forEach(el => el.remove()); jFanEls = []; jPileKey = ''; jPend = null; jSeeUntil = 0;
    $('#game').classList.toggle('jk', m === 'joker');
    $('#felt .logo').textContent = m === 'joker' ? 'AUGMENT JOKER' : 'AUGMENT ONE CARD';
    $('#sideTop .title').textContent = m === 'joker' ? '🤡 조커잡기' : '🃏 증강 원카드';
  }
  function applyLobbyMode() {
    const j = S.mode === 'joker';
    $('#lobbyCard h1').innerHTML = j ? '🤡 <span class="a">증강</span> 조커잡기<small>조커를 마지막까지 든 사람이 꼴찌 · 최대 8명 · 강의실 쉬는 시간용</small>'
      : '🃏 <span class="a">증강</span> 원카드<small>한국식 원카드 + 로그라이크 증강 · 강의실 쉬는 시간용</small>';
    const note = $('#aiMinus') && $('#aiMinus').closest('.field').querySelector('.note');
    if (note) note.textContent = `(총 2~${capOf(S.mode)}명)`;
  }
  function setLobbyMode(m) {
    if (m === S.mode) return;
    if (NET.role === 'host' && NET.members.length > capOf(m)) { SFX.bad(); openModal(`<h2>사람이 너무 많아요</h2><div class="note">조커잡기는 최대 ${capOf(m)}명이에요. 지금 ${NET.members.length}명이 있어요.</div><div class="mrow"><button class="jelly" id="mClose">확인</button></div>`); $('#mClose').onclick = closeModal; return; }
    S.mode = m;
    S.aiN = Math.min(S.aiN, capOf(m) - 1);
    S.roomTotal = Math.min(S.roomTotal || 4, capOf(m)); store.set('roomTotal', S.roomTotal);
    SFX.click(); saveLobby(); buildOpts(); buildSeatPreview(); applyLobbyMode();
  }

  /* ---------- 규칙표 ---------- */
  function rulesHTMLJ(cfg) {
    const on = v => v ? '' : ' class="off"';
    const rows = [
      ['덱', `트럼프 52장 + 조커 1장 = 53장${cfg.augments && cfg.augCards ? ` + 증강 카드 ${cfg.augCardN}장` : ''}`, true],
      ['인원', '2~8명 · 카드는 전부 나눠 줌 (사람마다 1장 차이 날 수 있음)', true],
      ['짝', cfg.pairColor ? '숫자가 같고 색도 같으면 짝 (♠♣ 검정 / ♥♦ 빨강)' : '숫자만 같으면 짝 (무늬·색 상관없음)', true],
      ['시작', '받은 패에서 짝은 자동으로 버림', true],
      ['차례', '다음 사람의 뒷면 패에서 1장을 골라 가져옴 → 짝이 맞으면 자동으로 버림 → 가져온 사람의 다음 사람 차례', true],
      ['심리전', '내 패는 언제든 끌어서 순서 바꾸기 · 🔀 섞기 · 눌러서 한 장 들기(튀어나오게)', true],
      ['고르는 손', cfg.showHover ? '고르는 사람의 손(커서) 위치가 모두에게 보임 — 내 패를 고를 때 어떤 카드 위에 있는지 보임' : '안 보임', cfg.showHover],
      ['순위', '손패를 다 없앤 순서대로 등수 · 마지막까지 조커를 든 사람이 꼴찌 (🃏 조커 당첨)', true],
      ['시간 제한', cfg.timeLimit ? `${cfg.timeLimit}분 — 시간이 되면 남은 사람은 손패 적은 순 (조커 든 사람은 꼴찌)` : '없음', cfg.timeLimit > 0],
      ['턴 제한', cfg.turnSec ? `${cfg.turnSec}초 (넘기면 무작위로 가져옴)` : '없음', cfg.turnSec > 0],
      ['증강', cfg.augments ? `시작 때 3택1 한 번 — 칸마다 등급을 따로 뽑음(실버 ${Math.round(cfg.augChance[0] * 100)}% · 골드 ${Math.round(cfg.augChance[1] * 100)}% · 프리즘 ${Math.round(cfg.augChance[2] * 100)}%), 카드마다 새로고침 1회(같은 등급 안에서)` : '끔', cfg.augments],
      ['증강 카드', cfg.augments && cfg.augCards ? `덱에 ${cfg.augCardN}장 — 짝이 없어서 손에 남는 '가짜 조커'. 남의 패에서 이 카드를 뽑은 사람은 새로고침 없는 3택1을 받고 카드는 사라짐` : '없음', cfg.augments && cfg.augCards]
    ];
    return `<table class="rules">${rows.map(r => `<tr><th>${r[0]}</th><td${on(r[2])}>${r[1]}</td></tr>`).join('')}</table>`;
  }

  /* ---------- 참가자: 방장이 보낸 시점으로 상태 재구성 ---------- */
  function jStFromView(v, hostNow) {
    const off = performance.now() - hostNow; NET.offset = off;
    const t = x => (x ? x + off : x);
    const v2 = JSON.parse(JSON.stringify(v));
    v2.turnStart = t(v.turnStart); v2.stats.startAt = t(v.stats.startAt); v2.stats.endAt = t(v.stats.endAt);
    if (v2.phase) { v2.phase.start = t(v.phase.start); v2.phase.dl = t(v.phase.dl); }
    if (v2.augOffer) v2.augOffer.dl = t(v.augOffer.dl);
    if (v2.redraw) v2.redraw.dl = t(v.redraw.dl);
    if (v2.intel && v2.intel.dl) v2.intel.dl = t(v.intel.dl);
    const m = v.me;
    return {
      mode: 'joker', __view: v2, cfg: v.cfg, cur: v.cur, src: v.src, turnId: v.turnId, turnStart: v2.turnStart, over: v.over, ranks: v.ranks,
      ver: v.ver, deckSize: v.deckSize, stats: v2.stats, loser: v.loser,
      phase: v2.phase ? { no: v2.phase.no, start: v2.phase.start, dl: v2.phase.dl, done: v2.phase.done, offers: v2.phase.offers ? { [m]: v2.phase.offers } : {}, grades: v2.phase.grades ? { [m]: v2.phase.grades } : {}, rerolled: v2.phase.rerolled ? { [m]: v2.phase.rerolled } : {} } : null,
      players: v.players.map(p => ({
        id: p.id, name: p.name, isAI: p.isAI, persona: p.persona, color: p.color, status: p.status, place: p.place, away: p.away,
        augs: p.augs.map(a => ({ id: a.id, uses: a.uses })), s: p.s, picking: p.picking,
        hand: p.id === m ? v.hand.slice() : new Array(p.count).fill(-1), raised: p.id === m ? v.raised : null,
        redraw: p.id === m ? v2.redraw : null,
        augOffers: p.id === m && v2.augOffer ? [v2.augOffer].concat(new Array(v.augOfferMore || 0).fill({ id: -1, offers: [], grades: [], dl: 0 })) : []
      }))
    };
  }

  /* ---------- 렌더 ---------- */
  let jFanEls = [], jPileKey = '', jSeeUntil = 0, jPend = null;
  function usableJ(id, v) {
    const A = E.AUGS[id];
    if (!A || A.kind !== 'active' || id === 'redraw') return false;
    const giftable = v.hand.some(c => c !== E.JOKER && !E.CARDS[c].aug);
    if (id === 'passJ') return v.hand.indexOf(E.JOKER) >= 0;
    if (id === 'escape') return v.hand.length <= 2 && giftable;
    if (id === 'gift' || id === 'gift2') return giftable;
    if (id === 'peek') return !!(v.players[v.src] && v.players[v.src].count > 0);
    return true;
  }
  function renderJ(fanIn) {
    const v = E.viewFor(st, me);
    const myP = v.players[me];
    const myTurn = v.cur === me && myP.status === 'playing' && !v.over;
    v.players.forEach(p => {
      if (p.id === me) return;
      const el = seatEls[p.id]; if (!el) return;
      const shown = dealing ? 0 : p.count;
      el.classList.toggle('cur', v.cur === p.id && !v.over && p.status === 'playing');
      el.classList.toggle('src', v.src === p.id && !v.over && !v.phase && p.status === 'playing');
      el.classList.toggle('done', p.status === 'done'); el.classList.remove('bankrupt');
      el.querySelector('.cnt b').textContent = shown;
      el.querySelector('.cnt').classList.remove('warn');
      el.querySelector('.minis').innerHTML = Array.from({ length: Math.min(4, Math.ceil(shown / 3)) }, (_, i) => `<span style="left:${4 + i * 4}px;top:${-i * 1}px"></span>`).join('');
      el.querySelector('.stw').innerHTML = p.status === 'done' ? `<div class="st done">${p.place}등</div>` : v.over && p.loser ? '<div class="st bk">🃏 꼴찌</div>' : '';
      const tg = el.querySelector('.tag'); const tgt = p.away ? '🔌 끊김 · AI 대신' : p.isAI ? 'AI · ' + E.PERSONA[p.persona] : '사람'; if (tg.textContent !== tgt) { tg.textContent = tgt; tg.className = 'tag ' + (p.away ? 'away' : p.isAI ? p.persona : 'me'); }
      el.querySelector('.sAugs').innerHTML = p.augs.map(a => `<span class="g-${E.AUGS[a.id].g}${(E.AUGS[a.id].kind === 'active' || E.AUGS[a.id].puses) && a.uses <= 0 ? ' u' : ''}" title="${E.AUGS[a.id].name} — ${E.AUGS[a.id].desc}">${AUG_ICON[a.id] || '✨'}</span>`).join('');
      el.querySelector('.ocw').innerHTML = p.picking ? '<div class="ocdot" style="background:#7048e8">🎴 고르는 중</div>' : v.jokerAt === p.id && !v.over ? '<div class="ocdot" style="background:#e03131">📡 조커!</div>' : '';
    });
    $('#meBox').classList.toggle('cur', myTurn);
    $('#meBox .sub').textContent = myP.status === 'done' ? `${myP.place}등!` : v.over && myP.loser ? '🃏 조커 당첨' : `손패 ${dealing ? 0 : myP.count}장`;
    const sp = $('#spot'); const sxy = v.over ? { x: 615, y: 375 } : seatXY(v.cur);
    sp.style.left = sxy.x + 'px'; sp.style.top = sxy.y + 'px';
    renderJCenter(v, myTurn);
    renderJPile(v);
    renderJHand(dealing ? [] : v.hand, v, fanIn);
    const cur = v.players[v.cur], src = v.players[v.src];
    const tm = $('#turnMsg');
    if (v.over) tm.innerHTML = '게임 종료!';
    else if (v.phase) tm.innerHTML = '✨ 증강 고르는 중…';
    else if (myP.status === 'done') tm.innerHTML = `🎉 ${myP.place}등 탈출! <span style="font-size:17px">관전 중 — ${esc(cur.name)} → ${src ? esc(src.name) : ''}</span>`;
    else if (v.redraw) tm.innerHTML = '<span class="hot">🔁 다시 뽑을까요?</span>';
    else if (myTurn && src) tm.innerHTML = `<span class="hot">내 차례!</span> ${esc(src.name)}의 패에서 1장 고르세요${v.takesLeft > 1 ? ` <b>(${v.takesLeft}장)</b>` : ''}`;
    else if (v.src === me) tm.innerHTML = `<span class="hot">${esc(cur.name)}가 내 패를 고르는 중!</span> <span style="font-size:16px">끌어서 순서 바꾸기 · 눌러서 들기</span>`;
    else tm.innerHTML = `${esc(cur.name)} → ${src ? esc(src.name) : ''}의 패`;
    $('#btnOne').classList.add('hidden'); $('#btnCall').classList.add('hidden');
    $('#btnShuf').disabled = myP.status !== 'playing' || v.over || BOT;
    if (mode && mode.kind !== 'choice' && (!myTurn || v.phase || v.redraw)) mode = null;
    const myAugTurn = myTurn && !v.phase && !v.redraw && !BOT;
    renderAugBox(v, myAugTurn);
    renderPick(v);
    renderModeJ(v);
    seatEls.forEach((el, i) => { if (el && i !== me) el.classList.toggle('pick', !!(mode && mode.kind === 'target' && v.players[i].status === 'playing')); });
  }
  const nmJ = pid => { const p = st.players[pid]; return p ? `<span class="who" style="background:${p.color}">${pid + 1}</span>${esc(p.name)}` : ''; };
  function renderJCenter(v, myTurn) {
    const box = $('#jCenter'), fan = box.querySelector('.jFan'), hand = box.querySelector('.jHandIc');
    const src = v.players[v.src];
    if (v.over || v.phase || dealing || !src || src.status !== 'playing') {
      jFanEls.forEach(el => el.remove()); jFanEls = [];
      box.querySelector('.jHead').innerHTML = v.phase ? '✨ 증강 고르는 중…' : '';
      box.querySelector('.jSub').textContent = ''; hand.classList.add('hidden');
      return;
    }
    box.querySelector('.jHead').innerHTML = `${nmJ(v.cur)} 🫳 ${v.src === me ? '<b style="color:#ffd43b">내 패</b>' : nmJ(v.src) + '의 패'}`;
    const n = src.count;
    while (jFanEls.length < n) {
      const el = cardEl(0, false); el.dataset.i = jFanEls.length;
      el.addEventListener('click', () => onFanClick(+el.dataset.i));
      el.addEventListener('pointerenter', () => onFanEnter(+el.dataset.i));
      fan.appendChild(el); jFanEls.push(el);
    }
    while (jFanEls.length > n) jFanEls.pop().remove();
    const sp = n > 1 ? Math.min(80, 560 / (n - 1)) : 0, total = sp * (n - 1) + 100, x0 = (700 - total) / 2;
    const now = performance.now();
    const marks = {};
    if (v.intel && v.intel.from === src.id) for (const m of v.intel.marks) if (m.kind !== 'see' || !v.intel.dl || now < v.intel.dl) marks[m.idx] = m;
    if (v.intel && v.intel.dl && now < v.intel.dl) jSeeUntil = v.intel.dl;
    const can = myTurn && !v.redraw && !BOT && (!mode || mode.kind === 'pos');
    jFanEls.forEach((el, i) => {
      el.style.left = (x0 + i * sp) + 'px'; el.style.zIndex = i + 1;
      el.classList.toggle('can', can && i !== v.noIdx);
      el.classList.toggle('up', src.raisedIdx === i);
      el.classList.toggle('hov', !!(v.hover && v.hover.from === src.id && v.hover.idx === i));
      el.classList.toggle('no', i === v.noIdx);
      const mk = marks[i], key = mk ? mk.kind + mk.card : '';
      if (el.dataset.mk !== key) {
        el.dataset.mk = key; el.innerHTML = '';
        el.classList.remove('mk-peek', 'mk-see', 'mk-mind');
        if (mk) { el.appendChild(cardEl(mk.card)); el.classList.add('mk-' + mk.kind); }
      }
    });
    if (v.hover && v.hover.from === src.id && v.hover.idx < n) {
      hand.classList.remove('hidden');
      hand.style.left = (x0 + v.hover.idx * sp + 50) + 'px';
      hand.style.top = '190px';
    } else hand.classList.add('hidden');
    let sub = '';
    if (myTurn && !v.redraw) sub = mode && mode.kind === 'pos' ? '👀 엿볼 카드를 누르세요' : v.intel && v.intel.none ? '🧠 이 패엔 조커가 없어요' : '카드를 눌러 가져오기';
    else if (v.src === me) sub = '내 패를 고르는 중 — 아래 내 카드에 주황 테두리가 손 위치예요';
    box.querySelector('.jSub').textContent = sub;
  }
  function renderJPile(v) {
    const key = v.pileCount + '|' + v.pileTop.join(',');
    if (key === jPileKey) return; jPileKey = key;
    const top = v.pileTop.slice(-4);
    $('#jPile').innerHTML = `<div class="pc">${top.map((id, i) => cardEl(id).outerHTML.replace('class="card', `style="--x:${i * 18}px;--r:${(i % 2 ? 8 : -6)}deg" class="card`)).join('')}</div><div class="lb">버린 짝 ${v.pileCount / 2}쌍</div>`;
  }
  function renderJHand(hand, v, fanIn) {
    if (jPend && (performance.now() - jPend.at > 2000 || jPend.order.length !== hand.length || jPend.order.some(x => hand.indexOf(x) < 0) || jPend.order.join() === hand.join())) jPend = null;
    const ids = jPend ? jPend.order : hand;
    const keep = new Set(ids);
    handEls.forEach((el, id) => { if (!keep.has(id)) { el.remove(); handEls.delete(id); } });
    const n = ids.length;
    const sp = n > 1 ? Math.min(76, 900 / (n - 1)) : 0, total = sp * (n - 1) + 100, x0 = 615 - total / 2;
    const rStep = Math.min(4.5, 44 / Math.max(n, 1));
    const hovIdx = v.hover && v.hover.from === me ? v.hover.idx : -1;
    const box = $('#hand');
    box.classList.toggle('picking', !!(mode && mode.kind === 'cards'));
    const fresh = [];
    ids.forEach((id, i) => {
      let el = handEls.get(id);
      if (!el) { el = cardEl(id); handEls.set(id, el); box.appendChild(el); fresh.push(el); bindJCard(el, id); }
      const off = i - (n - 1) / 2, rot = off * rStep;
      el._rot = rot;
      if (!el.classList.contains('drag')) {
        el.style.left = (x0 + i * sp) + 'px';
        const edge = n > 1 ? off / ((n - 1) / 2) : 0;
        el.style.top = (822 + edge * edge * Math.min(26, n * 2.2)) + 'px';
        el.style.setProperty('--rot', rot + 'deg');
        el.style.zIndex = 10 + i;
      }
      el.classList.remove('ok', 'dim');
      el.classList.toggle('up', v.raised === id);
      el.classList.toggle('hov', hovIdx === i);
      el.classList.toggle('sel', !!(mode && mode.sel && mode.sel.indexOf(id) >= 0));
    });
    if (fanIn) fresh.forEach((el, i) => flyInJ(el, i * 40));
  }
  function flyInJ(el, delay, from) {
    from = from || { x: 615, y: 375 };
    const left = parseFloat(el.style.left) + 50, top = parseFloat(el.style.top) + 72;
    el.animate([{ transform: `translate(${from.x - left}px,${from.y - top}px) rotate(-20deg) scale(.9)` }, { transform: `rotate(${el._rot}deg)` }],
      { duration: 380, delay, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
  }
  // 내 카드: 끌면 순서 바꾸기, 누르면 들기(튀어나오게)
  function bindJCard(el, id) {
    el.addEventListener('pointerdown', e => {
      if (!st || st.over || dealing || BOT || e.button) return;
      if (st.players[me].status !== 'playing') return;
      const sx = e.clientX, left0 = parseFloat(el.style.left);
      let dragging = false;
      try { el.setPointerCapture(e.pointerId); } catch (er) { }
      const mv = ev => {
        const dx = (ev.clientX - sx) / scale;
        if (!dragging && Math.abs(dx) > 10 && !mode) { dragging = true; el.classList.add('drag'); }
        if (dragging) el.style.left = (left0 + dx) + 'px';
      };
      const up = () => {
        el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up);
        if (!dragging) { onJCardClick(id); return; }
        const x = parseFloat(el.style.left);
        el.classList.remove('drag');
        const cur = (jPend ? jPend.order : E.viewFor(st, me).hand).filter(c => c !== id);
        let k = 0; for (const o of cur) { const oe = handEls.get(o); if (oe && parseFloat(oe.style.left) < x) k++; }
        cur.splice(k, 0, id);
        jPend = { order: cur, at: performance.now() };
        SFX.flip(); send({ t: 'arrange', order: cur });
        render();
      };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
  }
  function onJCardClick(id) {
    if (!st || st.over || dealing || BOT) return;
    if (mode) { modeCardClick(id); return; }
    SFX.click(); send({ t: 'raise', card: id });
  }
  function onFanClick(i) {
    if (!st || st.over || dealing || BOT || st.cur !== me) return;
    if (mode && mode.kind === 'pos') { const id = mode.aug; mode = null; send({ t: 'aug', id, idx: i }); return; }
    if (mode) { SFX.bad(); return; }
    const v = E.viewFor(st, me);
    if (v.redraw || v.phase) return;
    if (i === v.noIdx) { SFX.bad(); log('⚠ 그 카드는 다시 고를 수 없어요', 'sys'); return; }
    send({ t: 'take', idx: i });
  }
  let hovLast = -2, hovAt = 0, hovTimer = 0;
  function onFanEnter(i) {
    if (!st || st.cur !== me || BOT || !st.cfg.showHover || st.over || st.phase) return;
    if (i === hovLast) return;
    hovLast = i;
    const go = () => { hovAt = performance.now(); if (st && st.cur === me) send({ t: 'hover', idx: hovLast }); };
    clearTimeout(hovTimer);
    const dt = performance.now() - hovAt;
    if (dt > 150) go(); else hovTimer = setTimeout(go, 150 - dt);
  }
  $('#btnShuf').onclick = () => { if (!st || BOT) return; SFX.shuffle(); jPend = null; send({ t: 'shuffle' }); };
  function renderModeJ(v) {
    const mb = $('#modeBar');
    if (v.redraw && !BOT) {
      const key = 'rd' + v.redraw.id;
      if (mb.dataset.key !== key) {
        mb.dataset.key = key;
        mb.innerHTML = `<span>🔁 ${cardLbl(v.redraw.card)}를 뽑았어요 — 돌려놓고 다른 카드를 뽑을까요? <span class="cd" style="color:#e03131"></span></span><button class="jelly sm y" id="rdYes">돌려놓고 다시</button><button class="jelly sm w" id="rdNo">그냥 가질래</button>`;
        $('#rdYes').onclick = () => { SFX.click(); send({ t: 'redraw', yes: true }); };
        $('#rdNo').onclick = () => { SFX.click(); send({ t: 'redraw', yes: false }); };
      }
      mb.classList.remove('hidden');
      return;
    }
    mb.dataset.key = '';
    renderMode();
  }
  function jTimers(now, p) {
    if (p.redraw) { const t = $('#modeBar .cd'); if (t) t.textContent = Math.max(0, Math.ceil((p.redraw.dl - now) / 1000)) + '초'; }
    if (jSeeUntil && now > jSeeUntil) { jSeeUntil = 0; render(); }
  }

  /* ---------- 이벤트 ---------- */
  function onEventsJ(evs) {
    if (!st) return;
    render();
    for (const e of evs) {
      const p = st.players[e.pid];
      switch (e.t) {
        case 'turn':
          hovLast = -2;
          if (e.pid === me && !dealing) { SFX.turn(); lastTick = -1; if (document.hidden) document.title = '🔔 내 차례! — 조커잡기'; }
          break;
        case 'take': {
          const from = seatXY(e.from), to = seatXY(e.pid);
          if (e.aug) {
            ghost(from, to, { id: e.card, scale: 0.8 });
            banner(`🎴 ${p.name} 증강 카드!`, '#d0bfff'); SFX.augPhase();
            log(`🎴 ${nm(e.pid)} ${nm(e.from)}에게서 <b>증강 카드</b>를 뽑았다! 3개 중 하나를 고르는 중`, 'hot');
            break;
          }
          const seeIt = e.card != null && (e.pid === me || e.from === me);
          ghost(from, to, { id: e.pid === me ? e.card : undefined, scale: e.pid === me ? 0.9 : 0.5 });
          SFX.draw(1);
          if (e.pid === me) log(`${nm(me)} ← ${nm(e.from)} ${cardLbl(e.card)}`);
          else if (e.from === me) log(`${nm(e.pid)}가 내 ${cardLbl(e.card)}를 가져감`);
          else log(`${nm(e.pid)} ← ${nm(e.from)} 1장`);
          if (seeIt && e.card === E.JOKER) {
            if (e.pid === me) { banner('🃏 조커를 뽑았다…', '#ff8787'); shake(1); flashRed(); SFX.hit(6); }
            else { banner(`🎉 ${p.name}에게 조커를 넘겼다!`, '#8ce99a'); SFX.one(); }
          }
          break;
        }
        case 'pair': {
          const to = centerOf($('#jPile'));
          e.cards.forEach((id, i) => ghost(seatXY(e.pid), to, { id, delay: 120 + i * 90, scale: 0.45 }));
          if (e.from != null) e.cards.slice(1).forEach(id => ghost(seatXY(e.from), to, { id, delay: 200, scale: 0.45 }));
          SFX.flip();
          if (e.pid !== me) seatBubble(e.pid, '짝!');
          log(`${nm(e.pid)} 짝! ${e.cards.map(cardLbl).join(' ')}${e.escape ? ` (🎫 ${nm(e.from)} 손의 짝과 함께)` : ''}`);
          break;
        }
        case 'finish': banner(`🏆 ${p.name} ${e.place}등 탈출!`, '#ffd43b'); log(`${nm(e.pid)} 손패를 다 털었다! ${e.place}등`, 'hot'); if (e.pid === me) SFX.win(); else SFX.one(); break;
        case 'move': { for (let i = 0; i < (e.n || 1); i++) ghost(seatXY(e.from), seatXY(e.to), { delay: i * 90, scale: 0.6 }); break; }
        case 'give': {
          ghost(seatXY(e.pid), seatXY(e.target), { id: e.card, scale: 0.6 });
          log(`${nm(e.pid)} → ${nm(e.target)} 1장 줌${e.card != null ? ' ' + cardLbl(e.card) : ''}`);
          break;
        }
        case 'swap': {
          ghost(seatXY(e.pid), seatXY(e.target), { scale: 0.6 }); ghost(seatXY(e.target), seatXY(e.pid), { scale: 0.6, delay: 80 });
          if (e.give != null) log(`🤝 ${nm(e.pid)} ${cardLbl(e.give)} ↔ ${nm(e.target)} ${cardLbl(e.get)}`);
          else log(`🤝 ${nm(e.pid)} ↔ ${nm(e.target)} 1장씩 맞바꿈`);
          if (e.give === E.JOKER && e.pid === me) { banner('🎉 조커를 넘겼다!', '#8ce99a'); SFX.one(); }
          if (e.get === E.JOKER && e.pid === me) { banner('🃏 조커가 왔다…', '#ff8787'); SFX.hit(6); }
          if (e.give === E.JOKER && e.target === me) { banner('🃏 조커가 왔다…', '#ff8787'); shake(1); flashRed(); SFX.hit(6); }
          break;
        }
        case 'handsSwap': {
          banner('🎲 운명 뒤집기!', '#d0bfff'); SFX.shuffle();
          log(`🎲 ${nm(e.pid)} ↔ ${nm(e.target)} 손패 전체 교환!`, 'hot');
          if (e.pid === me || e.target === me) { handEls.forEach(el => el.remove()); handEls.clear(); jPend = null; render(true); }
          break;
        }
        case 'jpeek': if (e.priv === me) showJPeek(e); break;
        case 'redrawAsk': if (e.pid === me) SFX.click(); break;
        case 'timeout': log(`${nm(e.pid)} 시간 초과 — 무작위로 가져감`, 'sys'); break;
        case 'net': if (e.kind === 'drop') { banner(`🔌 ${p.name} 연결 끊김 — AI가 대신해요`, '#adb5bd'); log(`🔌 ${nm(e.pid)} 연결 끊김 — AI가 이어서 해요`, 'sys'); } else { banner(`🔌 ${p.name} 돌아왔어요!`, '#8ce99a'); log(`🔌 ${nm(e.pid)} 다시 연결됨`, 'sys'); } break;
        case 'augPhase': banner('✨ 증강 선택!', '#ffd43b'); SFX.augPhase(); log('✨ 증강 선택 — 칸마다 등급이 달라요', 'hot'); break;
        case 'augPhaseEnd': log('증강 선택 끝! 게임 시작', 'sys'); break;
        case 'augGain': {
          const A = E.AUGS[e.id];
          if (e.src === 'card') splash(e.pid, e.id, '🎴 증강 카드에서 획득!');
          if (e.pid === me || e.src !== 'pick') log(`${nm(e.pid)} ${AUG_ICON[e.id] || '✨'} <b>${A.name}</b> 획득${e.src === 'card' ? ' (증강 카드)' : ''}`);
          break;
        }
        case 'augPicked': if (e.pid === me) SFX.click(); break;
        case 'augUse': {
          const A = E.AUGS[e.id], tn = e.target != null ? st.players[e.target].name : '';
          const sub = {
            refuse: `${tn}의 선택을 거절!`, shield: `조커를 ${tn}에게 돌려보냄!`, passJ: `→ ${tn}`, fateSwap: `${tn}와 패 전체 교환!`, double: '이번 차례 2장!',
            thief: `${tn}에게서 뽑는다`, escape: '짝과 함께 버림', redraw: `${tn}에게 돌려놓고 다시`, trade: `↔ ${tn}`, gift: `→ ${tn}`, gift2: `→ ${tn}`
          }[e.id] || (tn ? `${tn}의 패` : '');
          if (A.small) popup(e.pid, e.id); else splash(e.pid, e.id, sub);
          log(`${nm(e.pid)} ${AUG_ICON[e.id] || '✨'} <b>${A.name}</b> ${A.kind === 'active' ? '사용' : '발동'} ${esc(sub)}`, 'hot');
          break;
        }
        case 'gameOver': {
          const lz = e.loser >= 0 ? st.players[e.loser] : null;
          log({ time: '⏱ 시간 종료! 남은 사람은 손패 적은 순 (조커 든 사람은 꼴찌)', stalemate: '더 이상 진행할 수 없어 손패 수로 순위 결정' }[e.reason] || '게임 종료!', 'hot');
          if (lz) { banner(`🃏 ${lz.name} 조커 당첨!`, '#ff8787'); log(`🃏 ${nm(e.loser)} 조커 당첨!`, 'hot'); }
          setTimeout(showResult, 1900);
          break;
        }
      }
    }
  }
  function showJPeek(e) {
    const sn = st.players[e.from] ? st.players[e.from].name : '';
    if (e.kind === 'pair') { banner(`💞 ${sn}의 패에 내 짝 ${e.n}장`, '#ffd8a8'); log(`💞 ${esc(sn)}의 패에 내 짝이 <b>${e.n}장</b> 있어요`, 'sys'); return; }
    if (e.kind === 'mind') { banner(e.has ? '🧠 조커 위치가 보여요! (빨간 테두리)' : `🧠 ${sn}의 패엔 조커가 없어요`, e.has ? '#ff8787' : '#8ce99a'); return; }
    if (splashBusy) { setTimeout(() => showJPeek(e), 250); return; }
    const box = $('#peekBox');
    box.innerHTML = `<h3>${e.kind === 'see' ? `🔍 ${esc(sn)}의 패 (가운데 순서 그대로)` : `👀 엿본 카드`}</h3><div class="pc"></div>`;
    const pc = box.querySelector('.pc');
    e.cards.forEach(id => { const c = cardEl(id); c.classList.add('jface'); pc.appendChild(c); });
    box.classList.remove('hidden');
    clearTimeout(showJPeek.t); showJPeek.t = setTimeout(() => box.classList.add('hidden'), e.kind === 'see' ? 3000 : 1800);
  }

  /* ---------- 결과 ---------- */
  function showResultJ() {
    resultShown = true;
    const v = E.viewFor(st, me);
    const mins = Math.max(0, (st.stats.endAt - st.stats.startAt) / 60000);
    const list = v.ranks.map((pid, k) => {
      const p = v.players[pid];
      const ex = p.loser ? '🃏 조커 당첨' : p.status === 'done' ? '탈출' : `남은 손패 ${p.count}장`;
      return `<div class="rk ${p.place === 1 ? 'p1' : ''}" style="animation-delay:${0.25 + k * 0.08}s"><span class="pl">${p.loser ? '🃏' : p.place === 1 ? '🥇' : p.place === 2 ? '🥈' : p.place === 3 ? '🥉' : p.place + '등'}</span><i style="background:${p.color}">${pid + 1}</i><span class="nm">${esc(p.name)}${pid === me ? ' (나)' : ''} <span style="font-size:15px">${p.augs.map(a => AUG_ICON[a.id] || '').join('')}</span></span><span class="st2">짝 ${p.s.pairs} · 가져온 카드 ${p.s.taken} · 조커 ${p.s.jokerGot}번</span><span class="ex">${ex}</span></div>`;
    }).join('');
    const award = (icon, title, key, unit, min) => {
      const ps = v.players.slice().sort((a, b) => b.s[key] - a.s[key]);
      const top = ps[0]; if (!top || top.s[key] < (min || 1)) return '';
      return `<div class="aw"><span class="ai">${icon}</span><div><b>${title}</b><span><i style="background:${top.color}">${top.id + 1}</i>${esc(top.name)} · ${top.s[key]}${unit}</span></div></div>`;
    };
    const lz = v.players.find(p => p.loser);
    const awards = [lz ? `<div class="aw"><span class="ai">🃏</span><div><b>조커 당첨</b><span><i style="background:${lz.color}">${lz.id + 1}</i>${esc(lz.name)} · 다음 판엔 잘될 거예요</span></div></div>` : '',
      award('💞', '짝 수집가', 'pairs', '쌍', 3), award('🤹', '조커 저글러', 'jokerGot', '번 조커를 만짐', 2), award('🍀', '행운아', 'augCards', '장 증강 카드', 1), award('✨', '증강 장인', 'augUsed', '회 발동', 2)].join('');
    const myP = v.players[me];
    const mu = Object.entries(st.stats.augUses).sort((a, b) => b[1] - a[1])[0];
    const mvp = mu ? `${AUG_ICON[mu[0]] || '✨'} ${E.AUGS[mu[0]].name} (${mu[1]}회)` : '없음';
    $('#resCard').innerHTML = `<h1>${myP.loser ? '🃏 조커 당첨…' : myP.place === 1 ? '🎉 1등 탈출!' : '게임 종료'}</h1><div class="note">내 순위: ${myP.place}등 · 진행 ${mins.toFixed(1)}분 · ${st.stats.turns}턴</div>
      <div id="resList">${list}</div>
      ${awards ? `<div id="awards">${awards}</div>` : ''}
      <div id="resHi"><div class="hi"><b>🃏 조커 이동</b><span>${st.stats.jokerMoves}번</span></div><div class="hi"><b>🧩 버린 짝</b><span>${st.stats.pairs + st.stats.firstPairs}쌍</span></div><div class="hi"><b>✨ MVP 증강</b><span>${mvp}</span></div></div>
      <div class="mrow">${NET.role === 'solo' ? '<button class="jelly w" id="rLobby">로비로</button><button class="jelly g" id="rAgain">▶ 다시 하기</button>' : NET.role === 'host' ? '<button class="jelly w" id="rRoom">🏠 방으로</button><button class="jelly g" id="rAgain">▶ 같은 멤버로 다시 하기</button>' : '<button class="jelly w" id="rRoom">🏠 방으로</button><span class="note">방장이 다시 시작하면 바로 들어가요</span>'}</div>`;
    $('#result').classList.remove('hidden');
    if ($('#rLobby')) $('#rLobby').onclick = toLobby;
    if ($('#rRoom')) $('#rRoom').onclick = () => { stopGame(); NET.toRoom(); };
    if ($('#rAgain')) $('#rAgain').onclick = () => { $('#result').classList.add('hidden'); if (NET.role === 'host') NET.hostStart(); else startGame(); };
    if (myP.place === 1) SFX.win(); else SFX.one();
    if (!myP.loser) confetti();
  }
