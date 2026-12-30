// Draws the contribution snake for the profile README, in the sky and sea colours of the profile photo.
// No dependencies. .github/workflows/activity.yml runs it once a day.
//   node scripts/activity.mjs <output folder>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const LOGIN = process.env.LOGIN || "jffrycharles";
const OUT = process.argv[2] || "dist";
const WEEKS = 26;
const SEA = "#10293c", LINE = "#24465f", SOFT = "#a3c3db", DIM = "#7ba3bf";
const LEVELS = ["#1a3a50", "#2b5a7d", "#4583b6", "#7fb6e6", "#bfdff8"];
const font = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "glyphs.json"), "utf8"));

async function weeksOfActivity() {
  if (process.env.DATA) return JSON.parse(readFileSync(process.env.DATA, "utf8"));
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{
    weeks{contributionDays{date weekday contributionCount}}}}}}`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { authorization: `bearer ${process.env.GITHUB_TOKEN}`, "content-type": "application/json" },
    body: JSON.stringify({ query, variables: { login: LOGIN } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json));
  return json.data.user.contributionsCollection.contributionCalendar.weeks.map((w) =>
    w.contributionDays.map((d) => ({ date: d.date, row: d.weekday, count: d.contributionCount })));
}

// Shortest route to the nearest day with activity, without crossing the snake's own body.
function planRoute(grid, length) {
  const id = (c, r) => c * 7 + r;
  const open = (c, r) => c >= 0 && c < grid.length && r >= 0 && r < 7 && grid[c][r];
  const food = new Set();
  grid.forEach((col, c) => col.forEach((d, r) => d && d.count && food.add(id(c, r))));
  const path = [[0, 0]];
  const eatenAt = new Map();
  const step = (goal) => {
    const [hc, hr] = path[path.length - 1];
    for (const avoidBody of [true, false]) {
      const body = new Set(avoidBody ? path.slice(-length).map(([c, r]) => id(c, r)) : []);
      const from = new Map([[id(hc, hr), null]]);
      const queue = [[hc, hr]];
      while (queue.length) {
        const [c, r] = queue.shift();
        if (goal(c, r) && !(c === hc && r === hr)) {
          const leg = [];
          for (let k = id(c, r); from.get(k) !== null; k = from.get(k)) leg.unshift([Math.floor(k / 7), k % 7]);
          return leg;
        }
        for (const [dc, dr] of [[1, 0], [0, 1], [0, -1], [-1, 0]]) {
          const k = id(c + dc, r + dr);
          if (open(c + dc, r + dr) && !from.has(k) && !body.has(k)) {
            from.set(k, id(c, r));
            queue.push([c + dc, r + dr]);
          }
        }
      }
    }
    return [];
  };
  const walk = (leg) => leg.forEach(([c, r]) => {
    path.push([c, r]);
    if (food.delete(id(c, r))) eatenAt.set(id(c, r), path.length - 1);
  });
  if (food.delete(id(0, 0))) eatenAt.set(id(0, 0), 0);
  while (food.size) {
    const leg = step((c, r) => food.has(id(c, r)));
    if (!leg.length) break;
    walk(leg);
  }
  walk(step((c, r) => c === 0 && r === 0));
  return { path, eatenAt };
}

function measure(face, string, size) {
  return [...string].reduce((w, ch) => w + (font[face][ch] || [font.upem * 0.28])[0] * (size / font.upem), 0);
}

function words(face, string, size, x, y, fill, anchor = "start") {
  const s = size / font.upem;
  const glyphs = [...string].map((ch) => font[face][ch] || [font.upem * 0.28, ""]);
  const width = glyphs.reduce((w, g) => w + g[0] * s, 0);
  let at = anchor === "end" ? x - width : x;
  let out = "";
  for (const [advance, d] of glyphs) {
    if (d) out += `<path transform="translate(${at.toFixed(1)} ${y}) scale(${s.toFixed(5)})" d="${d}"/>`;
    at += advance * s;
  }
  return `<g fill="${fill}">${out}</g>`;
}

function draw(weeks, o) {
  const grid = weeks.map((w) => Array.from({ length: 7 }, (_, r) => w.find((d) => d.row === r)));
  const days = weeks.flat();
  const total = days.reduce((n, d) => n + d.count, 0);
  const max = Math.max(...days.map((d) => d.count));
  const level = (n) => (!n ? 0 : n >= max * 0.5 ? 4 : n >= max * 0.2 ? 3 : n >= max * 0.08 ? 2 : 1);
  const length = 6;
  const { path, eatenAt } = planRoute(grid, length);
  const tick = 0.095;
  const rest = 14;
  const T = (path.length - 1 + rest) * tick;
  const pct = (i) => +(((i * tick) / T) * 100).toFixed(3);
  const X = (c) => +(o.x + c * o.pitch).toFixed(2);
  const Y = (r) => +(o.y + r * o.pitch).toFixed(2);

  let css = "", cells = "";
  grid.forEach((col, c) => col.forEach((d, r) => {
    if (!d) return;
    const fill = LEVELS[level(d.count)];
    const hit = eatenAt.get(c * 7 + r);
    let cls = "";
    if (d.count && hit !== undefined) {
      cls = ` class="d" style="animation-name:e${c * 7 + r}"`;
      const at = Math.max(pct(hit), 0.01);
      css += `@keyframes e${c * 7 + r}{0%,${at}%{fill:${fill}}${+(at + 0.4).toFixed(3)}%,${pct(path.length + 4)}%{fill:${LEVELS[0]}}100%{fill:${fill}}}`;
    }
    cells += `<rect x="${X(c)}" y="${Y(r)}" width="${o.cell}" height="${o.cell}" fill="${fill}"${cls}/>`;
  }));

  // keep only the corners of the route
  const corner = path.filter((p, i) => i === 0 || i === path.length - 1 ||
    path[i + 1][0] - p[0] !== p[0] - path[i - 1][0] || path[i + 1][1] - p[1] !== p[1] - path[i - 1][1]);
  let seen = -1;
  css += "@keyframes go{" + corner.map((p) => {
    seen = path.indexOf(p, seen + 1);
    const end = seen === path.length - 1 ? ",100%" : "";
    return `${pct(seen)}%${end}{transform:translate(${+(p[0] * o.pitch).toFixed(2)}px,${+(p[1] * o.pitch).toFixed(2)}px)}`;
  }).join("") + "}";

  let snake = "";
  for (let k = length - 1; k >= 0; k--) {
    const size = o.cell * (1 - k * 0.085), inset = (o.cell - size) / 2;
    snake += `<rect class="s" style="animation-delay:${(-(T - k * tick)).toFixed(3)}s" x="${(o.x + inset).toFixed(2)}" y="${(o.y + inset).toFixed(2)}" ` +
      `width="${size.toFixed(2)}" height="${size.toFixed(2)}" rx="${(size * 0.3).toFixed(2)}" fill="rgb(${255 - k * 17},${255 - k * 8},255)"/>`;
  }
  const motion = `@media(prefers-reduced-motion:no-preference){.d{animation:${T.toFixed(2)}s linear infinite}.s{animation:go ${T.toFixed(2)}s linear infinite}}` +
    `@media(prefers-reduced-motion:reduce){.s{display:none}}`;

  // months along the top, skipping any that would collide
  let months = "", last = -9;
  weeks.forEach((w, c) => {
    const first = w.find((d) => d.date.endsWith("-01"));
    if (first && c - last > 2 && c < WEEKS - 1) {
      const name = new Date(first.date + "T00:00:00Z").toLocaleString("en", { month: "short", timeZone: "UTC" });
      months += words("medium", name, o.small, X(c), o.y - o.small * 0.8, DIM);
      last = c;
    }
  });

  const label = font.label, ls = o.label / font.upem;
  const head = `<g fill="#fff" transform="translate(${o.x} ${o.labelY}) scale(${ls.toFixed(5)})"><path d="${label.en}"/><path fill="${SOFT}" d="${label.jp}"/></g>` +
    words("medium", "LAST 6 MONTHS", o.label, o.w - o.x, o.labelY, SOFT, "end") +
    `<rect y="${o.line}" width="${o.w}" height="1.5" fill="${LINE}"/>`;
  const by = o.y + 7 * o.pitch + o.big * 1.35;
  const legend = LEVELS.map((f, i) => `<rect x="${(o.w - o.x - o.small - (4 - i) * o.small * 1.25).toFixed(1)}" y="${(by - o.small).toFixed(1)}" width="${o.small}" height="${o.small}" fill="${f}"/>`).join("");
  const active = days.filter((d) => d.count).length;
  const count = `${total} contribution${total === 1 ? "" : "s"}`;
  const foot = words("semibold", count, o.big, o.x, by, "#fff") +
    words("semibold", `${active} active days`, o.big, o.x + measure("semibold", `${count}  `, o.big), by, DIM) + legend;
  const h = Math.round(by + o.big * 1.15);
  const title = `${total} contributions in the last 6 months`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.w} ${h}" width="${o.w}" height="${h}" role="img" aria-label="${title}">` +
    `<title>${title}</title><style>${motion}${css}</style><rect width="${o.w}" height="${h}" fill="${SEA}"/>${head}${months}${cells}${snake}${foot}</svg>\n`;
}

const weeks = (await weeksOfActivity()).slice(-WEEKS);
if (!weeks.flat().some((d) => d.count)) {
  console.log("No visible contributions, so the current picture stays. Is 'Private contributions' switched on?");
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "activity-sky.svg"), draw(weeks,
  { w: 1200, x: 28, y: 112, pitch: 44.16, cell: 40, label: 17.5, labelY: 38, line: 58, small: 18, big: 30 }));
writeFileSync(join(OUT, "activity-sky-mobile.svg"), draw(weeks,
  { w: 640, x: 24, y: 112, pitch: 22.84, cell: 20, label: 19, labelY: 40, line: 62, small: 17, big: 27 }));
console.log("Drew activity-sky.svg and activity-sky-mobile.svg");
