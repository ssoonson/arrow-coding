(function () {
  'use strict';

  const LEVELS = window.LEVELS;
  const VILLAGES = window.VILLAGES;
  const DIRS = { U: [-1, 0], R: [0, 1], D: [1, 0], L: [0, -1] };
  const ALL_CARDS = ['U', 'R', 'D', 'L', 'x2', 'x3', 'x4'];
  const CARD_NAMES = { U: '위', R: '오른쪽', D: '아래', L: '왼쪽', x2: '2번 반복', x3: '3번 반복', x4: '4번 반복' };
  const KEY_TO_CARD = { ArrowUp: 'U', ArrowRight: 'R', ArrowDown: 'D', ArrowLeft: 'L', 2: 'x2', 3: 'x3', 4: 'x4' };
  const SPEEDS = { slow: 800, fast: 420 };
  const VILLAGE_KEYS = ['meadow', 'forest', 'beach'];

  const isRep = (t) => t[0] === 'x';
  const repN = (t) => Number(t.slice(1));

  const ARROW_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9.5h10V4.5l8.5 7.5-8.5 7.5v-5H3z"/></svg>';
  const STAR_PATH = 'M12 2.6l2.9 6 6.5.8-4.8 4.5 1.2 6.5L12 17.3 6.2 20.4l1.2-6.5L2.6 9.4l6.5-.8z';
  const starSvg = (on, cls) => `<svg viewBox="0 0 24 24" aria-hidden="true"${cls ? ` class="${cls}"` : ''}><path class="${on ? 'star-on' : 'star-off'}" d="${STAR_PATH}"/></svg>`;
  const treeEmoji = (village) => (village === 'beach' ? '🌴' : '🌳');

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  // ---------- 저장 (막혀 있어도 게임은 그대로 동작) ----------
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem('arrow-coding:' + key); return v == null ? fallback : JSON.parse(v); }
      catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('arrow-coding:' + key, JSON.stringify(value)); } catch (e) { /* 무시 */ }
    }
  };

  const state = {
    mode: 'levels',          // levels | test(선생님이 직접 풀어보기) | shared(링크로 받은 맵)
    levelIndex: 0,
    custom: null,            // test·shared 모드의 맵
    program: [],
    running: false,
    runToken: 0,
    stepIndex: null,         // 한 칸씩 실행 중일 때 다음 걸음 번호
    steps: null,
    pos: null,
    got: new Set(),
    passedHome: false,
    sound: store.get('sound', true),
    speed: store.get('speed', 'slow'),
    progress: store.get('progress', {}),
    minCards: 0
  };
  const level = () => (state.mode === 'levels' ? LEVELS[state.levelIndex] : state.custom);
  const stepMs = () => SPEEDS[state.speed] || SPEEDS.slow;

  // ---------- 효과음 (Web Audio로 직접 만든 소리) ----------
  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { try { audioCtx = new AC(); } catch (e) { audioCtx = null; } }
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  }
  function tone(freq, start, dur, type, vol, slideTo) {
    const t0 = audioCtx.currentTime + start;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }
  const SFX = {
    place: () => tone(660, 0, 0.09, 'triangle', 0.1, 880),
    remove: () => tone(520, 0, 0.09, 'triangle', 0.08, 360),
    step: () => tone(420, 0, 0.12, 'sine', 0.1, 560),
    bump: () => { tone(180, 0, 0.25, 'square', 0.06, 90); tone(140, 0.08, 0.25, 'sine', 0.1, 70); },
    star: () => { tone(1046, 0, 0.12, 'triangle', 0.08); tone(1568, 0.07, 0.18, 'triangle', 0.07); },
    nearly: () => { tone(523, 0, 0.18, 'sine', 0.09); tone(440, 0.16, 0.25, 'sine', 0.09); },
    win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.28, 'triangle', 0.1))
  };
  function sfx(name) {
    if (!state.sound) return;
    ensureAudio();
    if (!audioCtx) return;
    try { SFX[name](); } catch (e) { /* 소리 실패는 무시 */ }
  }

  // ---------- 화면 전환 ----------
  function show(screen) {
    ['home', 'select', 'play', 'maker'].forEach((s) => { $('#screen-' + s).hidden = s !== screen; });
    if (screen === 'select') renderSelect();
    if (screen === 'maker') renderMaker();
  }

  // ---------- 단계 고르기 ----------
  function renderSelect() {
    const wrap = $('#village-list');
    wrap.innerHTML = '';
    Object.keys(VILLAGES).forEach((vk) => {
      const levels = LEVELS.map((l, i) => ({ l, i })).filter((x) => x.l.village === vk);
      if (!levels.length) return;
      const sec = document.createElement('section');
      sec.className = 'village village-' + vk;
      const hasRep = levels.some((x) => x.l.cards.some(isRep));
      sec.innerHTML = `<h3>${VILLAGES[vk].name}${hasRep ? ' <span class="rep-tag">반복 카드</span>' : ''}</h3><div class="level-path"></div>`;
      const path = sec.querySelector('.level-path');
      levels.forEach(({ l, i }) => {
        const got = state.progress[l.id] || 0;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'level-node' + (got ? ' done' : '');
        b.setAttribute('aria-label', `${l.id}단계, 별 ${got}개`);
        b.innerHTML = `<span>${l.id}</span><span class="mini-stars">${[0, 1, 2].map((k) => starSvg(k < got)).join('')}</span>`;
        b.addEventListener('click', () => { ensureAudio(); startLevel(i); });
        path.appendChild(b);
      });
      wrap.appendChild(sec);
    });
  }

  // ---------- 맵 규칙 ----------
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const inList = (list, p) => (list || []).some((q) => same(q, p));
  const outside = (lv, p) => p[0] < 0 || p[1] < 0 || p[0] >= lv.size || p[1] >= lv.size;
  const blocked = (lv, p) => outside(lv, p) || inList(lv.trees, p) || inList(lv.rocks, p);

  // 별을 모두 줍고 집에 가는 데 필요한 가장 적은 카드 수.
  // 화살표 1장 = 1칸, 화살표+반복 카드 2장 = n칸으로 보고 가장 싼 길을 찾는다.
  function shortestCards(lv) {
    const stars = lv.stars || [];
    const full = (1 << stars.length) - 1;
    const runs = [[1, 1]].concat(lv.cards.filter(isRep).map((t) => [repN(t), 2]));
    const dirs = Object.keys(DIRS).filter((k) => lv.cards.includes(k));
    const startMask = stars.reduce((m, s, i) => (same(s, lv.start) ? m | (1 << i) : m), 0);
    const dist = new Map([[`${lv.start}|${startMask}`, 0]]);
    const open = [[0, lv.start[0], lv.start[1], startMask]];
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [d, r, c, m] = open.splice(bi, 1)[0];
      if (d > (dist.get(`${r},${c}|${m}`) ?? Infinity)) continue;
      if (m === full && r === lv.home[0] && c === lv.home[1]) return d;
      for (const k of dirs) {
        for (const [n, cost] of runs) {
          let rr = r, cc = c, mm = m, ok = true;
          for (let s = 0; s < n; s++) {
            rr += DIRS[k][0]; cc += DIRS[k][1];
            if (blocked(lv, [rr, cc])) { ok = false; break; }
            stars.forEach((st, i) => { if (st[0] === rr && st[1] === cc) mm |= 1 << i; });
          }
          if (!ok) continue;
          const key = `${rr},${cc}|${mm}`;
          if (d + cost < (dist.get(key) ?? Infinity)) { dist.set(key, d + cost); open.push([d + cost, rr, cc, mm]); }
        }
      }
    }
    return Infinity;
  }

  // 카드 줄을 한 걸음씩으로 펼친다. 반복 카드는 바로 앞 화살표 카드를 n번 실행.
  function compile(program) {
    const steps = [];
    for (let i = 0; i < program.length; i++) {
      const t = program[i];
      if (isRep(t)) return { error: i, steps };
      const next = program[i + 1];
      const n = next && isRep(next) ? repN(next) : 1;
      const rep = next && isRep(next) ? i + 1 : null;
      for (let k = 0; k < n; k++) steps.push({ dir: t, card: i, rep, k, n });
      if (rep != null) i++;
    }
    return { steps };
  }

  // ---------- 단계 시작 ----------
  function startLevel(i) {
    state.mode = 'levels';
    state.levelIndex = i;
    openPlay();
  }
  function startCustom(map, mode) {
    state.mode = mode;
    state.custom = map;
    openPlay();
  }
  function openPlay() {
    stop(true);
    state.program = [];
    const lv = level();
    state.minCards = shortestCards(lv);
    $('#win').hidden = true;
    show('play');
    $('#play-level').textContent = state.mode === 'levels' ? `${lv.id}단계` : (state.mode === 'test' ? '시험 풀기' : '선생님 맵');
    $('#play-level').classList.toggle('custom', state.mode !== 'levels');
    $('#play-goal').textContent = lv.goal || '강아지를 집까지 보내요';
    $('#btn-play-back').setAttribute('aria-label', state.mode === 'test' ? '맵 만들기로' : state.mode === 'shared' ? '처음 화면으로' : '단계 고르기로');
    $('#code-hint').textContent = lv.cards.some(isRep)
      ? '반복 카드는 화살표 카드 바로 뒤에 붙여요. 카드를 누르면 빠져요.'
      : '카드를 누르면 빠져요. 끌어서 순서를 바꿔요.';
    buildBoard();
    renderPalette();
    renderCode();
    hideMessage();
  }

  // ---------- 맵 그리기 (풀기·만들기 공통) ----------
  function drawBoard(board, lv, opts) {
    opts = opts || {};
    board.className = 'board ' + (lv.village || 'meadow') + (opts.extraClass ? ' ' + opts.extraClass : '');
    board.style.setProperty('--n', lv.size);
    board.innerHTML = '';
    const tone = lv.village === 'forest' ? 'forest' : lv.village === 'beach' ? 'beach' : 'grass';
    for (let r = 0; r < lv.size; r++) {
      for (let c = 0; c < lv.size; c++) {
        const cell = document.createElement(opts.onCell ? 'button' : 'div');
        cell.className = 'cell';
        cell.style.background = `var(--${tone}-${(r + c) % 2 ? 'b' : 'a'})`;
        if (opts.onCell) {
          cell.type = 'button';
          cell.setAttribute('aria-label', `${r + 1}번째 줄 ${c + 1}번째 칸`);
          cell.addEventListener('click', () => opts.onCell(r, c));
        }
        board.appendChild(cell);
      }
    }
    const pieces = { stars: [] };
    const add = (cls, html, p) => {
      const el = document.createElement('div');
      el.className = 'piece ' + cls;
      el.innerHTML = html;
      el._place = (q) => {
        const t = `translate(${q[1] * 100}%, ${q[0] * 100}%)`;
        el.style.transform = t;
        el.style.setProperty('--pos', t);
      };
      el._place(p);
      board.appendChild(el);
      return el;
    };
    (lv.trees || []).forEach((p) => add('obstacle', `<span>${treeEmoji(lv.village)}</span>`, p));
    (lv.rocks || []).forEach((p) => add('obstacle', '<span>🪨</span>', p));
    pieces.stars = (lv.stars || []).map((p) => add('star', starSvg(true), p));
    add('home', '<img src="assets/home.png" alt="집">', lv.home);
    pieces.hero = add('hero', '<img src="assets/puppy.png" alt="강아지">', lv.start);
    board.style.setProperty('--cell', (board.clientWidth / lv.size) + 'px');
    return pieces;
  }

  let heroEl = null;
  let starEls = [];
  function buildBoard() {
    const pieces = drawBoard($('#board'), level());
    heroEl = pieces.hero;
    starEls = pieces.stars;
    applySpeed();
    resetHero();
  }
  function sizeCells() {
    $$('.board').forEach((b) => {
      const n = Number(getComputedStyle(b).getPropertyValue('--n')) || 5;
      b.style.setProperty('--cell', (b.clientWidth / n) + 'px');
    });
  }

  function resetHero() {
    const lv = level();
    if (!heroEl || !lv) return;
    state.pos = lv.start.slice();
    state.got = new Set();
    state.passedHome = false;
    state.stepIndex = null;
    state.steps = null;
    heroEl.classList.remove('face-left', 'bump', 'happy');
    heroEl.style.transition = 'none';
    heroEl._place(state.pos);
    void heroEl.offsetWidth;
    heroEl.style.transition = '';
    starEls.forEach((el) => el.classList.remove('got'));
    clearCardMarks();
  }
  function clearCardMarks() {
    $$('#code .card').forEach((c) => {
      c.classList.remove('now', 'error');
      const cnt = c.querySelector('.count');
      if (cnt) cnt.remove();
    });
  }

  // ---------- 카드 ----------
  function makeCard(t) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'card ' + (isRep(t) ? 'rep' : t);
    b.dataset.tok = t;
    b.innerHTML = isRep(t) ? `<span class="rep-label">×${repN(t)}</span>` : ARROW_SVG;
    b.setAttribute('aria-label', CARD_NAMES[t] + ' 카드');
    return b;
  }

  function renderPalette() {
    const pal = $('#palette');
    pal.innerHTML = '';
    const cards = level().cards;
    ALL_CARDS.filter((t) => cards.includes(t)).forEach((t, k, arr) => {
      if (isRep(t) && k > 0 && !isRep(arr[k - 1])) {
        const br = document.createElement('span');
        br.className = 'palette-break';
        pal.appendChild(br);
      }
      const card = makeCard(t);
      card.setAttribute('aria-label', CARD_NAMES[t] + ' 카드 넣기');
      attachDrag(card, { from: 'palette', tok: t });
      pal.appendChild(card);
    });
  }

  function renderCode(dropIndex, hideIndex) {
    const code = $('#code');
    code.innerHTML = '';
    const lv = level();
    const shown = state.program.map((t, i) => ({ t, i })).filter((x) => x.i !== hideIndex);
    const slotsUsed = shown.length + (dropIndex != null ? 1 : 0);
    shown.forEach((x, k) => {
      if (dropIndex === k) code.appendChild(makeSlot(true));
      const card = makeCard(x.t);
      card.dataset.index = x.i;
      const prev = shown[k - 1];
      if (isRep(x.t) && prev && !isRep(prev.t) && dropIndex !== k) card.classList.add('attached');
      card.setAttribute('aria-label', `${k + 1}번째 ${CARD_NAMES[x.t]} 카드, 누르면 빠져요`);
      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = k + 1;
      card.appendChild(num);
      attachDrag(card, { from: 'code', index: x.i, tok: x.t });
      code.appendChild(card);
    });
    if (dropIndex != null && dropIndex >= shown.length) code.appendChild(makeSlot(true));
    for (let k = slotsUsed; k < lv.max; k++) code.appendChild(makeSlot(false));
    $('#code-count').textContent = `${state.program.length} / ${lv.max}`;
    updateButtons();
  }
  function makeSlot(hot) {
    const s = document.createElement('div');
    s.className = 'slot' + (hot ? ' drop-here' : '');
    return s;
  }

  function editProgram(fn) {
    if (state.running) return;
    fn();
    hideMessage();
    resetHero();
    renderCode();
  }
  function addCard(tok, at) {
    if (state.running) return;
    if (state.program.length >= level().max) {
      showMessage(`카드는 ${level().max}장까지 놓을 수 있어요`, true);
      sfx('bump');
      return;
    }
    editProgram(() => {
      if (at == null || at > state.program.length) state.program.push(tok);
      else state.program.splice(at, 0, tok);
    });
    sfx('place');
  }
  function removeCard(index) {
    editProgram(() => state.program.splice(index, 1));
    sfx('remove');
  }
  function moveCard(from, to) {
    editProgram(() => {
      const [t] = state.program.splice(from, 1);
      state.program.splice(Math.min(to, state.program.length), 0, t);
    });
    sfx('place');
  }

  // ---------- 끌어 놓기 (손가락·마우스 공통) ----------
  let drag = null;
  function attachDrag(el, info) {
    el.addEventListener('pointerdown', (e) => {
      if (state.running || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (drag) return;
      ensureAudio();
      drag = { el, info, x0: e.clientX, y0: e.clientY, moved: false, ghost: null, pid: e.pointerId, dropIndex: null };
      e.preventDefault();
    });
    // 키보드 사용자는 Enter/Space 클릭으로 동작
    el.addEventListener('click', (e) => {
      if (e.detail !== 0) return; // 포인터 클릭은 pointerup에서 처리
      if (info.from === 'palette') addCard(info.tok); else removeCard(info.index);
    });
  }
  // 끄는 동안 카드가 다시 그려져도 추적이 끊기지 않도록 창 전체에서 받는다
  window.addEventListener('pointermove', (e) => {
    if (!drag || drag.pid !== e.pointerId) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.moved && Math.hypot(dx, dy) < 10) return;
    if (!drag.moved) beginDrag();
    moveGhost(e.clientX, e.clientY);
    updateDrop(e.clientX, e.clientY);
  });
  window.addEventListener('pointerup', (e) => {
    if (!drag || drag.pid !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (!d.moved) {
      if (d.info.from === 'palette') addCard(d.info.tok);
      else removeCard(d.info.index);
      return;
    }
    endDrag(d, e.clientX, e.clientY);
  });
  window.addEventListener('pointercancel', (e) => {
    if (!drag || drag.pid !== e.pointerId) return;
    const d = drag; drag = null;
    if (d.ghost) d.ghost.remove();
    $('#code').classList.remove('drop-hover');
    renderCode();
  });
  function beginDrag() {
    drag.moved = true;
    const r = drag.el.getBoundingClientRect();
    const ghost = makeCard(drag.info.tok);
    ghost.classList.add('ghost');
    ghost.style.width = r.width + 'px';
    ghost.style.height = r.height + 'px';
    drag.size = [r.width, r.height];
    $('#drag-layer').appendChild(ghost);
    drag.ghost = ghost;
    if (drag.info.from === 'code') renderCode(null, drag.info.index);
  }
  function moveGhost(x, y) {
    drag.ghost.style.transform = `translate(${x - drag.size[0] / 2}px, ${y - drag.size[1] / 2}px) scale(1.12)`;
  }
  function overCode(x, y) {
    const r = $('#code').closest('.panel').getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  function insertionIndex(x, y) {
    let idx = 0;
    for (const c of $$('#code .card')) {
      const r = c.getBoundingClientRect();
      if (y > r.bottom || (y >= r.top && x > r.left + r.width / 2)) idx++;
    }
    return idx;
  }
  function updateDrop(x, y) {
    const over = overCode(x, y);
    $('#code').classList.toggle('drop-hover', over);
    const hide = drag.info.from === 'code' ? drag.info.index : undefined;
    if (!over) {
      if (drag.dropIndex != null) { drag.dropIndex = null; renderCode(null, hide); }
      return;
    }
    renderCode(null, hide);
    const idx = insertionIndex(x, y);
    const room = drag.info.from === 'code' || state.program.length < level().max;
    drag.dropIndex = room ? idx : null;
    if (room) renderCode(idx, hide);
  }
  function endDrag(d, x, y) {
    d.ghost.remove();
    $('#code').classList.remove('drop-hover');
    const over = overCode(x, y);
    if (d.info.from === 'palette') {
      if (over) addCard(d.info.tok, d.dropIndex != null ? d.dropIndex : undefined);
      else renderCode();
    } else if (over && d.dropIndex != null) {
      moveCard(d.info.index, d.dropIndex);
    } else if (!over) {
      removeCard(d.info.index); // 코드 줄 밖에 놓으면 빠짐
    } else {
      renderCode();
    }
  }

  // ---------- 실행 ----------
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const codeCard = (i) => $(`#code .card[data-index="${i}"]`);

  // 실행 준비: 반복 카드가 잘못 놓였으면 알려 주고 멈춘다
  function prepare() {
    hideMessage();
    resetHero();
    const res = compile(state.program);
    if (res.error != null) {
      const c = codeCard(res.error);
      if (c) c.classList.add('error');
      sfx('bump');
      showMessage(`반복 카드는 화살표 카드 바로 뒤에 놓아요 (${res.error + 1}번째 카드)`, true);
      return false;
    }
    state.steps = res.steps;
    state.stepIndex = 0;
    return true;
  }

  // 한 걸음 실행. 결과: 'ok' | 'crash'
  async function doStep(step, token) {
    const lv = level();
    clearNow();
    const card = codeCard(step.card);
    const rep = step.rep != null ? codeCard(step.rep) : null;
    if (card) card.classList.add('now');
    if (rep) {
      rep.classList.add('now');
      let cnt = rep.querySelector('.count');
      if (!cnt) { cnt = document.createElement('span'); cnt.className = 'count'; rep.appendChild(cnt); }
      cnt.textContent = `${step.k + 1}/${step.n}`;
    }
    if (step.dir === 'L') heroEl.classList.add('face-left');
    if (step.dir === 'R') heroEl.classList.remove('face-left');
    const next = [state.pos[0] + DIRS[step.dir][0], state.pos[1] + DIRS[step.dir][1]];
    if (blocked(lv, next)) {
      heroEl.classList.add('bump');
      if (card) { card.classList.remove('now'); card.classList.add('error'); }
      if (rep) { rep.classList.remove('now'); rep.classList.add('error'); }
      sfx('bump');
      const where = step.rep != null ? `${step.card + 1}~${step.rep + 1}번째 카드` : `${step.card + 1}번째 카드`;
      showMessage(outside(lv, next)
        ? `앗! 길 밖으로 나갈 뻔했어요. ${where}를 고쳐 보세요`
        : `쿵! 부딪혔어요. ${where}를 고쳐 보세요`, true);
      return 'crash';
    }
    state.pos = next;
    heroEl._place(state.pos);
    sfx('step');
    await sleep(stepMs() * 0.75);
    if (token !== state.runToken) return 'stopped';
    (lv.stars || []).forEach((s, k) => {
      if (same(s, state.pos) && !state.got.has(k)) {
        state.got.add(k);
        starEls[k].classList.add('got');
        sfx('star');
      }
    });
    return 'ok';
  }
  function clearNow() { $$('#code .card.now').forEach((c) => c.classList.remove('now')); }

  function finish() {
    clearNow();
    const lv = level();
    if (same(state.pos, lv.home)) {
      win();
    } else if (state.passedHome) {
      sfx('nearly');
      showMessage('집을 지나쳤어요! 카드를 줄여 보세요', true);
    } else {
      sfx('nearly');
      const distance=Math.abs(state.pos[0]-lv.home[0])+Math.abs(state.pos[1]-lv.home[1]);
      showMessage('집까지 적어도 '+distance+'칸 남았어요. 장애물을 피해 카드를 놓아 보세요.', true);
    }
    state.stepIndex = null;
  }

  async function run() {
    if (state.running) { stop(); return; }
    if (!state.program.length) return;
    ensureAudio();
    if (!prepare()) return;
    state.running = true;
    const token = ++state.runToken;
    setRunning(true);
    await sleep(150);
    const lv = level();
    let crashed = false;
    for (let i = 0; i < state.steps.length; i++) {
      if (token !== state.runToken) return;
      const r = await doStep(state.steps[i], token);
      if (r === 'stopped') return;
      if (r === 'crash') { crashed = true; break; }
      if (same(state.pos, lv.home) && i < state.steps.length - 1) state.passedHome = true;
      await sleep(stepMs() * 0.25);
    }
    if (token !== state.runToken) return;
    state.running = false;
    setRunning(false);
    if (crashed) { state.stepIndex = null; return; }
    finish();
  }

  // 한 칸씩: 누를 때마다 한 걸음
  let stepping = false;
  async function step() {
    if (state.running || stepping || !state.program.length) return;
    ensureAudio();
    if (state.stepIndex == null) {
      if (!prepare()) return;
    }
    stepping = true;
    updateButtons();
    const token = state.runToken;
    const i = state.stepIndex;
    const r = await doStep(state.steps[i], token);
    stepping = false;
    if (r === 'crash') { state.stepIndex = null; updateButtons(); return; }
    if (r === 'stopped') { updateButtons(); return; }
    if (same(state.pos, level().home) && i < state.steps.length - 1) state.passedHome = true;
    state.stepIndex = i + 1;
    if (state.stepIndex >= state.steps.length) finish();
    updateButtons();
  }

  function stop(silent) {
    state.runToken++;
    state.running = false;
    stepping = false;
    setRunning(false);
    if (!silent) resetHero();
  }

  function setRunning(on) {
    const b = $('#btn-run');
    b.classList.toggle('running', on);
    b.querySelector('.run-label').textContent = on ? '멈추기' : '실행';
    updateButtons();
  }
  function updateButtons() {
    const empty = state.program.length === 0;
    $('#btn-run').disabled = !state.running && (empty || stepping);
    $('#btn-step').disabled = state.running || stepping || empty;
    $('#btn-clear').disabled = state.running || stepping;
    $('#btn-reset').disabled = state.running || stepping;
  }

  function applySpeed() {
    const b = $('#btn-speed');
    const slow = state.speed !== 'fast';
    b.innerHTML = `<span class="speed-ico" aria-hidden="true">${slow ? '🐢' : '🐇'}</span><span>${slow ? '천천히' : '빠르게'}</span>`;
    b.setAttribute('aria-label', slow ? '지금 천천히, 누르면 빠르게' : '지금 빠르게, 누르면 천천히');
    if (heroEl) heroEl.style.setProperty('--step', (stepMs() * 0.75) + 'ms');
  }

  function win() {
    const lv = level();
    const allStars = state.got.size === (lv.stars || []).length;
    const fewest = state.program.length <= state.minCards;
    const earned = 1 + (allStars ? 1 : 0) + (fewest ? 1 : 0);
    if (state.mode === 'levels') {
      state.progress[lv.id] = Math.max(state.progress[lv.id] || 0, earned);
      store.set('progress', state.progress);
    }
    heroEl.classList.add('happy');
    sfx('win');
    const myLevel = lv;
    setTimeout(() => {
      if (level() !== myLevel || $('#screen-play').hidden) return;
      const tips = [];
      if (!allStars) tips.push('별을 모두 주우면 별을 하나 더 받아요');
      if (!fewest) tips.push(`카드 ${state.minCards}장으로도 갈 수 있어요`);
      $('#win-stars').innerHTML = [0, 1, 2].map((k) => starSvg(k < earned, k < earned ? 'on' : '')).join('');
      $('#win-tip').textContent = tips.length ? tips.join(' · ') : '최고예요! 가장 짧은 길을 찾았어요';
      const next = $('#btn-next');
      if (state.mode === 'levels') {
        next.hidden = false;
        next.textContent = state.levelIndex >= LEVELS.length - 1 ? '단계 고르기' : '다음 단계';
      } else if (state.mode === 'test') {
        next.hidden = false;
        next.textContent = '맵 만들기로';
      } else {
        next.hidden = true;
      }
      $('#win').hidden = false;
      (next.hidden ? $('#btn-again') : next).focus();
    }, 700);
  }

  // ---------- 안내 말풍선 ----------
  function showMessage(text, warn) {
    const m = $('#message');
    m.textContent = text;
    m.classList.toggle('warn', !!warn);
    m.classList.add('show');
  }
  function hideMessage() { $('#message').classList.remove('show'); }

  // ---------- 맵 만들기 (선생님) ----------
  const TOOLS = [
    { id: 'start', label: '강아지', html: '<img src="assets/puppy.png" alt="">' },
    { id: 'home', label: '집', html: '<img src="assets/home.png" alt="">' },
    { id: 'tree', label: '나무', html: '<span>🌳</span>' },
    { id: 'rock', label: '바위', html: '<span>🪨</span>' },
    { id: 'star', label: '별', html: starSvg(true) },
    { id: 'erase', label: '지우개', html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 16l8-8 6 6-5 5H8zM13 19h7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/></svg>' }
  ];
  const newMap = () => ({ size: 5, village: 'meadow', start: [4, 0], home: [0, 4], trees: [], rocks: [], stars: [], cards: ['U', 'R', 'D', 'L'], max: 8, goal: '' });
  const maker = { map: store.get('draft', null) || newMap(), tool: 'tree' };

  function saveDraft() { store.set('draft', maker.map); }

  function makerCell(r, c) {
    const m = maker.map;
    const p = [r, c];
    const drop = (key) => { m[key] = (m[key] || []).filter((q) => !same(q, p)); };
    const clearCell = () => { drop('trees'); drop('rocks'); drop('stars'); };
    const isSE = same(m.start, p) || same(m.home, p);
    switch (maker.tool) {
      case 'start':
        if (same(m.home, p)) return;
        clearCell(); m.start = p; break;
      case 'home':
        if (same(m.start, p)) return;
        clearCell(); m.home = p; break;
      case 'tree': case 'rock': case 'star': {
        if (isSE) return;
        const key = maker.tool + 's';
        const had = inList(m[key], p);
        clearCell();
        if (!had) m[key].push(p);
        break;
      }
      case 'erase':
        clearCell(); break;
    }
    sfx('place');
    saveDraft();
    renderMakerBoard();
    renderMakerStatus();
  }

  function renderMaker() {
    const m = maker.map;
    // 도구
    const tools = $('#maker-tools');
    tools.innerHTML = '';
    TOOLS.forEach((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tool' + (maker.tool === t.id ? ' on' : '');
      b.setAttribute('aria-pressed', String(maker.tool === t.id));
      b.innerHTML = `<span class="tool-ico">${t.id === 'tree' ? `<span>${treeEmoji(m.village)}</span>` : t.html}</span><span>${t.label}</span>`;
      b.addEventListener('click', () => { maker.tool = t.id; renderMaker(); });
      tools.appendChild(b);
    });
    // 크기
    const size = $('#maker-size');
    size.innerHTML = '';
    [3, 4, 5, 6, 7].forEach((n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn' + (m.size === n ? ' on' : '');
      b.textContent = `${n}×${n}`;
      b.setAttribute('aria-pressed', String(m.size === n));
      b.addEventListener('click', () => setSize(n));
      size.appendChild(b);
    });
    // 배경
    const vil = $('#maker-village');
    vil.innerHTML = '';
    VILLAGE_KEYS.forEach((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg-btn' + (m.village === k ? ' on' : '');
      b.textContent = VILLAGES[k].name.replace(' 마을', '');
      b.setAttribute('aria-pressed', String(m.village === k));
      b.addEventListener('click', () => { m.village = k; saveDraft(); renderMaker(); });
      vil.appendChild(b);
    });
    // 카드
    const cards = $('#maker-cards');
    cards.innerHTML = '';
    ALL_CARDS.forEach((t) => {
      const c = makeCard(t);
      const on = m.cards.includes(t);
      c.classList.add('toggle');
      c.classList.toggle('off', !on);
      c.setAttribute('aria-pressed', String(on));
      c.setAttribute('aria-label', CARD_NAMES[t] + ' 카드 쓰기');
      c.addEventListener('click', () => {
        if (on) m.cards = m.cards.filter((x) => x !== t);
        else m.cards = ALL_CARDS.filter((x) => x === t || m.cards.includes(x));
        saveDraft(); renderMaker();
      });
      cards.appendChild(c);
    });
    $('#max-value').textContent = m.max;
    const goal = $('#maker-goal');
    if (document.activeElement !== goal) goal.value = m.goal || '';
    renderMakerBoard();
    renderMakerStatus();
    renderSaved();
  }

  function setSize(n) {
    const m = maker.map;
    const fit = (p) => p[0] < n && p[1] < n;
    m.size = n;
    ['trees', 'rocks', 'stars'].forEach((k) => { m[k] = m[k].filter(fit); });
    if (!fit(m.start)) m.start = [n - 1, 0];
    if (!fit(m.home)) m.home = [0, n - 1];
    if (same(m.start, m.home)) m.home = same(m.start, [0, n - 1]) ? [n - 1, n - 1] : [0, n - 1];
    ['trees', 'rocks', 'stars'].forEach((k) => { m[k] = m[k].filter((p) => !same(p, m.start) && !same(p, m.home)); });
    saveDraft();
    renderMaker();
  }

  function renderMakerBoard() {
    drawBoard($('#maker-board'), maker.map, { onCell: makerCell, extraClass: 'maker-board' });
  }

  function checkMap(m) {
    const arrows = m.cards.filter((t) => !isRep(t));
    if (!arrows.length) return { ok: false, text: '화살표 카드를 한 가지 이상 골라 주세요' };
    const min = shortestCards(m);
    if (min === Infinity) {
      return { ok: false, text: (m.stars || []).length ? '별을 모두 줍고 집까지 갈 길이 없어요. 장애물이나 카드를 바꿔 주세요' : '집까지 갈 길이 없어요. 장애물이나 카드를 바꿔 주세요' };
    }
    if (min > m.max) return { ok: false, min, text: `가장 적게 써도 카드가 ${min}장 필요해요. 최대 카드 수를 ${min}장 이상으로 늘려 주세요` };
    return { ok: true, min, text: `풀 수 있어요! 가장 적은 카드는 ${min}장이에요` };
  }
  function renderMakerStatus() {
    const res = checkMap(maker.map);
    const s = $('#maker-status');
    s.textContent = res.text;
    s.classList.toggle('bad', !res.ok);
    $('#btn-maker-try').disabled = !res.ok;
    $('#btn-maker-share').disabled = !res.ok;
  }

  // 맵 ↔ 링크 글자 (영문·숫자·하이픈만 써서 어디서든 깨지지 않게)
  const rc = (p) => `${p[0]}${p[1]}`;
  function encodeMap(m) {
    const parts = ['m', String(m.size), 'v' + VILLAGE_KEYS.indexOf(m.village), 'a' + rc(m.start), 'h' + rc(m.home)];
    if (m.trees.length) parts.push('t' + m.trees.map(rc).join(''));
    if (m.rocks.length) parts.push('r' + m.rocks.map(rc).join(''));
    if (m.stars.length) parts.push('p' + m.stars.map(rc).join(''));
    parts.push('c' + ALL_CARDS.reduce((b, t, i) => (m.cards.includes(t) ? b | (1 << i) : b), 0).toString(16));
    parts.push('x' + m.max);
    const goal = (m.goal || '').trim();
    if (goal) parts.push('g' + Array.from(new TextEncoder().encode(goal)).map((b) => b.toString(16).padStart(2, '0')).join(''));
    return parts.join('-');
  }
  function decodeMap(code) {
    try {
      const parts = code.split('-');
      if (parts[0] !== 'm') return null;
      const size = Number(parts[1]);
      if (!(size >= 3 && size <= 7)) return null;
      const m = { size, village: 'meadow', start: null, home: null, trees: [], rocks: [], stars: [], cards: [], max: 8, goal: '' };
      const cells = (s) => {
        const out = [];
        for (let i = 0; i + 1 < s.length; i += 2) {
          const p = [Number(s[i]), Number(s[i + 1])];
          if (p[0] < size && p[1] < size) out.push(p);
        }
        return out;
      };
      parts.slice(2).forEach((part) => {
        const tag = part[0], v = part.slice(1);
        if (tag === 'v') m.village = VILLAGE_KEYS[Number(v)] || 'meadow';
        else if (tag === 'a') m.start = cells(v)[0] || null;
        else if (tag === 'h') m.home = cells(v)[0] || null;
        else if (tag === 't') m.trees = cells(v);
        else if (tag === 'r') m.rocks = cells(v);
        else if (tag === 'p') m.stars = cells(v);
        else if (tag === 'c') { const b = parseInt(v, 16) || 0; m.cards = ALL_CARDS.filter((t, i) => b & (1 << i)); }
        else if (tag === 'x') m.max = Math.min(20, Math.max(1, Number(v) || 8));
        else if (tag === 'g') {
          const bytes = new Uint8Array((v.match(/../g) || []).map((h) => parseInt(h, 16)));
          m.goal = new TextDecoder().decode(bytes).slice(0, 30);
        }
      });
      if (!m.start || !m.home || same(m.start, m.home) || !m.cards.length) return null;
      return m;
    } catch (e) { return null; }
  }
  function shareUrl(code) {
    const base = location.href.split('#')[0];
    return base + '#' + code;
  }

  function renderSaved() {
    const list = $('#maker-saved');
    const saved = store.get('maps', []);
    list.innerHTML = '';
    if (!saved.length) {
      list.innerHTML = '<li class="saved-empty">아직 없어요. 맵을 만들고 “저장하고 나누기”를 누르면 여기에 모여요.</li>';
      return;
    }
    saved.forEach((it, i) => {
      const li = document.createElement('li');
      const m = decodeMap(it.code);
      li.innerHTML = `<span class="saved-name"></span><span class="saved-meta">${m ? `${m.size}×${m.size}` : ''}</span>`;
      li.querySelector('.saved-name').textContent = it.name;
      const open = document.createElement('button');
      open.type = 'button'; open.className = 'btn btn-ghost btn-small'; open.textContent = '열기';
      open.addEventListener('click', () => { if (m) { maker.map = m; saveDraft(); renderMaker(); } });
      const share = document.createElement('button');
      share.type = 'button'; share.className = 'btn btn-ghost btn-small'; share.textContent = 'QR';
      share.addEventListener('click', () => openShare(it.code));
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn btn-ghost btn-small'; del.textContent = '지우기';
      del.addEventListener('click', () => {
        if (del.dataset.armed) {
          const arr = store.get('maps', []); arr.splice(i, 1); store.set('maps', arr); renderSaved();
        } else { del.dataset.armed = '1'; del.textContent = '정말 지울까요?'; }
      });
      li.append(open, share, del);
      list.appendChild(li);
    });
  }

  function saveAndShare() {
    const res = checkMap(maker.map);
    if (!res.ok) return;
    const code = encodeMap(maker.map);
    const saved = store.get('maps', []).filter((it) => it.code !== code);
    const name = (maker.map.goal || '').trim() || `내 맵 ${saved.length + 1}`;
    saved.unshift({ code, name, at: Date.now() });
    store.set('maps', saved.slice(0, 30));
    renderSaved();
    openShare(code);
  }

  function openShare(code) {
    const url = shareUrl(code);
    $('#share-url').value = url;
    const box = $('#share-qr');
    box.innerHTML = '';
    if (window.qrcode) {
      try {
        const qr = window.qrcode(0, 'M');
        qr.addData(url);
        qr.make();
        box.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      } catch (e) {
        box.textContent = 'QR코드를 만들지 못했어요. 링크를 복사해서 나눠 주세요.';
      }
    }
    const onWeb = /^https?:$/.test(location.protocol) && !/^(localhost|127\.)/.test(location.hostname);
    $('#share-note').textContent = onWeb ? '' : '이 링크는 앱을 인터넷 주소(예: GitHub Pages)에 올렸을 때 학생 기기에서 열려요.';
    $('#btn-copy').textContent = '링크 복사';
    $('#share').hidden = false;
  }

  // ---------- 소리·전체 화면 ----------
  function renderSoundButtons() {
    $$('.btn-sound').forEach((b) => {
      b.setAttribute('aria-label', state.sound ? '소리 끄기' : '소리 켜기');
      b.setAttribute('aria-pressed', String(state.sound));
      b.innerHTML = state.sound
        ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke-width="2.2" stroke-linecap="round"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke-width="2.2" stroke-linecap="round"/></svg>';
    });
  }
  function toggleFull() {
    const d = document;
    try {
      if (d.fullscreenElement || d.webkitFullscreenElement) {
        (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      } else {
        const el = d.documentElement;
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        const p = req && req.call(el);
        if (p && p.catch) p.catch(() => {});
      }
    } catch (e) { /* 지원하지 않는 화면 */ }
  }

  // 링크로 받은 맵 열기
  function openFromHash() {
    const h = decodeURIComponent((location.hash || '').slice(1));
    if (!h.startsWith('m-')) return false;
    const m = decodeMap(h);
    if (!m) return false;
    startCustom(m, 'shared');
    return true;
  }

  // ---------- 연결 ----------
  function init() {
    $('#btn-start').addEventListener('click', () => { ensureAudio(); show('select'); });
    $('#btn-maker').addEventListener('click', () => { ensureAudio(); show('maker'); });
    $$('[data-go]').forEach((b) => b.addEventListener('click', () => { stop(true); show(b.dataset.go); }));
    $('#btn-play-back').addEventListener('click', () => {
      stop(true);
      if (state.mode === 'test') show('maker');
      else if (state.mode === 'shared') { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 무시 */ } show('home'); }
      else show('select');
    });
    $$('.btn-sound').forEach((b) => b.addEventListener('click', () => {
      state.sound = !state.sound;
      store.set('sound', state.sound);
      renderSoundButtons();
      if (state.sound) sfx('place');
    }));
    $$('.btn-full').forEach((b) => b.addEventListener('click', toggleFull));
    $('#btn-run').addEventListener('click', run);
    $('#btn-step').addEventListener('click', step);
    $('#btn-speed').addEventListener('click', () => {
      state.speed = state.speed === 'fast' ? 'slow' : 'fast';
      store.set('speed', state.speed);
      applySpeed();
    });
    $('#btn-reset').addEventListener('click', () => { hideMessage(); resetHero(); updateButtons(); });
    $('#btn-clear').addEventListener('click', () => { if (state.program.length) editProgram(() => { state.program = []; }); sfx('remove'); });
    $('#btn-again').addEventListener('click', () => { $('#win').hidden = true; hideMessage(); resetHero(); updateButtons(); });
    $('#btn-next').addEventListener('click', () => {
      $('#win').hidden = true;
      if (state.mode === 'test') show('maker');
      else if (state.levelIndex >= LEVELS.length - 1) show('select');
      else startLevel(state.levelIndex + 1);
    });

    // 맵 만들기
    $('#max-minus').addEventListener('click', () => { maker.map.max = Math.max(1, maker.map.max - 1); saveDraft(); renderMaker(); });
    $('#max-plus').addEventListener('click', () => { maker.map.max = Math.min(20, maker.map.max + 1); saveDraft(); renderMaker(); });
    $('#maker-goal').addEventListener('input', (e) => { maker.map.goal = e.target.value; saveDraft(); });
    $('#maker-goal').addEventListener('keydown', (e) => e.stopPropagation());
    $('#btn-maker-new').addEventListener('click', () => { maker.map = newMap(); saveDraft(); renderMaker(); });
    $('#btn-maker-try').addEventListener('click', () => {
      if (!checkMap(maker.map).ok) return;
      startCustom(JSON.parse(JSON.stringify(maker.map)), 'test');
    });
    $('#btn-maker-share').addEventListener('click', saveAndShare);
    $('#btn-share-close').addEventListener('click', () => { $('#share').hidden = true; });
    $('#btn-copy').addEventListener('click', () => {
      const input = $('#share-url');
      const done = () => { $('#btn-copy').textContent = '복사했어요'; };
      const fallback = () => { input.focus(); input.select(); $('#btn-copy').textContent = '선택했어요. 복사해 주세요'; };
      try {
        const p = navigator.clipboard && navigator.clipboard.writeText(input.value);
        if (p) p.then(done, fallback); else fallback();
      } catch (e) { fallback(); }
    });

    document.addEventListener('keydown', (e) => {
      if ($('#screen-play').hidden || !$('#win').hidden || !$('#share').hidden) return;
      const tok = KEY_TO_CARD[e.key];
      if (tok) {
        e.preventDefault();
        if (level().cards.includes(tok)) addCard(tok);
        else showMessage(`이 단계에서는 ${CARD_NAMES[tok]} 카드가 없어요`, true);
      } else if (e.key === 'Backspace' && state.program.length) {
        e.preventDefault();
        removeCard(state.program.length - 1);
      } else if (e.key === 'Enter' && document.activeElement === document.body) {
        e.preventDefault();
        run();
      } else if (e.key === ' ' && document.activeElement === document.body) {
        e.preventDefault();
        step();
      } else if (e.key === 'Escape' && state.running) {
        stop();
      }
    });

    if (window.ResizeObserver) new ResizeObserver(sizeCells).observe(document.body);
    window.addEventListener('resize', sizeCells);
    window.addEventListener('hashchange', openFromHash);
    // 길게 눌러 생기는 메뉴 막기 (태블릿)
    document.addEventListener('contextmenu', (e) => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });

    renderSoundButtons();
    applySpeed();
    if (!openFromHash()) show('home');
  }

  // 시험용으로 노출
  window.__arrowCoding = { shortestCards, compile, encodeMap, decodeMap, LEVELS };

  init();
})();
