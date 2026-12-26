import test from 'node:test';
import assert from 'node:assert/strict';
import { Score, arrival, key, note } from '../src/sound.ts';

const dots = (n, r) => Array.from({ length: n }, (_, i) => ({ x: (i + .5) / n, y: 0, r, t: 0 }));
/** Moves both dots along a line of that length in a second. */
function sweep(score, long, fps, marks = []) {
  const heard = [];
  for (let i = 0; i <= fps; i++) { const p = [i / fps * long - long / 2, 0]; heard.push(score.step(p, p, marks, 1 / fps)); }
  return heard;
}

test('nothing moves, nothing sounds, not even when the page opens with motifs', () => {
  const score = new Score();
  for (let i = 0; i < 60; i++) assert.deepEqual(score.step([.3, .2], [0, 0], dots(4, .1), 1 / 60), { bubbles: [], air: 0 });
});

test('the same way sounds the same at any frame rate', () => {
  const count = fps => sweep(new Score(), 1.6, fps).flatMap(h => h.bubbles).length;
  assert.equal(count(60), count(120));
  assert.ok(Math.abs(count(60) - count(30)) <= 1);
  assert.ok(count(60) >= 20 && count(60) <= 24, `${count(60)}`);
});

test('a leap is one bubble for each dial, not a burst', () => {
  const score = new Score();
  score.step([-1, 0], [-1, 0], [], 1 / 60);
  assert.equal(score.step([1, 0], [1, 0], [], 1 / 60).bubbles.length, 2);
});

test('the motifs sound once when they open and once when they close', () => {
  const score = new Score(), still = r => score.step([0, 0], [0, 0], dots(30, r), 1 / 60).bubbles.length;
  assert.deepEqual([0, .005, .03, .06, .015, .03, .004, 0].map(still), [0, 0, 10, 0, 0, 0, 1, 0]);
});

test('the opening is over with the movement, however long the text', () => {
  assert.deepEqual(arrival(0), []);
  for (let n = 1; n <= 40; n++) assert.ok(arrival(n).at(-1).after < .5 && arrival(n).length <= 10);
});

test('everything is soft and low, and the air stays between nothing and a gust', () => {
  const score = new Score(), heard = [...sweep(score, 2, 60), ...sweep(score, 2, 5, dots(1, .2))], all = [...heard.flatMap(h => h.bubbles), key(true, 0), key(true, 1), key(false, 1), ...arrival(5), ...arrival(40)];
  for (const b of all) assert.ok(b.pitch > 90 && b.pitch < 800 && b.gain > 0 && b.gain <= .16 && Math.abs(b.pan) <= 1, JSON.stringify(b));
  for (const { air } of heard) assert.ok(air >= 0 && air <= 1);
  assert.equal(note(5), 2 * note(0));
});
