// A stylised Silverstone (Grand Prix layout, run clockwise) on a 1000 x 620 stage.
// Points are traced in racing order from the start/finish line on the Hamilton Straight.
// Named points are the corners where overtakes can happen.

export const STAGE_W = 1000;
export const STAGE_H = 620;

const POINTS = [
  [640, 560, 'START'],
  [520, 563],
  [395, 556, 'Abbey'],
  [325, 528, 'Farm'],
  [272, 474, 'Village'],
  [222, 470],
  [172, 512, 'The Loop'],
  [128, 480],
  [138, 425, 'Aintree'],
  [168, 340],
  [200, 252],
  [226, 196, 'Brooklands'],
  [205, 160],
  [160, 152, 'Luffield'],
  [140, 116],
  [172, 84],
  [245, 78, 'Woodcote'],
  [385, 72],
  [515, 60, 'Copse'],
  [580, 88, 'Maggotts'],
  [622, 66, 'Becketts'],
  [664, 104, 'Becketts II'],
  [708, 92, 'Chapel'],
  [805, 140],
  [892, 206, 'Stowe'],
  [910, 290],
  [888, 368, 'Vale'],
  [846, 408, 'Club'],
  [826, 466],
  [786, 528, 'Club II'],
  [722, 556],
];

/** Closed Catmull-Rom spline through the points, as an SVG path string. */
function splinePath(pts, upto = pts.length) {
  const n = pts.length;
  const P = i => pts[((i % n) + n) % n];
  let d = `M${P(0)[0]},${P(0)[1]}`;
  for (let i = 0; i < upto; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0]},${p2[1]}`;
  }
  return d + (upto === n ? ' Z' : '');
}

/** Measures the path in the browser and returns the track model used by the race. */
export function buildTrack() {
  const d = splinePath(POINTS);
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden';
  document.body.appendChild(svg);
  const path = document.createElementNS(ns, 'path');
  svg.appendChild(path);
  path.setAttribute('d', d);
  const length = path.getTotalLength();
  const corners = [];
  POINTS.forEach((p, i) => {
    if (!p[2] || p[2] === 'START') return;
    path.setAttribute('d', splinePath(POINTS, i));
    corners.push({ name: p[2], dist: path.getTotalLength(), x: p[0], y: p[1], n: corners.length + 1 });
  });
  svg.remove();
  return { d, length, corners, start: { x: POINTS[0][0], y: POINTS[0][1] } };
}
