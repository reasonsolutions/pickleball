// run: node rules.test.mjs — checks who serves, from where, and who scores, using the rules code in index.html
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('index.html', import.meta.url), 'utf8');
const cut = src.slice(src.indexOf('function afterRally('), src.indexOf('const doubles = ()'));
const { afterRally, laneFor } = new Function(cut + 'return { afterRally, laneFor };')();
function play(winners, dbl) { // returns the call before each serve: score, server number, starting server?, serving from the right?
  let s = { serving: 0, num: dbl ? 2 : 1, firstServes: true }; const score = [0, 0], log = [];
  const note = () => log.push(`${score[s.serving]}-${score[1 - s.serving]}-${s.num} T${s.serving} ${s.firstServes ? 'first' : 'partner'} ${laneFor(1, s.firstServes, score[s.serving]) === 1 ? 'R' : 'L'}`);
  note();
  for (const w of winners) { const { point, ...n } = afterRally(s, score, w, dbl); if (point) score[w]++; s = n; note(); }
  return log;
}
assert.deepEqual(play([0, 1, 1, 0, 0, 1, 0, 0], true), [
  '0-0-2 T0 first R',   // the game starts on server 2
  '1-0-2 T0 first L',   // point: same server, other side
  '0-1-1 T1 first R',   // side out after one server
  '1-1-1 T1 first L',
  '1-1-2 T1 partner R', // partner serves next, no point, nobody moves
  '1-1-1 T0 partner R', // side out on an odd score: the partner is on the right and serves first
  '1-1-2 T0 first L',
  '2-1-2 T0 first R',
  '3-1-2 T0 first L',
]);
assert.deepEqual(play([0, 1, 1, 0], false), ['0-0-1 T0 first R', '1-0-1 T0 first L', '0-1-1 T1 first R', '1-1-1 T1 first L', '1-1-1 T0 first L']);
console.log('rules ok');
