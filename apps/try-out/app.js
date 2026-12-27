{
  const $ = (id) => document.getElementById(id);
  const core = InkCross;
  const PAGE = { width: 1404, height: 1872 };
  const FONT = 'Arimo, "Liberation Sans", Arial, Helvetica, sans-serif';
  const stage = $('stage');
  const paper = $('paper').getContext('2d');
  const inkPen = $('ink').getContext('2d');

  // What this browser remembers. It may be unavailable, and then nothing is remembered.
  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(`inkcross-try:${key}`)); } catch { return null; } },
    set(key, value) { try { localStorage.setItem(`inkcross-try:${key}`, JSON.stringify(value)); } catch { /* not remembered */ } },
  };

  // ---------- Text, measured letter by letter, as the tablet does it ----------
  const fontOf = (size, s = {}) => `${s.italic ? 'italic ' : ''}${s.bold ? '700 ' : ''}${size}px ${FONT}`;
  const ruler = document.createElement('canvas').getContext('2d');
  ruler.fontKerning = 'none';
  let widths = {};
  function measure(text, size, style = {}) {
    const face = `${style.bold ? 'b' : ''}${style.italic ? 'i' : ''}`;
    let sum = 0;
    for (const ch of text) {
      const key = face + '|' + ch;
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

  // ---------- State ----------
  const SHEET = 'sheet';
  let now = null; // { key, puzzle, pages, grid, isBlock, style }
  let page = 0;
  let ink = [[]]; // strokes, page by page
  let past = [];
  let future = [];
  let seen = null; // the last Check: { verdicts, readings, cells }
  let confirmed = new Map(); // cell -> { letter, key of the ink it was said about }
  let own = store.get('letters') ?? { sheet: [], fixes: [] };
  let tool = 'pen';
  let lastPuzzle = null;
  let focus = -1;
  const starters = starterSamples(1, 0.3);
  const opened = new Map(); // files opened this time

  function say(text, bad = false) {
    $('status').textContent = text;
    $('status').className = bad ? 'bad' : '';
  }

  // ---------- Opening a puzzle ----------
  /** The sheet on which someone shows the reader their own letters. */
  function letterSheet() {
    const grid = { page: 0, originX: 102, originY: 250, cell: 240, rows: 6, cols: 5 };
    const cells = Array.from({ length: 30 }, (_, i) => ({ row: Math.floor(i / 5), col: i % 5, block: i > 25 }));
    const items = core.gridItems({ cells }, grid, measure);
    items.push(
      { kind: 'text', x: 102, y: 120, size: 60, text: 'Your letters', bold: true, gray: 0 },
      { kind: 'text', x: 102, y: 190, size: 38, text: 'Write each capital once, the way you do in a crossword.', gray: 0 },
    );
    for (let i = 0; i < 26; i++) {
      items.push({ kind: 'text', x: grid.originX + (i % 5) * grid.cell + 14, y: grid.originY + Math.floor(i / 5) * grid.cell + 48, size: 44, text: String.fromCharCode(65 + i), gray: 120 });
    }
    return { key: SHEET, puzzle: null, pages: [{ ...PAGE, items }], grid, isBlock: (i) => i > 25 };
  }

  async function openPuzzle(key, bytes, name) {
    finish();
    saveNow();
    let next;
    try {
      if (key === SHEET) {
        await loadFonts('ABCabc');
        next = letterSheet();
      } else {
        const { puzzle } = core.parsePuzzle(bytes, { sourceId: 'try-out' });
        await loadFonts(core.charactersOf(puzzle).join(''));
        const mini = puzzle.width <= 9 && puzzle.height <= 9;
        const style = mini ? 'auto' : $('squares').value;
        const layout = core.layoutPuzzle(puzzle, { ...PAGE, measure, style });
        next = { key, puzzle, bytes, mini, pages: layout.pages, grid: layout.grid, mm: layout.squareMm, warnings: layout.warnings, isBlock: (i) => puzzle.cells[i].block, inkKey: `${puzzle.id}:${layout.style}` };
        if (name && !PUZZLES.some((p) => p.key === key)) {
          opened.set(key, bytes);
          if (![...$('puzzle').options].some((o) => o.value === key)) $('puzzle').add(new Option(puzzle.title || name, key));
        }
      }
    } catch (e) {
      say(e instanceof core.FormatError || e instanceof core.LayoutError ? e.message : 'This file could not be opened.', true);
      if (now?.puzzle) $('puzzle').value = now.key;
      return;
    }
    // Anything written while the fonts were loading belongs to the page being left.
    finish();
    saveNow();
    now = next;
    now.inkKey ??= SHEET;
    page = 0;
    past = [];
    future = [];
    seen = null;
    focus = -1;
    confirmed = new Map();
    const saved = store.get(`ink:${now.inkKey}`);
    ink = now.pages.map((_, i) => (saved?.[i] ?? []).map(unpack));
    const example = !saved && EXAMPLES[key];
    if (example) ink[0] = writeExample(example);
    if (key !== SHEET) {
      lastPuzzle = key;
      $('puzzle').value = key;
      if (!opened.has(key)) store.set('puzzle', key);
    }
    $('puzzle').hidden = key === SHEET;
    $('squares').hidden = key === SHEET || now.mini;
    $('check').textContent = key === SHEET ? 'Save' : 'Check';
    $('teach').textContent = key === SHEET ? 'Back to the puzzle' : 'Teach it your letters';
    if (key === SHEET) say('Write A to Z in the squares, then save. Most people need about a minute.');
    else if (example) say(example.say);
    else say(ink.some((p) => p.length) ? 'Your writing is still here. Tap Check when you like.' : 'Write capitals in the squares, then tap Check.');
    about();
    cards();
    home();
    buttons();
  }

  function about() {
    const n = new Set([...own.sheet, ...own.fixes].map((s) => s.letter)).size;
    const knows = n ? `It knows ${n} of your letters, as well as its starter shapes.` : 'It only knows starter shapes so far. It reads much better after seeing your letters once.';
    const size = now?.mm ? ` On the Nomad these squares would be about ${now.mm.toFixed(1)} mm.` : '';
    const small = now?.warnings?.includes('small-squares') ? ' That is tight for handwriting, so the app would warn you first.' : '';
    $('about').textContent = knows + size + small;
    $('forget').hidden = !n;
  }

  // A few letters are written already, so there is something to check at once.
  const EXAMPLES = {
    nine: { words: [[0, 'CHIP'], [6, 'ASK'], [15, 'BON'], [63, 'MAT'], [67, 'SE?EN']], say: 'A few answers are filled in already. Tap Check to see what is wrong, then write your own.' },
    five: { words: [[0, 'CAMP'], [21, 'FOOD']], say: 'Two answers are filled in already. Tap Check to see which is wrong, then write your own.' },
  };
  function writeExample({ words }) {
    const rnd = seeded(7);
    return words.flatMap(([start, word]) =>
      [...word].flatMap((ch, i) => {
        const box = core.cellBox(now.grid, start + i);
        if (ch !== '?') return handwrite(ch, box, rnd, 0, 0.8);
        // Half U, half V: the reader should ask about this one.
        const side = box.right - box.left;
        const line = [[0.25, 0.24], [0.3, 0.435], [0.365, 0.64], [0.43, 0.77], [0.495, 0.82], [0.56, 0.77], [0.625, 0.64], [0.69, 0.435], [0.74, 0.24]];
        return [{ id: 'uv', points: line.map(([x, y]) => ({ x: box.left + x * side, y: box.top + y * side })) }];
      }),
    );
  }

  // ---------- Saving ink ----------
  let count = 0;
  const pack = (s) => s.points.flatMap((p) => [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round((p.p ?? 0.5) * 100) / 100]);
  function unpack(flat) {
    const points = [];
    for (let i = 0; i + 2 < flat.length; i += 3) points.push({ x: flat[i], y: flat[i + 1], p: flat[i + 2] });
    return { id: `u${count++}`, points };
  }
  let saving = 0;
  /** Saves a moment later, so that saving never delays the next stroke. */
  function saveInk() {
    clearTimeout(saving);
    saving = setTimeout(saveNow, 400);
  }
  function saveNow() {
    if (!saving) return;
    clearTimeout(saving);
    saving = 0;
    store.set(`ink:${now.inkKey}`, ink.map((p) => p.map(pack)));
  }
  addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', saveNow);

  /** Every change to a page goes through here, so every change can be undone. */
  function change(after, drawn = false) {
    past.push({ page, before: ink[page], after });
    future = [];
    ink[page] = after;
    saveInk();
    if (!drawn) drawInk();
    buttons();
  }
  function step(from, to, side) {
    finish();
    const e = from.pop();
    if (!e) return;
    to.push(e);
    page = e.page;
    ink[page] = e[side];
    saveInk();
    draw();
    buttons();
  }
  const undo = () => step(past, future, 'before');
  const redo = () => step(future, past, 'after');

  function buttons() {
    $('undo').disabled = !past.length;
    $('redo').disabled = !future.length;
    $('clear').disabled = !ink[page].length;
    $('pager').hidden = now.pages.length < 2;
    $('count').textContent = `${page + 1} of ${now.pages.length}`;
    $('prev').disabled = page === 0;
    $('next').disabled = page === now.pages.length - 1;
  }

  // ---------- Drawing ----------
  let view = { s: 0.5, x: 0, y: 0 };
  let W = 0;
  let H = 0;
  let dpr = 1;
  const GAP = 14;

  function resize() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    for (const c of [paper.canvas, inkPen.canvas]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
    }
  }
  /** Starts with the whole grid in sight, and clue text large enough to read where there is room. */
  function home() {
    const g = now.grid;
    const all = (W - 2 * GAP) / PAGE.width;
    const gridOnly = (W - 2 * GAP) / (g.originX + g.cols * g.cell + 30);
    view.s = W < 560 ? Math.max(all, Math.min(0.5, gridOnly)) : Math.min(all, Math.max(0.5, (H - 2 * GAP) / PAGE.height));
    view.x = (W - PAGE.width * view.s) / 2;
    if (PAGE.width * view.s > W) view.x = GAP;
    view.y = GAP;
    draw();
  }
  function settleView() {
    const hold = (at, size, room) => (size + 2 * GAP <= room ? (room - size) / 2 : Math.min(GAP, Math.max(room - size - GAP, at)));
    view.s = Math.max(0.2, Math.min(3, view.s));
    view.x = hold(view.x, PAGE.width * view.s, W);
    view.y = hold(view.y, PAGE.height * view.s, H);
  }
  function zoomAt(cx, cy, by) {
    const s = Math.max(0.2, Math.min(3, view.s * by));
    view.x = cx - ((cx - view.x) * s) / view.s;
    view.y = cy - ((cy - view.y) * s) / view.s;
    view.s = s;
    draw();
  }
  const toPage = (e, r) => ({ x: (e.clientX - r.left - view.x) / view.s, y: (e.clientY - r.top - view.y) / view.s });
  const useView = (c) => c.setTransform(dpr * view.s, 0, 0, dpr * view.s, dpr * view.x, dpr * view.y);

  function drawPaper() {
    const c = paper;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    useView(c);
    c.fillStyle = 'rgb(0 0 0 / .28)';
    c.fillRect(10, 12, PAGE.width, PAGE.height);
    c.fillStyle = '#fff';
    c.fillRect(0, 0, PAGE.width, PAGE.height);
    c.fontKerning = 'none';
    for (const i of now.pages[page].items) {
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
    if (page === 0) drawMarks(c);
  }

  /** The same marks as on the tablet: a corner triangle when wrong, a question mark when unsure. */
  function drawMarks(c) {
    const g = now.grid;
    if (focus >= 0) {
      const b = core.cellBox(g, focus);
      c.strokeStyle = '#ff5f80';
      c.lineWidth = 8;
      c.strokeRect(b.left + 3, b.top + 3, g.cell - 6, g.cell - 6);
    }
    if (!seen) return;
    seen.verdicts.forEach((v, i) => {
      const b = core.cellBox(g, i);
      if (v === 'wrong') {
        const side = g.cell * 0.26;
        c.fillStyle = '#000';
        c.beginPath();
        c.moveTo(b.right - 5 - side, b.top + 5);
        c.lineTo(b.right - 5, b.top + 5);
        c.lineTo(b.right - 5, b.top + 5 + side);
        c.fill();
      } else if (v === 'unsure') {
        c.fillStyle = '#000';
        c.font = fontOf(g.cell * 0.4, { bold: true });
        c.fillText('?', b.right - g.cell * 0.28, b.top + g.cell * 0.35);
      }
      const letter = seen.readings.get(i);
      if ($('show').checked && letter) {
        c.fillStyle = '#2b5fd0';
        c.font = fontOf(Math.max(20, g.cell * 0.25), { bold: true });
        c.fillText(letter, b.left + 6, b.bottom - 8);
      }
    });
  }

  const thick = (p) => 4.6 * (0.5 + p);
  function drawStroke(c, points, from = 0) {
    c.strokeStyle = c.fillStyle = '#0b0c10';
    c.lineCap = c.lineJoin = 'round';
    if (points.length === 1) {
      c.beginPath();
      c.arc(points[0].x, points[0].y, 3, 0, Math.PI * 2);
      c.fill();
      return;
    }
    for (let i = Math.max(1, from); i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      c.lineWidth = thick(((a.p ?? 0.5) + (b.p ?? 0.5)) / 2);
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
    }
  }
  function drawInk() {
    const c = inkPen;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    useView(c);
    for (const s of act?.kept ?? ink[page]) drawStroke(c, s.points);
    if (act?.stroke) drawStroke(c, act.stroke.points);
  }
  function draw() {
    if (!now || !W) return;
    settleView();
    drawPaper();
    drawInk();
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
    const reach = Math.max(12, 9 / view.s);
    const kept = act.kept.filter((s) => core.gapBetween(s.points, [at]) > reach);
    if (kept.length === act.kept.length) return;
    act.kept = kept;
    drawInk();
  }
  function point(e, r) {
    const at = toPage(e, r);
    at.p = e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : 0.5;
    return at;
  }
  function begin(e, r) {
    const own = { id: e.pointerId, type: e.pointerType };
    if (tool === 'eraser' || e.button === 5 || e.buttons & 32) {
      act = { ...own, kept: ink[page] };
      rub(toPage(e, r));
    } else {
      act = { ...own, stroke: { id: `u${count++}`, points: [point(e, r)] } };
      useView(inkPen);
      drawStroke(inkPen, act.stroke.points);
    }
  }
  /** Ends the stroke in progress, if there is one. */
  function finish(keep = true) {
    const done = act;
    act = null;
    if (!done) return;
    if (!keep) drawInk();
    else if (done.stroke) change([...ink[page], done.stroke], true);
    else if (done.kept.length !== ink[page].length) change(done.kept);
  }
  function forget(type, except) {
    for (const [id, d] of down) if (d.type === type && id !== except) down.delete(id);
  }
  /** Two fingers landing to zoom leave a dot first. A real stroke has gone somewhere. */
  const isStroke = ({ stroke }) => !stroke || stroke.points.some((p) => Math.hypot(p.x - stroke.points[0].x, p.y - stroke.points[0].y) * view.s > 14);

  function land(e) {
    const r = stage.getBoundingClientRect();
    const type = e.pointerType;
    try { stage.setPointerCapture(e.pointerId); } catch { /* already lifted */ }
    if (type === 'pen') {
      // There is one pen, so an older one that is still down is a lift we never heard about.
      hasPen = true;
      finish(act?.type !== 'touch');
      forget('pen', e.pointerId);
      for (const d of down.values()) d.resting = true;
      grip = null;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, type });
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
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, type, resting });
      if (resting) return;
      // Once a pen has been used, fingers only move the page, so a resting hand leaves no ink.
      if (hasPen || moving().length > 1) {
        if (act) finish(isStroke(act));
        grip = gripOf();
        return;
      }
      return begin(e, r);
    }
    finish();
    down.set(e.pointerId, { x: e.clientX, y: e.clientY, type });
    if (e.button === 0) begin(e, r);
    else grip = gripOf();
  }

  stage.addEventListener('pointerdown', (e) => {
    if (!now) return;
    e.preventDefault();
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
      drawStroke(inkPen, points, points.length - 1);
    }
  });
  function lift(e) {
    if (!down.delete(e.pointerId)) return;
    const pen = e.pointerType === 'pen';
    if (pen) penLeft = e.timeStamp;
    // A cancelled touch is usually a palm. A cancelled pen stroke was still written.
    if (act?.id === e.pointerId) finish(pen || e.type !== 'pointercancel');
    if (grip) grip = gripOf();
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(name, lift);
  // iPadOS can swallow quick pencil strokes while Scribble decides whether they are text, and it can take
  // two quick touches for a double tap. Claiming the touches asks it not to.
  for (const name of ['touchstart', 'touchmove']) stage.addEventListener(name, (e) => e.cancelable && e.preventDefault(), { passive: false });
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = stage.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) return zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY / 300));
    const unit = e.deltaMode === 1 ? 32 : 1;
    view.x -= e.deltaX * unit;
    view.y -= e.deltaY * unit;
    draw();
  }, { passive: false });

  // ---------- Check ----------
  function check() {
    finish();
    if (now.key === SHEET) return learn();
    const { cells } = core.assignStrokes(ink[0], now.grid, now.isBlock);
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
    seen = { verdicts: result.verdicts, readings, cells, guesses, said };
    focus = -1;
    if (page !== 0) {
      page = 0;
      buttons();
    }
    say(core.summarize(now.puzzle, result));
    cards();
    draw();
  }

  function learn() {
    const { cells } = core.assignStrokes(ink[0], now.grid, now.isBlock);
    if (!cells.size) return say('There is nothing to learn yet. Write a few letters first.', true);
    own.sheet = [...cells].map(([i, strokes]) => ({ letter: String.fromCharCode(65 + i), strokes: strokes.map(slim) }));
    store.set('letters', own);
    openLast().then(() => say(cells.size === 26 ? 'Learned all 26 of your letters. Tap Check to see the difference.' : `Learned ${cells.size} of your letters. You can add the rest any time.`));
  }
  const slim = (s) => ({ id: s.id, points: s.points.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })) });

  /** "5 Across, letter 2". The squares have no other name a solver would know. */
  function nameOf(cell) {
    const clue = now.puzzle.clues.find((c) => c.cells.includes(cell));
    if (!clue) return `Row ${Math.floor(cell / now.grid.cols) + 1}, column ${(cell % now.grid.cols) + 1}`;
    return `${clue.number} ${clue.dir === 'across' ? 'Across' : 'Down'}, letter ${clue.cells.indexOf(cell) + 1}`;
  }

  function cards() {
    const list = $('cards');
    list.replaceChildren();
    if (!seen) return;
    const order = seen.verdicts.map((v, i) => [v, i]).filter(([v]) => v === 'unsure' || v === 'wrong').sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] === 'unsure' ? -1 : 1));
    for (const [verdict, cell] of order) {
      const li = document.createElement('li');
      const see = document.createElement('button');
      see.className = 'see';
      see.setAttribute('aria-label', `Show ${nameOf(cell)} on the page`);
      see.append(picture(cell));
      see.onclick = () => lookAt(cell);
      const text = document.createElement('p');
      const b = document.createElement('b');
      b.textContent = nameOf(cell);
      const options = (seen.guesses.get(cell)?.candidates ?? []).slice(0, 3).map((c) => c.letter);
      const read = seen.readings.get(cell);
      const told = seen.said.has(cell);
      text.append(b, verdict === 'unsure' ? 'Not sure. Which is it?' : told ? `You wrote ${read}. It is not right.` : `Read as ${read}, which is wrong. Misread?`);
      li.append(see, text);
      if (!told) {
        const pick = document.createElement('div');
        pick.className = 'pick';
        for (const letter of verdict === 'wrong' ? options.filter((o) => o !== read).slice(0, 2) : options.slice(0, 2)) {
          const button = document.createElement('button');
          button.textContent = letter;
          button.setAttribute('aria-label', `I wrote ${letter}`);
          button.onclick = () => tell(cell, letter);
          pick.append(button);
        }
        const other = document.createElement('select');
        other.setAttribute('aria-label', 'I wrote another letter');
        other.add(new Option('Other', ''));
        for (let i = 0; i < 26; i++) other.add(new Option(String.fromCharCode(65 + i)));
        other.onchange = () => other.value && tell(cell, other.value);
        pick.append(other);
        li.append(pick);
      }
      list.append(li);
    }
  }

  /** What someone says they wrote counts, and teaches the reader for next time. */
  function tell(cell, letter) {
    const strokes = seen.cells.get(cell);
    confirmed.set(cell, { letter, key: core.inkKey(strokes) });
    own.fixes = [...own.fixes, { letter, strokes: strokes.map(slim) }].slice(-150);
    store.set('letters', own);
    // The ink may have changed since the last Check, and then this is simply a fresh one.
    check();
    about();
  }

  function picture(cell) {
    const c = document.createElement('canvas').getContext('2d');
    c.canvas.width = c.canvas.height = 144;
    const b = core.cellBox(now.grid, cell);
    const s = 144 / (now.grid.cell * 1.16);
    c.setTransform(s, 0, 0, s, -(b.left - now.grid.cell * 0.08) * s, -(b.top - now.grid.cell * 0.08) * s);
    for (const stroke of seen.cells.get(cell) ?? []) drawStroke(c, stroke.points);
    c.canvas.style.width = '100%';
    return c.canvas;
  }
  function lookAt(cell) {
    const b = core.cellBox(now.grid, cell);
    page = 0;
    focus = cell;
    const x = ((b.left + b.right) / 2) * view.s + view.x;
    const y = ((b.top + b.bottom) / 2) * view.s + view.y;
    if (x < 30 || x > W - 30) view.x += W / 2 - x;
    if (y < 30 || y > H - 30) view.y += H / 2 - y;
    buttons();
    draw();
  }

  // ---------- Buttons ----------
  function pick(name) {
    tool = name;
    $('pen').setAttribute('aria-pressed', name === 'pen');
    $('eraser').setAttribute('aria-pressed', name === 'eraser');
    stage.classList.toggle('erase', name === 'eraser');
  }
  function turn(by) {
    finish();
    page = Math.max(0, Math.min(now.pages.length - 1, page + by));
    view.y = GAP;
    buttons();
    draw();
  }
  const bytesOf = (key) => opened.get(key) ?? core.base64Decode((PUZZLES.find((p) => p.key === key) ?? PUZZLES[1]).file);
  const openKey = (key) => openPuzzle(key, bytesOf(key));
  const openLast = () => openKey(lastPuzzle ?? 'nine');
  async function openFile(file) {
    if (!file) return;
    if (file.size > core.MAX_FILE_BYTES) return say('This file is larger than 5 MB, which no crossword is.', true);
    await openPuzzle(`file:${file.name}`, new Uint8Array(await file.arrayBuffer()), file.name);
  }

  for (const p of PUZZLES) $('puzzle').add(new Option(p.name, p.key));
  $('puzzle').onchange = () => openKey($('puzzle').value);
  $('squares').onchange = () => { store.set('squares', $('squares').value); openKey(now.key); };
  $('file').onchange = () => { openFile($('file').files[0]); $('file').value = ''; };
  $('pen').onclick = () => pick('pen');
  $('eraser').onclick = () => pick('eraser');
  $('undo').onclick = undo;
  $('redo').onclick = redo;
  $('clear').onclick = () => { seen = null; focus = -1; cards(); change([]); draw(); say('Cleared. Undo brings your writing back.'); };
  $('in').onclick = () => zoomAt(W / 2, H / 2, 1.3);
  $('out').onclick = () => zoomAt(W / 2, H / 2, 1 / 1.3);
  $('prev').onclick = () => turn(-1);
  $('next').onclick = () => turn(1);
  $('check').onclick = () => now && check();
  $('show').onchange = () => { store.set('show', $('show').checked); draw(); };
  $('teach').onclick = () => (now.key === SHEET ? openLast() : openPuzzle(SHEET));
  $('forget').onclick = () => { own = { sheet: [], fixes: [] }; store.set('letters', own); about(); say('Your letters are forgotten.'); };
  stage.addEventListener('dragover', (e) => { e.preventDefault(); stage.classList.add('drop'); });
  stage.addEventListener('dragleave', () => stage.classList.remove('drop'));
  stage.addEventListener('drop', (e) => { e.preventDefault(); stage.classList.remove('drop'); openFile(e.dataTransfer.files[0]); });
  addEventListener('keydown', (e) => {
    if (!now || e.target.closest?.('select,input')) return;
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if ((e.ctrlKey || e.metaKey) && key === 'y') { e.preventDefault(); redo(); }
    else if (e.target === stage && key.startsWith('arrow')) {
      e.preventDefault();
      view.y += { arrowup: 80, arrowdown: -80 }[key] ?? 0;
      view.x += { arrowleft: 80, arrowright: -80 }[key] ?? 0;
      draw();
    }
  });

  $('show').checked = store.get('show') ?? false;
  $('squares').value = store.get('squares') === 'large-grid' ? 'large-grid' : 'auto';
  let first = true;
  const sizes = new ResizeObserver(() => {
    const fresh = !W;
    resize();
    if (first) {
      first = false;
      const saved = store.get('puzzle');
      openKey(PUZZLES.some((p) => p.key === saved) ? saved : W < 560 ? 'five' : 'nine');
    } else if (fresh) home();
    else draw();
  });
  sizes.observe(stage);
}
