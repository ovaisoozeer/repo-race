import { seeded } from './race.js';

// A made-up team for the demo race. No network needed.
const CAST = ['Sakura', 'Kenji', 'Hana', 'Ryu', 'Yumi', 'Daichi', 'Mei', 'Taro'];
const MSGS = ['Fix flaky test', 'Add turbo mode', 'Refactor engine', 'Update docs', 'Tune suspension',
  'Bump deps', 'Fix typo', 'Faster pit stops', 'Add telemetry', 'Remove dead code', 'Handle rain', 'Polish UI'];

export function demoCommits() {
  const rand = seeded('demo/manga-gp');
  const commits = [];
  let t = Date.parse('2024-01-01T09:00:00Z');
  const joined = [];
  for (let i = 0; i < 90; i++) {
    // A new rival joins every few commits until the whole cast is on the team.
    if (joined.length < CAST.length && (i === 0 || i % 6 === 0)) joined.push(CAST[joined.length]);
    const who = joined[Math.floor(Math.pow(rand(), 0.8) * joined.length)];
    t += 3600e3 * (1 + rand() * 30);
    commits.push({
      sha: Math.floor(rand() * 0xfffffff).toString(16).padStart(7, '0') + 'demo',
      message: MSGS[Math.floor(rand() * MSGS.length)],
      date: new Date(t).toISOString(),
      author: { id: 'demo:' + who, name: who, avatar: null, bot: false },
    });
  }
  return commits;
}
