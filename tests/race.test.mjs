import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRace, schedule } from '../js/race.js';

const c = (id, date, sha = id + date) => ({ sha, message: 'm', date, author: { id, name: id, avatar: null } });

test('grid is reverse order of first commit: earliest contributor starts at the back', () => {
  const r = buildRace([
    c('ada', '2020-01-01'),
    c('bob', '2020-02-01'),
    c('cy', '2020-03-01'),
  ]);
  assert.deepEqual(r.grid, ['cy', 'bob', 'ada']);
});

test('a different author overtakes the car directly in front', () => {
  // grid: cy, bob, ada. Commits after the grid is formed alternate authors.
  const r = buildRace([
    c('ada', '2020-01-01'),
    c('bob', '2020-02-01'), // bob P2 -> P1 (passes cy? no: cy is on pole) -> bob overtakes cy
    c('cy', '2020-03-01'),  // cy now P2, overtakes bob
    c('cy', '2020-03-02'),  // same author: no change
    c('ada', '2020-03-03'), // ada P3 overtakes bob
  ]);
  assert.deepEqual(r.events.map(e => [e.overtaker, e.overtaken]), [
    ['bob', 'cy'],
    ['cy', 'bob'],
    ['ada', 'bob'],
  ]);
  assert.deepEqual(r.final, ['cy', 'ada', 'bob']);
});

test('pole sitter changing author causes no change', () => {
  const r = buildRace([
    c('ada', '2020-01-01'),
    c('bob', '2020-02-01'), // grid bob, ada. bob already on pole -> no event
  ]);
  assert.equal(r.events.length, 0);
  assert.deepEqual(r.final, ['bob', 'ada']);
});

test('the first commit never triggers an overtake', () => {
  const r = buildRace([c('ada', '2020-01-01')]);
  assert.equal(r.events.length, 0);
});

test('schedule puts each move at a corner, monotonically, and laps cover all moves', () => {
  const commits = [];
  const ids = ['a', 'b', 'c', 'd', 'e'];
  ids.forEach((id, i) => commits.push(c(id, `2020-01-0${i + 1}`)));
  for (let i = 0; i < 60; i++) commits.push(c(ids[(i * 3) % 5], `2021-01-01T00:${String(i).padStart(2, '0')}`));
  const race = buildRace(commits);
  const track = { length: 1000, corners: [{ name: 'A', dist: 100 }, { name: 'B', dist: 400 }, { name: 'C', dist: 800 }] };
  const s = schedule(race, track, 20, 50);
  assert.equal(s.events.length, race.events.length);
  let last = 0;
  for (const e of s.events) {
    assert.ok(e.at > last);
    last = e.at;
    const carDist = e.at - 20 * (e.toPos + 1);
    const mod = ((carDist % 1000) + 1000) % 1000;
    assert.ok(track.corners.some(k => Math.abs(k.dist - mod) < 1e-6), 'move happens at a corner');
  }
  assert.ok(s.finishAt >= last);
  assert.equal(s.laps, s.finishAt / 1000);
});
