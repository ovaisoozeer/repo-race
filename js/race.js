// Pure race logic: no DOM, no network. Safe to import from Node for tests.

/**
 * Build the race from commits in history order (oldest first).
 * Each commit: { author: { id, name, avatar }, date: ISO string, sha, message }
 *
 * Rules:
 *  - Grid is the reverse order of first-commit date: the earliest contributor starts
 *    at the back, the most recent newcomer starts on pole.
 *  - Walking the history, whenever the commit author differs from the previous
 *    commit's author, that author overtakes the car directly in front of them,
 *    unless they are already on pole (no change).
 */
export function buildRace(commits) {
  const drivers = new Map();
  commits.forEach((c, i) => {
    const a = c.author;
    let d = drivers.get(a.id);
    if (!d) {
      d = { id: a.id, name: a.name, avatar: a.avatar, firstDate: c.date, firstIndex: i, commits: 0 };
      drivers.set(a.id, d);
    }
    d.commits++;
    if (!d.avatar && a.avatar) d.avatar = a.avatar;
  });

  // Most recent first commit -> pole. Ties broken by history order (later in history -> further forward).
  const grid = [...drivers.values()]
    .sort((x, y) => {
      const dt = Date.parse(y.firstDate) - Date.parse(x.firstDate);
      return dt !== 0 && !Number.isNaN(dt) ? dt : y.firstIndex - x.firstIndex;
    })
    .map(d => d.id);

  const order = grid.slice();
  const events = [];
  let prev = null;
  commits.forEach((c, i) => {
    const id = c.author.id;
    if (prev !== null && id !== prev) {
      const pos = order.indexOf(id);
      if (pos > 0) {
        const overtaken = order[pos - 1];
        order[pos - 1] = id;
        order[pos] = overtaken;
        events.push({
          commitIndex: i,
          sha: c.sha,
          message: c.message,
          date: c.date,
          overtaker: id,
          overtaken,
          toPos: pos, // 0-based new position of the overtaker
          order: order.slice(),
        });
      }
    }
    prev = id;
  });

  return { drivers, grid, events, final: order.slice() };
}

/**
 * Place every overtake on the track. The pack moves as a train: the leader is at
 * distance D, the car in position p is at D - gap * p. Each overtake happens at the
 * next corner the overtaking car reaches after the previous overtake (plus a little
 * breathing room), so every corner is a potential overtaking spot and the race lasts
 * as many laps as needed.
 *
 * track: { length, corners: [{ name, dist }] } with corners sorted by dist.
 * Returns events augmented with { corner, cornerIndex, lap, at } where `at` is the
 * leader distance when the move completes, plus `finishAt`, the leader distance at
 * the chequered flag, and `laps`.
 */
export function schedule(race, track, gap, minSpacing) {
  const { length: L, corners } = track;
  let D = 0; // leader distance at the previous event
  const out = [];
  for (const ev of race.events) {
    const p = ev.toPos + 1; // overtaker's position just before the move
    const carPos = D - gap * p + minSpacing;
    // Smallest corner occurrence (lap * L + corner.dist) >= carPos.
    let best = null;
    const baseLap = Math.floor(carPos / L);
    for (let lap = baseLap; lap <= baseLap + 1 && !best; lap++) {
      for (let ci = 0; ci < corners.length; ci++) {
        const t = lap * L + corners[ci].dist;
        if (t >= carPos) { best = { t, ci }; break; }
      }
    }
    const at = Math.max(best.t + gap * p, D + minSpacing * 0.25);
    D = at;
    out.push({
      ...ev,
      cornerIndex: best.ci,
      corner: corners[best.ci].name,
      lap: Math.max(1, Math.floor(at / L) + 1),
      at,
    });
  }
  // Finish when the leader next crosses the line after the last move (at least one lap).
  const finishAt = Math.max(L, Math.ceil((D + minSpacing) / L) * L);
  return { events: out, finishAt, laps: Math.round(finishAt / L) };
}

/** Normalise a GitHub REST commit object into the shape buildRace expects. */
export function fromGitHubCommit(c) {
  const login = c.author && c.author.login;
  const name = (c.commit && c.commit.author && c.commit.author.name) || login || 'unknown';
  const email = (c.commit && c.commit.author && c.commit.author.email) || '';
  return {
    sha: c.sha,
    message: ((c.commit && c.commit.message) || '').split('\n')[0],
    date: (c.commit && c.commit.author && c.commit.author.date) || (c.commit && c.commit.committer && c.commit.committer.date),
    author: {
      id: login ? 'gh:' + login.toLowerCase() : 'n:' + (email || name).toLowerCase(),
      name: login || name,
      avatar: (c.author && c.author.avatar_url) || null,
      bot: /\[bot\]$/i.test(login || name) || (c.author && c.author.type === 'Bot'),
    },
  };
}

/** Deterministic pseudo-random generator so a given repo always gets the same banter. */
export function seeded(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
