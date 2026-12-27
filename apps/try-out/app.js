{
  const $ = (id) => document.getElementById(id);
  const core = InkCross;
  const U = 100; // ink is kept in hundredths of a square, so it fits any screen
  const stage = $('stage');
  const paper = $('paper').getContext('2d');
  const inkPen = $('ink').getContext('2d');
  const UI_FONT = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';

  // What this device remembers. Storage may be unavailable, and then nothing is remembered.
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(`inkcross-try:${key}`)); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(`inkcross-try:${key}`, JSON.stringify(value)); } catch { /* not remembered */ } },
    drop(key) { try { localStorage.removeItem(`inkcross-try:${key}`); } catch { /* nothing to forget */ } },
  };

  // ---------- State ----------
  const SHEET = 'sheet';
  let now = null; // what is open: { key, puzzle, grid, isBlock, words, order, squares }
  let ink = [];
  let past = [];
  let future = [];
  let filled = new Set(); // squares with something in them
  let sel = null; // { cell, dir }
  let seen = null; // the last Check: { verdicts, readings, guesses, cells, said }
  let confirmed = new Map(); // square -> { letter, key of the ink it was said about }
  let own = store.get('letters') ?? { sheet: [], fixes: [] };
  let files = store.get('files') ?? []; // opened files: { key, name, file }
  let tool = 'pen';
  let lastPuzzle = null;
  let wave = -1; // the finishing sweep, 0 to 1
  const starters = starterSamples(1, 0.3);
  const shelfOf = () => [...PUZZLES, ...files];
  const bytesOf = (key) => core.base64Decode((shelfOf().find((p) => p.key === key) ?? PUZZLES[1]).file);

  // ---------- The band: the clue, or what Check found ----------
  function band(kind, label, text, go = false) {
    $('band').dataset.kind = kind;
    $('label').textContent = label;
    const p = $('text');
    p.replaceChildren(...clueNodes(text));
    p.className = text.length > 92 ? 'long' : text.length > 46 ? 'mid' : '';
    $('go').hidden = !go;
    $('prev').parentElement.hidden = kind !== 'clue';
  }
  /** Clues are plain text apart from <i>. */
  function clueNodes(text) {
    return text.split(/(<i>.*?<\/i>)/).filter(Boolean).map((t) => {
      if (!t.startsWith('<i>')) return t;
      const i = document.createElement('i');
      i.textContent = t.slice(3, -4);
      return i;
    });
  }
  const nameOf = (clue) => `${clue.number} ${clue.dir === 'across' ? 'Across' : 'Down'}`;
  const clueAt = (s) => s && now.words?.[s.dir]?.[s.cell];

  function select(cell, dir = sel?.dir ?? 'across') {
    if (!now.puzzle || cell < 0 || now.isBlock(cell)) return;
    const other = dir === 'across' ? 'down' : 'across';
    sel = { cell, dir: now.words[dir][cell] ? dir : now.words[other][cell] ? other : dir };
    const clue = clueAt(sel);
    if (clue) band('clue', nameOf(clue), clue.text);
    else band('note', 'No clue', 'This square stands on its own.');
    for (const b of $('lists').querySelectorAll('[aria-current]')) b.removeAttribute('aria-current');
    const b = clue && $(`clue-${clue.dir}-${clue.number}`);
    if (b) {
      b.setAttribute('aria-current', 'true');
      const box = $('lists').classList.contains('one') ? $('lists') : b.closest('section');
      const at = b.getBoundingClientRect();
      const room = box.getBoundingClientRect();
      if (at.top < room.top + 46 || at.bottom > room.bottom - 8) box.scrollTop += at.top - room.top - room.height / 2 + at.height / 2;
    }
    drawPaper();
  }
  function choose(clue) {
    select(clue.cells.find((c) => !filled.has(c)) ?? clue.cells[0], clue.dir);
  }
  function stepClue(by) {
    const i = now.order.indexOf(clueAt(sel));
    choose(now.order[(i + by + now.order.length) % now.order.length]);
  }
  /** Writing moves the highlight along, and shows which way the word is going. */
  function follow(stroke) {
    if (!now.puzzle) return;
    const xs = stroke.points.map((p) => p.x);
    const ys = stroke.points.map((p) => p.y);
    const cell = core.cellAt(now.grid, (Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2);
    if (cell === null || cell === undefined || cell < 0 || now.isBlock(cell)) return;
    if (cell === sel?.cell && $('band').dataset.kind === 'clue') return;
    const dir = sel && cell === sel.cell + now.grid.cols ? 'down' : sel && cell === sel.cell + 1 ? 'across' : sel?.dir;
    select(cell, dir);
  }

  // ---------- Opening ----------
  /** The sheet on which someone shows the reader their own letters. */
  function letterSheet() {
    return { key: SHEET, puzzle: null, isBlock: (i) => i > 25, squares: 26, grid: { page: 0, originX: 0, originY: 0, cell: U, rows: 5, cols: 6 } };
  }
  function read(key, bytes = bytesOf(key)) {
    const { puzzle } = core.parsePuzzle(bytes, { sourceId: 'try-out' });
    const words = { across: [], down: [] };
    for (const clue of puzzle.clues) for (const c of clue.cells) words[clue.dir][c] = clue;
    const order = [...puzzle.clues.filter((c) => c.dir === 'across'), ...puzzle.clues.filter((c) => c.dir === 'down')];
    const grid = { page: 0, originX: 0, originY: 0, cell: U, rows: puzzle.height, cols: puzzle.width };
    return { key, puzzle, words, order, grid, isBlock: (i) => puzzle.cells[i]?.block ?? true, squares: puzzle.cells.filter((c) => !c.block).length };
  }
  const nameFor = (doc) => shelfOf().find((p) => p.key === doc.key)?.name || doc.puzzle.title || 'Untitled';
  const problem = (e) => (e instanceof core.FormatError || e instanceof core.LayoutError ? e.message : 'This file could not be opened.');

  async function open(key) {
    finish();
    saveNow();
    const next = key === SHEET ? letterSheet() : read(key);
    now = next;
    past = [];
    future = [];
    seen = null;
    sel = null;
    confirmed = new Map();
    pick('pen');
    let example = false;
    if (key === SHEET) {
      ink = own.sheet.flatMap((s) => place(s.strokes, core.cellBox(now.grid, s.letter.charCodeAt(0) - 65)));
    } else {
      const saved = store.get(`ink2:${now.puzzle.id}`) ?? (await olderInk(now.puzzle));
      if (now !== next) return;
      example = !saved && EXAMPLES[key];
      ink = example ? writeExample(example) : (saved ?? []).map(unpack);
      lastPuzzle = key;
      store.set('puzzle', key);
    }
    const sheet = key === SHEET;
    $('library').hidden = $('more').hidden = sheet;
    $('cancel').hidden = !sheet;
    $('check').textContent = sheet ? 'Save' : 'Check';
    $('title').textContent = sheet ? '' : nameFor(now);
    lists();
    recount();
    arrange();
    fit();
    buttons();
    if (sheet) return band('note', 'Your letters', 'Write each capital once, the way you do in a crossword.');
    thumb($('icon'), now.puzzle, [], 34);
    choose(now.order.find((c) => c.cells.some((i) => !filled.has(i))) ?? now.order[0]);
    if (example) band('note', 'A few answers are filled in to show you.', 'Write in the squares, then tap Check.');
  }

  /** The first version of this page kept ink by printed page. Brings it over once. */
  async function olderInk(puzzle) {
    for (const style of ['one-page', 'split', 'large-grid']) {
      const saved = store.get(`ink:${puzzle.id}:${style}`);
      if (!saved?.[0]?.length) continue;
      try {
        await loadFonts(core.charactersOf(puzzle).join(''));
        const { grid } = core.layoutPuzzle(puzzle, { ...PAGE, measure, style });
        return saved[0].map((flat) => flat.map((v, i) => (i % 3 === 2 ? v : ((v - (i % 3 ? grid.originY : grid.originX)) / grid.cell) * U)));
      } catch { return null; }
    }
    return null;
  }

  // A few letters are written already, so there is something to check at once.
  const EXAMPLES = {
    nine: [[0, 'CHIP'], [6, 'ASK'], [15, 'BON'], [63, 'MAT'], [67, 'SE?EN']],
    five: [[0, 'CAMP'], [21, 'FOOD']],
  };
  function writeExample(words) {
    const rnd = seeded(7);
    return words.flatMap(([start, word]) =>
      [...word].flatMap((ch, i) => {
        const box = core.cellBox(now.grid, start + i);
        if (ch !== '?') return handwrite(ch, box, rnd, 0, 0.8);
        // Half U, half V: the reader should ask about this one.
        const line = [[0.25, 0.24], [0.3, 0.435], [0.365, 0.64], [0.43, 0.77], [0.495, 0.82], [0.56, 0.77], [0.625, 0.64], [0.69, 0.435], [0.74, 0.24]];
        return [{ id: 'uv', points: line.map(([x, y]) => ({ x: box.left + x * U, y: box.top + y * U })) }];
      }),
    );
  }
  /** Puts strokes from anywhere into the middle of a square. */
  function place(strokes, box) {
    const all = strokes.flatMap((s) => s.points);
    const [x0, x1] = [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x))];
    const [y0, y1] = [Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.y))];
    const s = (U * 0.56) / Math.max(x1 - x0, y1 - y0, 1);
    const cx = (box.left + box.right) / 2;
    const cy = (box.top + box.bottom) / 2 + U * 0.08;
    return strokes.map((k) => ({ id: `u${count++}`, points: k.points.map((p) => ({ x: cx + (p.x - (x0 + x1) / 2) * s, y: cy + (p.y - (y0 + y1) / 2) * s })) }));
  }

  function lists() {
    const box = $('lists');
    box.replaceChildren();
    if (!now.puzzle) {
      box.innerHTML = '<div class="help"><b>Why it helps</b><p>The reader compares what you write with these samples, so it learns your G and your K instead of guessing.</p><p>It never sees a puzzle’s answers. Your letters stay on this device.</p></div>';
      return;
    }
    for (const dir of ['across', 'down']) {
      const s = document.createElement('section');
      const h = document.createElement('h2');
      h.textContent = dir === 'across' ? 'Across' : 'Down';
      const ol = document.createElement('ol');
      for (const clue of now.order) {
        if (clue.dir !== dir) continue;
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.id = `clue-${dir}-${clue.number}`;
        const n = document.createElement('b');
        n.textContent = clue.number;
        const t = document.createElement('span');
        t.append(...clueNodes(clue.text));
        b.append(n, t);
        b.onclick = () => { closeFloats(); choose(clue); };
        li.append(b);
        ol.append(li);
      }
      s.append(h, ol);
      box.append(s);
    }
  }

  // ---------- Saving ink, undo and redo ----------
  let count = 0;
  const round = (n, by) => Math.round(n * by) / by;
  const pack = (s) => s.points.flatMap((p) => [round(p.x, 10), round(p.y, 10), round(p.p ?? 0.5, 100)]);
  function unpack(flat) {
    const points = [];
    for (let i = 0; i + 2 < flat.length; i += 3) points.push({ x: flat[i], y: flat[i + 1], p: flat[i + 2] });
    return { id: `u${count++}`, points };
  }
  let saving = 0;
  /** Saves and counts a moment later, so that neither ever delays the next stroke. */
  function later() {
    clearTimeout(saving);
    saving = setTimeout(saveNow, 160);
  }
  function saveNow() {
    if (!saving) return;
    clearTimeout(saving);
    saving = 0;
    if (now.puzzle) store.set(`ink2:${now.puzzle.id}`, ink.map(pack));
    recount();
  }
  addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', saveNow);

  function change(after, drawn = false) {
    past.push({ before: ink, after });
    future = [];
    ink = after;
    if (!drawn) drawInk();
    buttons();
    later();
  }
  function step(from, to, side) {
    finish();
    closeFloats();
    const e = from.pop();
    if (!e) return;
    to.push(e);
    ink = e[side];
    drawInk();
    buttons();
    later();
  }
  const undo = () => step(past, future, 'before');
  const redo = () => step(future, past, 'after');
  function buttons() {
    $('undo').disabled = !past.length;
    $('redo').disabled = !future.length;
  }

  /** Which squares are filled. A mark goes away once the writing under it changes. */
  function recount() {
    const { cells } = core.assignStrokes(ink, now.grid, now.isBlock);
    filled = new Set(cells.keys());
    if (!now.puzzle) return void ($('check').disabled = !filled.size);
    $('check').disabled = false;
    $('progress').textContent = `${filled.size} of ${now.squares}`;
    for (const c of now.order) $(`clue-${c.dir}-${c.number}`)?.classList.toggle('full', c.cells.every((i) => filled.has(i)));
    if (!seen) return;
    let gone = false;
    for (const [i, strokes] of seen.cells) {
      if (cells.has(i) && core.inkKey(cells.get(i)) === core.inkKey(strokes)) continue;
      seen.verdicts[i] = 'empty';
      seen.readings.delete(i);
      seen.cells.delete(i);
      gone = true;
    }
    if (gone) drawPaper();
  }

  // ---------- Drawing ----------
  let view = { s: 1, x: 0, y: 0 };
  let W = 0;
  let H = 0;
  let dpr = 1;
  const C = {};
  function colours() {
    for (const k of ['bg', 'cell', 'block', 'line', 'ink', 'soft', 'word', 'here', 'pen', 'red', 'edge']) {
      $('probe').style.color = `var(--${k})`;
      C[k] = getComputedStyle($('probe')).color;
    }
  }
  const margin = () => (W < 520 ? 8 : 16);
  const fitScale = () => Math.min((W - 2 * margin()) / (now.grid.cols * U), (H - 2 * margin()) / (now.grid.rows * U));

  /** Gives the grid as much of the screen as it can use. */
  function arrange() {
    if (!now) return;
    const { clientWidth: w, clientHeight: h } = document.documentElement;
    const wide = w >= 700 && w > h * 1.08;
    const { rows, cols } = now.grid;
    document.body.classList.toggle('wide', wide);
    let size;
    if (wide) size = Math.max(Math.min((h * cols) / rows, w - 350), w - 640);
    else {
      const top = $('head').offsetHeight + $('band').offsetHeight;
      size = Math.min(((w - 2 * 16) * rows) / cols + 32, h - top - (h > 860 ? 210 : 150));
    }
    document.body.style.setProperty('--stage', `${Math.round(size)}px`);
    $('lists').classList.toggle('one', $('lists').clientWidth <= 400);
    $('flipRow').hidden = !wide;
  }
  function resize() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    for (const c of [paper.canvas, inkPen.canvas]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
  }
  function fit() {
    if (!W) return;
    view.s = fitScale();
    draw();
  }
  function settleView() {
    const m = margin();
    const hold = (at, size, room) => (size + 2 * m <= room + 1 ? (room - size) / 2 : Math.min(m, Math.max(room - size - m, at)));
    view.x = hold(view.x, now.grid.cols * U * view.s, W);
    view.y = hold(view.y, now.grid.rows * U * view.s, H);
    $('fit').hidden = view.s < fitScale() * 1.02;
  }
  function zoomAt(cx, cy, by) {
    const least = fitScale();
    const s = Math.max(least * 0.8, Math.min(least * 6, view.s * by));
    view.x = cx - ((cx - view.x) * s) / view.s;
    view.y = cy - ((cy - view.y) * s) / view.s;
    view.s = s;
    draw();
  }
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  function animate(ms, each) {
    if (still.matches) return each(1);
    const start = performance.now();
    const tick = (t) => {
      const u = Math.min(1, Math.max(0, (t - start) / ms));
      each(u);
      if (u < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  /** Springs back when the grid has been pinched smaller than the screen. */
  function snap(always = false) {
    const to = fitScale();
    if (!always && view.s >= to * 1.04) return;
    const from = { ...view };
    const end = { x: (W - now.grid.cols * U * to) / 2, y: (H - now.grid.rows * U * to) / 2 };
    animate(260, (u) => {
      const k = 1 - (1 - u) ** 3;
      view = { s: from.s + (to - from.s) * k, x: from.x + (end.x - from.x) * k, y: from.y + (end.y - from.y) * k };
      draw();
    });
  }
  const toPage = (e, r) => ({ x: (e.clientX - r.left - view.x) / view.s, y: (e.clientY - r.top - view.y) / view.s });
  const useView = (c) => c.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.x, dpr * view.y);

  function drawPaper() {
    if (!W || !now) return;
    const c = paper;
    const { rows, cols } = now.grid;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    // Whole device pixels, so that the lines are as sharp as print.
    const X = Array.from({ length: cols + 1 }, (_, i) => Math.round((view.x + i * U * view.s) * dpr));
    const Y = Array.from({ length: rows + 1 }, (_, i) => Math.round((view.y + i * U * view.s) * dpr));
    const side = U * view.s * dpr;
    const word = new Set(clueAt(sel)?.cells);
    const cells = now.puzzle?.cells;
    const hair = Math.max(1, Math.round(dpr * 0.75));
    for (let i = 0; i < rows * cols; i++) {
      const [r, q] = [Math.floor(i / cols), i % cols];
      const [x, y, w, h] = [X[q], Y[r], X[q + 1] - X[q], Y[r + 1] - Y[r]];
      if (now.isBlock(i)) {
        if (!cells) continue;
        c.fillStyle = C.block;
        c.fillRect(x, y, w, h);
        continue;
      }
      const swept = wave >= 0 && Math.abs((r + q) / (rows + cols) - wave * 1.4 + 0.2) < 0.13;
      c.fillStyle = swept || i === sel?.cell ? C.here : word.has(i) ? C.word : C.cell;
      c.fillRect(x, y, w, h);
      if (cells?.[i].shaded) {
        c.fillStyle = 'rgb(128 128 128 / .22)';
        c.fillRect(x, y, w, h);
      }
      if (cells?.[i].circled) {
        c.strokeStyle = C.line;
        c.lineWidth = hair;
        c.beginPath();
        c.arc(x + w / 2, y + h / 2, w / 2 - hair, 0, Math.PI * 2);
        c.stroke();
      }
      const n = cells ? cells[i].number : String.fromCharCode(65 + i);
      if (n) {
        const size = cells ? Math.max(8 * dpr, Math.min(side * 0.225, 15 * dpr)) : side * 0.2;
        c.fillStyle = cells ? C.ink : C.soft;
        c.font = `500 ${size}px ${UI_FONT}`;
        c.fillText(n, x + side * 0.055 + hair, y + size * 0.86 + side * 0.035 + hair);
      }
    }
    // Lines, only around white squares.
    c.fillStyle = C.line;
    const open = (r, q) => r >= 0 && q >= 0 && r < rows && q < cols && !now.isBlock(r * cols + q);
    for (let r = 0; r < rows; r++) {
      for (let q = 0; q < cols; q++) {
        if (!open(r, q)) continue;
        c.fillRect(X[q], Y[r], X[q + 1] - X[q] + hair, hair);
        c.fillRect(X[q], Y[r], hair, Y[r + 1] - Y[r] + hair);
        if (!open(r + 1, q)) c.fillRect(X[q], Y[r + 1], X[q + 1] - X[q] + hair, hair);
        if (!open(r, q + 1)) c.fillRect(X[q + 1], Y[r], hair, Y[r + 1] - Y[r] + hair);
      }
    }
    if (cells) {
      const t = Math.round(2 * dpr);
      c.strokeStyle = C.edge;
      c.lineWidth = t;
      c.strokeRect(X[0] - t / 2, Y[0] - t / 2, X[cols] - X[0] + t, Y[rows] - Y[0] + t);
    }
    if (seen) drawMarks(c, X, Y, side);
  }

  /** The marks the tablet prints, in red pencil: a corner when wrong, a question mark when unsure. */
  function drawMarks(c, X, Y, side) {
    const { cols } = now.grid;
    seen.verdicts.forEach((v, i) => {
      const x = X[(i % cols) + 1];
      const y = Y[Math.floor(i / cols)];
      c.fillStyle = C.red;
      if (v === 'wrong') {
        const a = side * 0.32;
        c.beginPath();
        c.moveTo(x - a, y);
        c.lineTo(x, y);
        c.lineTo(x, y + a);
        c.fill();
      } else if (v === 'unsure') {
        c.font = `800 ${side * 0.4}px ${UI_FONT}`;
        c.textAlign = 'right';
        c.fillText('?', x - side * 0.07, y + side * 0.37);
        c.textAlign = 'left';
      }
      const letter = seen.readings.get(i);
      if ($('show').checked && letter) {
        c.fillStyle = C.soft;
        c.font = `600 ${Math.max(side * 0.2, 9 * dpr)}px ${UI_FONT}`;
        c.textAlign = 'right';
        c.fillText(letter, x - side * 0.07, y + side * 0.94);
        c.textAlign = 'left';
      }
    });
  }

  // ---------- Ink ----------
  const thick = (p) => Math.max(4.3, 1.5 / view.s) * (0.55 + 0.9 * (p ?? 0.5));
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  function pencil(c) {
    c.strokeStyle = c.fillStyle = C.pen;
    c.lineCap = c.lineJoin = 'round';
  }
  function drawDot(c, p) {
    pencil(c);
    c.beginPath();
    c.arc(p.x, p.y, thick(p.p) / 2, 0, Math.PI * 2);
    c.fill();
  }
  /** One smooth piece of a stroke, as far as the middle of its newest step. */
  function drawCurve(c, points, i) {
    pencil(c);
    const a = i > 1 ? mid(points[i - 2], points[i - 1]) : points[0];
    const b = mid(points[i - 1], points[i]);
    c.lineWidth = thick(((points[i - 1].p ?? 0.5) + (points[i].p ?? 0.5)) / 2);
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.quadraticCurveTo(points[i - 1].x, points[i - 1].y, b.x, b.y);
    c.stroke();
  }
  function drawTail(c, points) {
    if (points.length < 2) return;
    const last = points[points.length - 1];
    const from = mid(points[points.length - 2], last);
    pencil(c);
    c.lineWidth = thick(last.p);
    c.beginPath();
    c.moveTo(from.x, from.y);
    c.lineTo(last.x, last.y);
    c.stroke();
  }
  function drawStroke(c, points) {
    if (points.length === 1) return drawDot(c, points[0]);
    for (let i = 1; i < points.length; i++) drawCurve(c, points, i);
    drawTail(c, points);
  }
  function drawInk() {
    if (!W) return;
    const c = inkPen;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    useView(c);
    for (const s of act?.kept ?? ink) drawStroke(c, s.points);
    if (act?.stroke) drawStroke(c, act.stroke.points);
  }
  function draw() {
    if (!now || !W) return;
    settleView();
    drawPaper();
    drawInk();
  }

  /** A small picture of a puzzle, with what has been written in it. */
  function thumb(canvas, puzzle, strokes, size) {
    const px = Math.round(size * Math.min(3, window.devicePixelRatio || 1));
    canvas.width = canvas.height = px;
    const c = canvas.getContext('2d');
    const n = Math.max(puzzle.width, puzzle.height);
    const s = (px - 2) / n;
    const at = (v) => Math.round(1 + v * s);
    const [ox, oy] = [(n - puzzle.width) / 2, (n - puzzle.height) / 2];
    puzzle.cells.forEach((cell) => {
      const [x, y] = [at(ox + cell.col), at(oy + cell.row)];
      const [w, h] = [at(ox + cell.col + 1) - x, at(oy + cell.row + 1) - y];
      c.fillStyle = cell.block ? C.block : C.line;
      c.fillRect(x, y, w + 1, h + 1);
      if (cell.block) return;
      c.fillStyle = C.cell;
      c.fillRect(x + 1, y + 1, w - 1, h - 1);
    });
    c.setTransform(s / U, 0, 0, s / U, 1 + ox * s, 1 + oy * s);
    const keep = view.s;
    view.s = s / U / 1.4; // so that thin strokes still show
    for (const k of strokes) drawStroke(c, k.points);
    view.s = keep;
  }

  // ---------- Pen, finger and mouse ----------
  // A stroke is never thrown away because of something else on the glass: a resting hand, a lift that
  // arrives late or not at all, or the tablet cancelling the pen halfway.
  const down = new Map(); // pointer id -> { x, y, type, resting }
  let act = null; // what is being done: { id, type, stroke } when writing, { id, type, kept } when erasing
  let grip = null; // where the moving fingers were
  let hasPen = false;
  let penLeft = -1e9; // when the pen was last lifted

  const moving = () => [...down.values()].filter((d) => !d.resting);
  function gripOf() {
    const p = moving();
    if (!p.length) return null;
    const x = p.reduce((a, b) => a + b.x, 0) / p.length;
    const y = p.reduce((a, b) => a + b.y, 0) / p.length;
    return { x, y, far: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
  }
  function rub(at) {
    const reach = Math.max(9, 9 / view.s);
    const kept = act.kept.filter((s) => core.gapBetween(s.points, [at]) > reach);
    if (kept.length === act.kept.length) return;
    act.kept = kept;
    drawInk();
  }
  const isTap = (e, d) => d && e.timeStamp - d.t < 320 && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 7;
  function point(e, r) {
    const at = toPage(e, r);
    at.p = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    return at;
  }
  function begin(e, r) {
    const own = { id: e.pointerId, type: e.pointerType };
    if (tool === 'eraser' || e.button === 5 || e.buttons & 32) {
      act = { ...own, kept: ink };
      rub(toPage(e, r));
    } else {
      act = { ...own, stroke: { id: `u${count++}`, points: [point(e, r)] } };
      useView(inkPen);
      drawDot(inkPen, act.stroke.points[0]);
    }
  }
  /** Ends the stroke in progress, if there is one. */
  function finish(keep = true) {
    const done = act;
    act = null;
    if (!done) return;
    if (!keep) return drawInk();
    if (done.stroke) {
      useView(inkPen);
      drawTail(inkPen, done.stroke.points);
      change([...ink, done.stroke], true);
      follow(done.stroke);
    } else if (done.kept.length !== ink.length) change(done.kept);
  }
  function forget(type, except) {
    for (const [id, d] of down) if (d.type === type && id !== except) down.delete(id);
  }
  /** Two fingers landing to zoom leave a dot first. A real stroke has gone somewhere. */
  const isStroke = ({ stroke }) => !stroke || stroke.points.some((p) => Math.hypot(p.x - stroke.points[0].x, p.y - stroke.points[0].y) * view.s > 14);

  function land(e) {
    const r = stage.getBoundingClientRect();
    const type = e.pointerType;
    const at = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: e.timeStamp, type };
    try { stage.setPointerCapture(e.pointerId); } catch { /* already lifted */ }
    if (type === 'pen') {
      // There is one pen, so an older one that is still down is a lift we never heard about.
      hasPen = true;
      finish(act?.type !== 'touch');
      forget('pen', e.pointerId);
      for (const d of down.values()) d.resting = true;
      grip = null;
      down.set(e.pointerId, at);
      return begin(e, r);
    }
    if (type === 'touch') {
      if (e.isPrimary) {
        // The first finger down. Any other is, again, a lift we never heard about.
        if (act?.type === 'touch') finish();
        forget('touch', e.pointerId);
        grip = null;
      }
      const resting = act?.type === 'pen' || e.timeStamp - penLeft < 400;
      down.set(e.pointerId, { ...at, resting });
      if (resting) return;
      // Once a pen has been used, fingers only move the page, so a resting hand leaves no ink.
      if (hasPen || moving().length > 1) {
        if (act) finish(isStroke(act));
        grip = gripOf();
        if (moving().length > 1) for (const d of down.values()) d.t = -1e9; // not a tap
        return;
      }
      return begin(e, r);
    }
    finish();
    down.set(e.pointerId, at);
    if (e.button === 0) begin(e, r);
    else grip = gripOf();
  }

  stage.addEventListener('pointerdown', (e) => {
    if (!now || e.target === $('fit')) return;
    e.preventDefault();
    closeFloats();
    if (document.activeElement !== stage) stage.focus({ preventScroll: true });
    land(e);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!now) return;
    // The pen is on the glass and we were not told: start from here.
    if (!down.has(e.pointerId) && !act && e.pointerType === 'pen' && e.buttons & 1) land(e);
    const d = down.get(e.pointerId);
    if (!d || d.resting) return;
    d.x = e.clientX;
    d.y = e.clientY;
    const r = stage.getBoundingClientRect();
    if (grip) {
      const g = gripOf();
      view.x += g.x - grip.x;
      view.y += g.y - grip.y;
      const by = grip.far && g.far ? g.far / grip.far : 1;
      grip = g;
      return zoomAt(g.x - r.left, g.y - r.top, by);
    }
    if (act?.id !== e.pointerId) return;
    const steps = e.getCoalescedEvents?.() ?? [];
    for (const s of steps.length ? steps : [e]) {
      if (act.kept) { rub(toPage(s, r)); continue; }
      const { points } = act.stroke;
      const at = point(s, r);
      const last = points[points.length - 1];
      if (Math.hypot(at.x - last.x, at.y - last.y) * view.s < 0.7) continue;
      points.push(at);
      drawCurve(inkPen, points, points.length - 1);
    }
  });
  function lift(e) {
    const d = down.get(e.pointerId);
    if (!down.delete(e.pointerId)) return;
    const pen = e.pointerType === 'pen';
    if (pen) penLeft = e.timeStamp;
    // A cancelled touch is usually a palm. A cancelled pen stroke was still written.
    // A tap leaves no ink. It chooses a square.
    const tap = !d.resting && e.type !== 'pointercancel' && isTap(e, d) && !act?.kept;
    if (act?.id === e.pointerId) finish(!tap && (pen || e.type !== 'pointercancel'));
    if (grip && !(grip = gripOf())) snap();
    if (tap) tapped(e);
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(name, lift);
  // iPadOS can swallow quick pencil strokes while Scribble decides whether they are text, and it can take
  // two quick touches for a double tap. Claiming the touches asks it not to.
  for (const name of ['touchstart', 'touchmove']) stage.addEventListener(name, (e) => e.cancelable && e.target !== $('fit') && e.preventDefault(), { passive: false });
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (!now) return;
    const r = stage.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) return zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY / 300)), void (view.s < fitScale() && fit());
    view.x -= e.deltaX;
    view.y -= e.deltaY;
    draw();
  }, { passive: false });
  // A hand resting on the clues or buttons while the pencil writes must not press anything.
  let palm = false;
  addEventListener('pointerdown', (e) => {
    palm = e.pointerType === 'touch' && (act?.type === 'pen' || e.timeStamp - penLeft < 300);
    if (!e.target.closest?.('#menu,#more,#pop,#stage')) closeFloats();
  }, true);
  addEventListener('click', (e) => {
    if (!palm || e.detail === 0) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);

  function tapped(e) {
    const at = toPage(e, stage.getBoundingClientRect());
    const cell = core.cellAt(now.grid, at.x, at.y);
    if (!now.puzzle || cell === null || cell === undefined || cell < 0 || now.isBlock(cell)) return;
    const turn = cell === sel?.cell && $('band').dataset.kind === 'clue' && !isMarked(cell);
    select(cell, turn ? (sel.dir === 'across' ? 'down' : 'across') : sel?.dir);
    if (isMarked(cell)) ask(cell);
  }

  // ---------- Check ----------
  const isMarked = (i) => seen && (seen.verdicts[i] === 'wrong' || seen.verdicts[i] === 'unsure');
  const marked = (kind) => (seen ? seen.verdicts.flatMap((v, i) => (v === kind ? [i] : [])) : []);

  function check() {
    finish();
    saveNow();
    closeFloats();
    if (!now.puzzle) return learn();
    const { cells } = core.assignStrokes(ink, now.grid, now.isBlock);
    if (!cells.size) return band('note', 'Nothing to check yet', 'Write a letter in any white square first.');
    // The reader is given ink and nothing else. The answers are only compared afterwards.
    const reader = new core.NearestSampleRecognizer([...starters, ...own.sheet, ...own.fixes]);
    const guesses = new Map();
    const readings = new Map();
    const said = new Map();
    for (const [cell, strokes] of cells) {
      const guess = reader.read(strokes);
      guesses.set(cell, guess);
      const told = confirmed.get(cell);
      if (told && told.key === core.inkKey(strokes)) said.set(cell, told.letter);
      const letter = said.get(cell) ?? guess.candidates[0]?.letter;
      if (letter) readings.set(cell, letter);
    }
    const result = core.checkPuzzle(now.puzzle, { written: cells.keys(), guesses, confirmed: said });
    seen = { verdicts: [...result.verdicts], readings, cells, guesses, said };
    // "18 of 65 filled. 3 wrong, 1 unsure." The first part is in the corner already.
    const [first, ...rest] = core.summarize(now.puzzle, result).replace(/\.$/, '').split('. ');
    const text = rest.join('. ') || first;
    const checked = `Checked ${cells.size} ${cells.size === 1 ? 'square' : 'squares'}`;
    const count = marked('wrong').length + marked('unsure').length;
    if (result.complete) band('good', text, 'Finished!');
    else band(count ? 'bad' : 'good', checked, text, count > 0);
    drawPaper();
    if (result.complete) animate(1300, (u) => { wave = u < 1 ? u : -1; drawPaper(); });
  }

  /** Asks about one square, beside it. */
  function ask(cell) {
    const verdict = seen.verdicts[cell];
    const read = seen.readings.get(cell);
    const told = seen.said.has(cell);
    const pop = $('pop');
    const say = (text) => Object.assign(document.createElement('p'), { textContent: text });
    const key = (text, act, name, word) => {
      const b = Object.assign(document.createElement('button'), { textContent: text, onclick: act, className: word ? 'word' : '' });
      b.setAttribute('aria-label', name);
      return b;
    };
    pop.replaceChildren(say(verdict === 'unsure' ? 'Which letter is this?' : `${read} is wrong here.`));
    if (!told) {
      if (verdict === 'wrong') pop.append(say('Misread? Then you wrote:'));
      const likely = (seen.guesses.get(cell)?.candidates ?? []).map((c) => c.letter).filter((l) => verdict === 'unsure' || l !== read).slice(0, 2);
      const keys = Object.assign(document.createElement('div'), { className: 'keys' });
      const all = Object.assign(document.createElement('div'), { className: 'all', hidden: true });
      for (let i = 0; i < 26; i++) {
        const l = String.fromCharCode(65 + i);
        all.append(key(l, () => tell(cell, l), `I wrote ${l}`));
      }
      keys.append(...likely.map((l) => key(l, () => tell(cell, l), `I wrote ${l}`)), key('Other', () => { all.hidden = false; keys.hidden = true; beside(pop, cell); }, 'Another letter', true));
      pop.append(keys, all);
    }
    if (verdict === 'wrong') pop.append(Object.assign(document.createElement('button'), { className: 'rub', textContent: 'Rub it out', onclick: () => rubOut(cell) }));
    pop.hidden = false;
    beside(pop, cell);
  }
  function beside(pop, cell) {
    const b = core.cellBox(now.grid, cell);
    const r = stage.getBoundingClientRect();
    const [left, right, top, bottom] = [b.left * view.s + view.x + r.left, b.right * view.s + view.x + r.left, b.top * view.s + view.y + r.top, b.bottom * view.s + view.y + r.top];
    const [w, h] = [pop.offsetWidth, pop.offsetHeight];
    const below = bottom + 10 + h < innerHeight - 10;
    pop.style.left = `${Math.max(10, Math.min(innerWidth - w - 10, (left + right) / 2 - w / 2))}px`;
    pop.style.top = `${below ? bottom + 10 : Math.max(10, top - 10 - h)}px`;
    pop.style.transformOrigin = `50% ${below ? 0 : 100}%`;
  }
  /** What someone says they wrote counts, and teaches the reader for next time. */
  function tell(cell, letter) {
    const strokes = seen.cells.get(cell);
    const wasUnsure = seen.verdicts[cell] === 'unsure';
    confirmed.set(cell, { letter, key: core.inkKey(strokes) });
    own.fixes = [...own.fixes, { letter, strokes: strokes.map(slim) }].slice(-150);
    store.set('letters', own);
    check();
    const more = marked('unsure');
    if (wasUnsure && more.length) goTo(more[0]);
  }
  function rubOut(cell) {
    const gone = new Set(seen.cells.get(cell));
    closeFloats();
    change(ink.filter((s) => !gone.has(s)));
    saveNow();
    select(cell);
  }
  function goTo(cell) {
    if (cell === undefined) return;
    select(cell);
    ask(cell);
  }
  const slim = (s) => ({ id: s.id, points: s.points.map((p) => ({ x: round(p.x, 10), y: round(p.y, 10) })) });

  async function learn() {
    const { cells } = core.assignStrokes(ink, now.grid, now.isBlock);
    const fresh = new Map([...cells].map(([i, strokes]) => [String.fromCharCode(65 + i), strokes.map(slim)]));
    own.sheet = [...fresh].map(([letter, strokes]) => ({ letter, strokes }));
    store.set('letters', own);
    await open(lastPuzzle ?? 'nine');
    band('good', 'Letters saved', cells.size === 26 ? 'It knows all 26 of your letters now.' : `It knows ${cells.size} of your letters now.`);
  }

  // ---------- Things that float ----------
  function closeFloats() {
    $('pop').hidden = $('menu').hidden = true;
    $('more').setAttribute('aria-expanded', 'false');
  }
  $('more').onclick = () => {
    if (!$('menu').hidden) return closeFloats();
    closeFloats();
    const n = new Set([...own.sheet, ...own.fixes].map((s) => s.letter)).size;
    $('known').textContent = n ? `${n} of 26 learned` : 'It reads you much better afterwards';
    $('forget').hidden = !n;
    $('clear').disabled = !ink.length;
    const r = $('more').getBoundingClientRect();
    $('menu').hidden = false;
    $('menu').style.top = `${r.bottom + 4}px`;
    $('menu').style.left = `${Math.max(10, Math.min(innerWidth - 294, r.right - 284))}px`;
    $('more').setAttribute('aria-expanded', 'true');
  };
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
  }

  // ---------- Puzzles ----------
  function covers() {
    saveNow();
    const list = $('covers');
    list.replaceChildren();
    for (const p of shelfOf()) {
      let doc;
      try { doc = read(p.key); } catch { continue; }
      const strokes = p.key === now.key ? ink : (store.get(`ink2:${doc.puzzle.id}`) ?? []).map(unpack);
      const done = core.assignStrokes(strokes, doc.grid, doc.isBlock).cells.size;
      const li = document.createElement('li');
      const b = Object.assign(document.createElement('button'), { className: 'open' });
      const picture = document.createElement('canvas');
      const name = Object.assign(document.createElement('b'), { textContent: nameFor(doc) });
      const info = Object.assign(document.createElement('small'), { textContent: `${doc.grid.cols} × ${doc.grid.rows}${done ? `, ${done} of ${doc.squares}` : ''}` });
      b.append(picture, name, info);
      b.onclick = () => { $('shelf').close(); if (p.key !== now.key) open(p.key); };
      if (p.key === now.key) b.setAttribute('aria-current', 'true');
      li.append(b);
      if (files.includes(p)) {
        li.append(Object.assign(document.createElement('button'), { className: 'drop', textContent: 'Remove', onclick: () => {
          files = files.filter((f) => f !== p);
          store.set('files', files);
          store.drop(`ink2:${doc.puzzle.id}`);
          if (p.key === now.key) { $('shelf').close(); open('nine'); } else covers();
        } }));
      }
      list.append(li);
      thumb(picture, doc.puzzle, strokes, 190);
    }
    const li = document.createElement('li');
    li.innerHTML = '<button class="open" id="openFile"><span class="plus"><svg viewBox="0 0 24 24"><path d="M12 4.500v15M4.500 12h15"/></svg></span><b>Open a file</b><small>.puz or .ipuz</small></button>';
    li.firstChild.onclick = () => $('file').click();
    list.append(li);
  }
  $('library').onclick = () => { $('fileError').hidden = true; covers(); $('shelf').showModal(); };
  async function openFile(file) {
    if (!file) return;
    try {
      if (file.size > core.MAX_FILE_BYTES) throw new core.FormatError('too-large', 'This file is larger than 5 MB, which no crossword is.');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const { puzzle } = read('file', bytes);
      const key = `file:${puzzle.id}`;
      let text = '';
      for (const b of bytes) text += String.fromCharCode(b);
      files = [...files.filter((f) => f.key !== key), { key, name: puzzle.title || file.name.replace(/\.\w+$/, ''), file: btoa(text) }];
      store.set('files', files);
      $('shelf').close();
      await open(key);
    } catch (e) {
      if (!$('shelf').open) return band('bad', file.name, problem(e));
      $('fileError').textContent = problem(e);
      $('fileError').hidden = false;
    }
  }

  // ---------- The Nomad page ----------
  const PAGE = { width: 1404, height: 1872 };
  const PRINT = 'Arimo, "Liberation Sans", Arial, Helvetica, sans-serif';
  const fontOf = (size, s = {}) => `${s.italic ? 'italic ' : ''}${s.bold ? '700 ' : ''}${size}px ${PRINT}`;
  const ruler = document.createElement('canvas').getContext('2d');
  ruler.fontKerning = 'none';
  let widths = {};
  /** Text is measured letter by letter, as the tablet does it. */
  function measure(text, size, style = {}) {
    const face = `${style.bold ? 'b' : ''}${style.italic ? 'i' : ''}`;
    let sum = 0;
    for (const ch of text) {
      const key = `${face}|${ch}`;
      if (widths[key] === undefined) {
        ruler.font = fontOf(200, style);
        widths[key] = ruler.measureText(ch).width / 200;
      }
      sum += widths[key];
    }
    return sum * size;
  }
  async function loadFonts(text) {
    const faces = [{}, { bold: true }, { italic: true }].map((s) => document.fonts.load(fontOf(30, s), text));
    await Promise.race([Promise.allSettled(faces), new Promise((r) => setTimeout(r, 2500))]);
    widths = {};
  }
  let leaf = 0;
  async function preview() {
    const style = $('size').querySelector('[aria-pressed=true]').value;
    await loadFonts(core.charactersOf(now.puzzle).join(''));
    const c = $('sheet').getContext('2d');
    let made;
    try {
      made = core.layoutPuzzle(now.puzzle, { ...PAGE, measure, style });
    } catch (e) {
      c.clearRect(0, 0, PAGE.width, PAGE.height);
      return void ($('mm').textContent = problem(e));
    }
    leaf = Math.min(leaf, made.pages.length - 1);
    $('leaf').replaceChildren(...made.pages.map((_, i) => {
      const b = Object.assign(document.createElement('button'), { textContent: `Page ${i + 1}`, onclick: () => { leaf = i; preview(); } });
      b.setAttribute('aria-pressed', i === leaf);
      return b;
    }));
    $('leaf').hidden = made.pages.length < 2;
    $('mm').textContent = `The squares would be about ${made.squareMm.toFixed(1)} mm.${made.warnings.includes('small-squares') ? ' That is tight for handwriting.' : ''}`;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#fff';
    c.fillRect(0, 0, PAGE.width, PAGE.height);
    c.fontKerning = 'none';
    for (const i of made.pages[leaf].items) {
      c.fillStyle = c.strokeStyle = `rgb(${i.gray} ${i.gray} ${i.gray})`;
      if (i.kind === 'rect') c.fillRect(i.x, i.y, i.w, i.h);
      else if (i.kind === 'text') {
        c.font = fontOf(i.size, i);
        c.fillText(i.text, i.x, i.y);
      } else {
        c.lineWidth = i.width;
        c.beginPath();
        if (i.kind === 'line') { c.moveTo(i.x1, i.y1); c.lineTo(i.x2, i.y2); }
        else c.arc(i.cx, i.cy, i.r, 0, Math.PI * 2);
        c.stroke();
      }
    }
    if (leaf !== made.grid.page) return;
    const s = made.grid.cell / U;
    c.setTransform(s, 0, 0, s, made.grid.originX, made.grid.originY);
    const pen = C.pen;
    C.pen = '#111'; // the Nomad's ink is black
    for (const k of ink) drawStroke(c, k.points);
    C.pen = pen;
  }

  // ---------- Buttons ----------
  function pick(name) {
    tool = name;
    $('eraser').setAttribute('aria-pressed', name === 'eraser');
    stage.classList.toggle('erase', name === 'eraser');
  }
  const menu = (id, act) => { $(id).onclick = () => { closeFloats(); act(); }; };
  $('undo').onclick = undo;
  $('redo').onclick = redo;
  $('eraser').onclick = () => pick(tool === 'pen' ? 'eraser' : 'pen');
  $('check').onclick = () => now && check();
  $('go').onclick = () => goTo(marked('unsure')[0] ?? marked('wrong')[0]);
  $('prev').onclick = () => { closeFloats(); stepClue(-1); };
  $('next').onclick = () => { closeFloats(); stepClue(1); };
  $('fit').onclick = () => snap(true);
  $('cancel').onclick = () => open(lastPuzzle ?? 'nine');
  menu('teach', () => open(SHEET));
  menu('nomad', () => { leaf = 0; $('preview').showModal(); preview(); });
  menu('clear', () => { seen = null; change([]); saveNow(); drawPaper(); band('note', 'Cleared', 'Undo brings your writing back.'); });
  menu('forget', () => { own = { sheet: [], fixes: [] }; store.set('letters', own); band('note', 'Forgotten', 'It only knows its own simple letters now.'); });
  $('show').onchange = () => { store.set('show', $('show').checked); drawPaper(); };
  $('flip').onchange = () => { store.set('flip', $('flip').checked); document.body.classList.toggle('flip', $('flip').checked); };
  $('size').onclick = (e) => {
    if (!e.target.value) return;
    for (const b of $('size').children) b.setAttribute('aria-pressed', b === e.target);
    preview();
  };
  $('file').onchange = () => { openFile($('file').files[0]); $('file').value = ''; };
  stage.addEventListener('dragover', (e) => { e.preventDefault(); stage.classList.add('drop'); });
  stage.addEventListener('dragleave', () => stage.classList.remove('drop'));
  stage.addEventListener('drop', (e) => { e.preventDefault(); stage.classList.remove('drop'); openFile(e.dataTransfer.files[0]); });
  addEventListener('keydown', (e) => {
    if (!now || document.querySelector('dialog[open]')) return;
    const key = e.key.toLowerCase();
    if (key === 'escape') return closeFloats();
    if ((e.ctrlKey || e.metaKey) && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (e.target === stage && now.puzzle && sel) {
      const by = { arrowleft: -1, arrowright: 1, arrowup: -now.grid.cols, arrowdown: now.grid.cols }[key];
      if (key === ' ') { e.preventDefault(); select(sel.cell, sel.dir === 'across' ? 'down' : 'across'); }
      if (!by) return;
      e.preventDefault();
      const dir = Math.abs(by) === 1 ? 'across' : 'down';
      for (let c = sel.cell + by; c >= 0 && c < now.puzzle.cells.length; c += by) {
        if (dir === 'across' && Math.floor(c / now.grid.cols) !== Math.floor(sel.cell / now.grid.cols)) break;
        if (!now.isBlock(c)) return select(c, dir);
      }
    }
  });

  // ---------- Start ----------
  $('show').checked = store.get('show') ?? false;
  $('flip').checked = store.get('flip') ?? false;
  document.body.classList.toggle('flip', $('flip').checked);
  colours();
  const repaint = () => { colours(); if (now?.puzzle) thumb($('icon'), now.puzzle, [], 34); draw(); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);
  const themes = new MutationObserver(repaint);
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const screens = new ResizeObserver(() => { closeFloats(); arrange(); });
  screens.observe(document.documentElement);
  const sizes = new ResizeObserver(() => { resize(); if (now) fit(); });
  sizes.observe(stage);
  resize();
  const last = store.get('puzzle');
  open(shelfOf().some((p) => p.key === last) ? last : innerWidth < 520 ? 'five' : 'nine').catch(() => open('nine'));
}
