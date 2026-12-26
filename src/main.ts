import { beside } from './aside.ts';
import { drawForm, drawLook } from './dial.ts';
import { draw } from './draw.ts';
import { Grid } from './grid.ts';
import { Flow } from './layout.ts';
import { Dresser } from './look.ts';
import { fades, fading as choose } from './magic.ts';
import { Pad } from './pad.ts';
import { Dye } from './palette.ts';
import { arrival, key, Score, Sound } from './sound.ts';
import { Spring } from './spring.ts';
import { Manner } from './style.ts';
import { Text } from './text.ts';
import type { Rect, Scene } from './types.ts';

const find = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canvas = find<HTMLCanvasElement>('#art'), ctx = canvas.getContext('2d')!;
const field = find<HTMLTextAreaElement>('textarea');
const save = find<HTMLButtonElement>('#save'), dice = find<HTMLButtonElement>('#dice'), hush = find<HTMLButtonElement>('#sound');
const still = matchMedia('(prefers-reduced-motion: reduce)'), touch = matchMedia('(pointer: coarse)');

// ---- state, kept in the address so that a link brings the same piece back
const PROMPT = 'write here';
function linked() {
  const saved = new URLSearchParams(location.hash.slice(1));
  const point = (name: string, x: number, y: number): [number, number] => {
    const p = (saved.get(name) ?? '').split(',').map(Number);
    return p.length === 2 && p.every(Number.isFinite) ? [p[0], p[1]] : [x, y];
  };
  // Never half an emoji.
  return { written: (saved.get('t') ?? PROMPT).slice(0, field.maxLength).replace(/[\uD800-\uDBFF]$/, ''), f: point('f', -.2, .3), c: point('c', .32, .32) };
}
const start = linked();
const form = new Pad(find('#form'), start.f, change), colour = new Pad(find('#look'), start.c, change);
const text = new Text();
/** Puts a text in the field and on the piece. */
function write(value: string): void {
  if (field.value !== value) field.value = value; // left alone while an accent is being composed
  text.set(value);
  save.disabled = !text.settled.length;
}
write(start.written);
/** Nobody has written yet: the whole text is selected, so the first key takes its place. */
let untouched = start.written === PROMPT;
// Another link opened in the same tab, or the way back to this one.
addEventListener('hashchange', () => {
  const { written, f, c } = linked();
  write(written); form.go(...f); colour.go(...c);
});
const flow = new Flow(), manner = new Manner(), dresser = new Dresser(), dye = new Dye(), grid = new Grid();
let fading: ReadonlySet<number> = new Set();

let saving = 0;
function change(): void {
  clearTimeout(saving);
  saving = window.setTimeout(() => {
    const at = (p: Pad) => [p.x, p.y].map(s => s.target.toFixed(3)).join();
    history.replaceState(null, '', `#${new URLSearchParams({ t: field.value, f: at(form), c: at(colour) })}`);
  }, 300);
  wake();
}

// ---- caret: a bar in the gap between two letters, only while writing
const caret = { x: new Spring(0, 40), y: new Spring(0, 40), h: new Spring(0, 40), since: -1e9 };
const WRITING = 1400, FADE = 350;
const touchCaret = () => { caret.since = performance.now(); wake(); };

/** Where the caret goes, in block units, for a position in the field. */
function caretAt(scene: Scene, position: number): { x: number; y: number; h: number } | null {
  const before = text.settled.findLast(l => l.end <= position), after = text.settled.find(l => l.start >= position);
  const last = before && scene.cells.findLast(c => c.id === before.id && c.w > .004), first = after && scene.cells.find(c => c.id === after.id && c.w > .004);
  if (last?.hole) return { x: last.hole.x - scene.gap / 2, y: last.hole.y, h: last.hole.h };
  if (last) return { x: last.x + last.w + scene.gap / 2, y: last.y, h: last.h };
  return first ? { x: first.x - scene.gap / 2, y: first.y, h: first.h } : null;
}

// ---- frame
let width = 0, stage: Rect = { x: 0, y: 0, w: 0, h: 0 }, block: Rect = stage, scene: Scene | null = null;

function measure(): void {
  const scale = Math.min(2, devicePixelRatio || 1), size = [innerWidth, innerHeight].map(v => Math.round(v * scale));
  if (!size[0] || !size[1]) return;
  width = innerWidth;
  // The style sheet knows where the piece goes.
  const r = field.getBoundingClientRect(), pad = getComputedStyle(field), [top, side] = [pad.paddingTop, pad.paddingLeft].map(parseFloat);
  stage = { x: r.x + side, y: r.y + top, w: r.width - 2 * side, h: r.height - top };
  drawForm(find('#form canvas')); drawLook(find('#look canvas'));
  form.fit(); colour.fit();
  // A canvas that changes size goes blank, so it is painted again before anyone sees it.
  if (canvas.width !== size[0] || canvas.height !== size[1]) { [canvas.width, canvas.height] = size; if (scene) paint(performance.now()); }
  wake();
}

function paint(now: number): void {
  const palette = dye.now, look = dresser.now, scale = canvas.width / width;
  scene = { ...beside(grid.lay(flow.scene(text.letters, look.compose, grid.line)), grid.fit(look.aside)), fading };
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const w = scene.height > 0 ? Math.min(stage.w, stage.h / scene.height) : 0, h = w * scene.height;
  block = { x: stage.x + (stage.w - w) / 2, y: stage.y + (stage.h - h) / 2, w, h };
  if (w > 0) draw(ctx, scene, { x: block.x * scale, y: block.y * scale, w: w * scale, h: h * scale }, manner, palette, look);
  paintCaret(now, scale, palette.accent);
}

function paintCaret(now: number, scale: number, colour: string): void {
  const empty = !text.settled.length, age = now - caret.since;
  if (!scene || !empty && (document.activeElement !== field || age > WRITING)) return;
  const to = caretAt(scene, field.selectionEnd);
  const at = empty || !to ? { x: stage.x + stage.w / 2, y: stage.y + stage.h * .15, h: stage.h * .7 }
    : { x: block.x + to.x * block.w, y: block.y + to.y * block.w, h: to.h * block.w };
  const fresh = caret.h.value === 0;
  for (const k of ['x', 'y', 'h'] as const) { caret[k].target = at[k]; if (fresh || still.matches) caret[k].settle(); }
  const wide = Math.max(3, Math.min(8, stage.w * .005));
  ctx.globalAlpha = empty ? (still.matches ? 1 : .55 + .45 * Math.cos(now / 380)) : Math.min(1, (WRITING - age) / FADE);
  ctx.fillStyle = colour;
  ctx.fillRect((caret.x.value - wide / 2) * scale, caret.y.value * scale, wide * scale, caret.h.value * scale);
  ctx.globalAlpha = 1;
}

// ---- export: the letters alone, on nothing
const LONGEST = 4096;
function download(): void {
  if (!scene || !text.settled.length) return;
  const w = Math.round(Math.min(LONGEST, LONGEST / scene.height)), h = Math.round(w * scene.height);
  const sheet = Object.assign(document.createElement('canvas'), { width: w, height: h });
  draw(sheet.getContext('2d')!, scene, { x: 0, y: 0, w, h }, manner, dye.now, dresser.now);
  sheet.toBlob(async blob => {
    if (!blob) return;
    const name = `${field.value.trim().replace(/[\\/:*?"<>|\s]+/g, '-') || 'glyph'}.png`, file = new File([blob], name, { type: 'image/png' });
    if (touch.matches && navigator.canShare?.({ files: [file] })) {
      try { return await navigator.share({ files: [file] }); } catch (e) { if ((e as Error).name === 'AbortError') return; } // closed by the person; anything else: a file
    }
    const url = URL.createObjectURL(file);
    Object.assign(document.createElement('a'), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  });
}
save.addEventListener('click', e => { download(); back(e); });
/** After a click with the mouse, keep writing. */
const back = (e: MouseEvent) => { if (e.detail && !touch.matches) field.focus(); };

// ---- dice: somewhere clearly else on both dials
const PIPS = [[], [[11, 11]], [[7.3, 7.3], [14.7, 14.7]]];
PIPS[3] = [...PIPS[1], ...PIPS[2]]; PIPS[4] = [...PIPS[2], [14.7, 7.3], [7.3, 14.7]]; PIPS[5] = [...PIPS[1], ...PIPS[4]]; PIPS[6] = [...PIPS[4], [7.3, 11], [14.7, 11]];
let face = 5;
const showFace = () => { dice.querySelector('g')!.innerHTML = PIPS[face].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.25"/>`).join(''); };
showFace();
dice.addEventListener('click', e => {
  face = 1 + (face + Math.floor(Math.random() * 5)) % 6; // never the same face twice
  showFace();
  for (const pad of [form, colour]) {
    let x = 0, y = 0;
    do { const a = Math.random() * 2 * Math.PI, r = Math.sqrt(Math.random()); x = r * Math.cos(a); y = r * Math.sin(a); } while (Math.hypot(x - pad.x.target, y - pad.y.target) < .5);
    pad.go(x, y);
  }
  back(e);
});

// ---- sound, on unless it was turned off here before
const kept = { get: () => { try { return localStorage.getItem('sound'); } catch { return null; } }, set: (v: string) => { try { localStorage.setItem('sound', v); } catch { /* private window */ } } };
const sound = new Sound(kept.get() !== 'off'), score = new Score();
const showSound = () => hush.setAttribute('aria-pressed', `${sound.audible}`);
showSound();
hush.addEventListener('click', e => {
  sound.audible = !sound.audible;
  kept.set(sound.audible ? 'on' : 'off');
  showSound();
  back(e);
});

const entrance = () => arrival(text.lasting.filter(l => l.ch !== ' ').length);

/** Puts the piece at rest on its grid and picks the letters that fade in it. */
function settle(dt: number, quiet: boolean): boolean {
  const { compose, aside, fade } = dresser.now, moving = grid.step(line => flow.rest(text.lasting, compose, line), manner.style, aside, dt, quiet);
  fading = fade > 0 ? choose(grid.cells, fading) : new Set();
  return moving;
}

let running = false, opening = true, last = 0, nap = 0;
function wake(): void {
  if (running) return;
  running = true;
  clearTimeout(nap);
  last = performance.now();
  requestAnimationFrame(tick);
}
function tick(now: number): void {
  // A long pause (hidden tab, slow device) must not turn into a leap.
  const dt = Math.min(.032, Math.max(0, now - last) / 1000), quiet = still.matches;
  last = now;
  const moving = [form.step(dt, quiet), colour.step(dt, quiet), text.step(dt, quiet), dresser.step(colour.x.value, colour.y.value, dt, quiet, { fades: fades(text.lasting), sunny: flow.sunny, fading: fading.size > 0, count: text.lasting.filter(l => l.ch !== ' ').length }), dye.step(colour.x.value, colour.y.value, dt, quiet),
    manner.step(text.letters, form.x.value, form.y.value, dt, quiet), flow.step(text.letters, dresser.now.compose, dt, quiet), settle(dt, quiet), ...[caret.x, caret.y, caret.h].map(s => s.step(dt))].some(Boolean);
  paint(now);
  if (opening) { opening = false; if (!quiet) sound.open(entrance()); }
  const heard = score.step([form.x.value, form.y.value], [colour.x.value, colour.y.value], scene!.marks, dt);
  sound.play(heard.bubbles, moving ? heard.air : 0);
  // The caret breathes on an empty page, and otherwise only moves when it fades. Until then there is nothing to draw.
  const left = WRITING - (now - caret.since), breathes = !text.settled.length && !quiet;
  if (moving || manner.awake || breathes || left > 0 && left <= FADE) return void requestAnimationFrame(tick);
  running = false;
  if (left > 0) nap = window.setTimeout(wake, left - FADE);
}

// ---- writing
field.addEventListener('input', () => {
  const { value, selectionEnd: at } = field, plain = value.replace(/[\r\n\t]/g, ' '), was = text.lasting.length;
  write(plain);
  if (plain !== value) field.setSelectionRange(at, at);
  sound.play([key(text.lasting.length >= was, at / field.maxLength)]);
  untouched = false;
  touchCaret();
  change();
});
field.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  if (touch.matches) field.blur();
});
field.addEventListener('blur', wake);
document.addEventListener('selectionchange', () => { if (document.activeElement === field) touchCaret(); });
// A click puts the caret beside the nearest letter, not where the unseen text happens to be.
field.addEventListener('click', e => {
  if (untouched) return void setTimeout(() => field.select()); // Chrome drops the selection just after a click on it
  if (!scene || field.selectionStart !== field.selectionEnd) return;
  const x = (e.clientX - block.x) / block.w, y = (e.clientY - block.y) / block.w;
  let best = Infinity, at = field.value.length;
  for (const l of text.settled) for (const c of scene.cells) {
    if (c.id !== l.id) continue;
    const dy = Math.max(c.y - y, y - c.y - c.h, 0) * 3;
    for (const [edge, position] of [[c.x, l.start], [c.x + c.w, l.end]]) {
      const d = Math.abs(edge - x) + dy;
      if (d < best) { best = d; at = position; }
    }
  }
  field.setSelectionRange(at, at);
  touchCaret();
});
// When the page could not be heard as it opened, the letters come in again with the first click on the piece. After anything else it is late.
for (const e of ['pointerdown', 'keydown']) addEventListener(e, ({ target }) => {
  if (e === 'keydown' || target !== field) sound.blocked = false;
}, { capture: true });
field.addEventListener('click', () => {
  if (!sound.blocked) return;
  text.set(''); text.set(field.value);
  sound.open(entrance());
  sound.blocked = false;
  wake();
});
// Typing works wherever the focus is.
addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (!e.repeat) download();
  }
  if (e.target === field || e.target instanceof HTMLButtonElement && e.key === ' ' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Dead') field.focus();
});

new ResizeObserver(measure).observe(document.documentElement);
addEventListener('resize', measure);
// The window goes to a screen with other pixels.
const watch = () => matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => { measure(); watch(); }, { once: true });
watch();
// The browser took a canvas away and gives it back blank.
for (const c of document.querySelectorAll('canvas')) c.addEventListener('contextrestored', () => { c.width = 0; measure(); });
measure();
if (!touch.matches) { field.focus(); field.setSelectionRange(untouched ? 0 : field.value.length, field.value.length); }
