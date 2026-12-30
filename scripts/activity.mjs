// Draws the last six months of contributions as a blue wave of 3D blocks for the profile README.
// No dependencies. .github/workflows/activity.yml runs it once a day.
//   node scripts/activity.mjs <output folder>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const LOGIN = process.env.LOGIN || "jffrycharles";
const OUT = process.argv[2] || "dist";
const WEEKS = 26;
const PANEL = "#0b2b52", WHITE = "#ffffff", SOFT = "#b7d4f0";
const LEVELS = ["#1b4478", "#2f77c8", "#58abf6", "#a3d5ff", "#eef7ff"]; // quiet days are deep water, busy days are white like foam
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

const width = (face, string, size) => [...string].reduce((w, ch) => w + (font[face][ch] || [font.upem * 0.26])[0] * (size / font.upem), 0);

function words(face, string, size, x, y, fill, anchor = "start") {
  const s = size / font.upem;
  let at = anchor === "end" ? x - width(face, string, size) : x, out = "";
  for (const ch of string) {
    const [advance, d] = font[face][ch] || [font.upem * 0.26, ""];
    if (d) out += `<path transform="translate(${at.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(5)})" d="${d}"/>`;
    at += advance * s;
  }
  return `<g fill="${fill}">${out}</g>`;
}

const part = (hex, i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
const blend = (a, b, k) => "#" + [0, 1, 2].map((i) => Math.round(part(a, i) * (1 - k) + part(b, i) * k).toString(16).padStart(2, "0")).join("");

function draw(weeks, o) {
  const days = weeks.flat();
  const total = days.reduce((n, d) => n + d.count, 0), active = days.filter((d) => d.count).length;
  const max = Math.max(...days.map((d) => d.count));
  const level = (n) => (!n ? 0 : n >= max * 0.5 ? 4 : n >= max * 0.2 ? 3 : n >= max * 0.08 ? 2 : 1);
  const [ux, uy] = o.week, [dx, dy] = o.day, f = 0.87; // one step along the weeks, one step along the days
  const ox = o.m - 7 * dx, oy = o.top;
  const n = (v) => +v.toFixed(1);

  // Blocks on the same diagonal never cover each other, so each diagonal can rise and fall as one piece.
  const rows = Array.from({ length: WEEKS + 6 }, () => "");
  weeks.forEach((w, c) => w.forEach((d) => {
    const x = ox + c * ux + d.row * dx, y = oy + c * uy + d.row * dy, k = level(d.count), h = o.rise[k], base = LEVELS[k], deep = o.rise[0] * 1.6;
    const bx = x + ux * f, by = y + uy * f, cx = bx + dx * f, cy = by + dy * f, ex = x + dx * f, ey = y + dy * f;
    rows[c + d.row] += `<path fill="${blend(base, PANEL, 0.3)}" d="M${n(bx)} ${n(by - h)}L${n(cx)} ${n(cy - h)}V${n(cy + deep)}L${n(bx)} ${n(by + deep)}z"/>` +
      `<path fill="${base}" d="M${n(ex)} ${n(ey - h)}L${n(cx)} ${n(cy - h)}V${n(cy + deep)}L${n(ex)} ${n(ey + deep)}z"/>` +
      `<path fill="${blend(base, k ? "#ffffff" : "#6fbdff", k ? 0.42 : 0.24)}" d="M${n(x)} ${n(y - h)}L${n(bx)} ${n(by - h)}L${n(cx)} ${n(cy - h)}L${n(ex)} ${n(ey - h)}z"/>`;
  }));
  const blocks = rows.map((r, i) => `<g class="b" style="animation-delay:-${(9 - i * 0.17).toFixed(2)}s">${r}</g>`).join("");
  const css = `@keyframes b{0%,100%{transform:translateY(${o.swing}px)}50%{transform:translateY(-${o.swing}px)}}` +
    `@media(prefers-reduced-motion:no-preference){.b{animation:b 3s ease-in-out infinite}}`;

  // months along the front edge
  let months = "", last = -9;
  weeks.forEach((w, c) => {
    const first = w.find((d) => d.date.endsWith("-01"));
    if (first && c - last > 2 && c < WEEKS - 1) {
      const name = new Date(first.date + "T00:00:00Z").toLocaleString("en", { month: "short", timeZone: "UTC" });
      months += words("bold", name, o.small, ox + c * ux + 7 * dx, oy + c * uy + 7 * dy + o.small * 2.25, SOFT);
      last = c;
    }
  });

  const r = o.w - o.m, t = o.head;
  const head = words("head", `${total}`, o.big, r, t, WHITE, "end") +
    words("bold", total === 1 ? "contribution" : "contributions", o.mid, r, t + o.mid * 1.35, WHITE, "end") +
    words("text", `${active} active days in 6 months`, o.small * 1.08, r, t + o.mid * 1.35 + o.small * 1.6, SOFT, "end");
  const h = Math.round(oy + WEEKS * uy + 7 * dy + o.small * 3.1), ky = h - o.small * 1.75, box = o.small;
  const less = width("text", "Less", o.small), lx = o.m + less + o.small * 0.6;
  const key = words("text", "Less", o.small, o.m, ky + box * 0.82, SOFT) +
    LEVELS.map((c, i) => `<rect x="${n(lx + i * box * 1.35)}" y="${n(ky)}" width="${box}" height="${box}" rx="${n(box * 0.22)}" fill="${c}"/>`).join("") +
    words("text", "More", o.small, lx + 5 * box * 1.35 + o.small * 0.25, ky + box * 0.82, SOFT);
  const title = `${total} contributions in the last 6 months`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.w} ${h}" width="${o.w}" height="${h}" role="img" aria-label="${title}">` +
    `<title>${title}</title><style>${css}</style><rect width="${o.w}" height="${h}" rx="${o.w > 700 ? 30 : 22}" fill="${PANEL}"/>${blocks}${months}${head}${key}</svg>\n`;
}

const weeks = (await weeksOfActivity()).slice(-WEEKS);
if (!weeks.flat().some((d) => d.count)) {
  console.log("No visible contributions, so the current picture stays. Is 'Private contributions' switched on?");
  process.exit(0);
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "contributions.svg"), draw(weeks,
  { w: 1200, m: 36, top: 104, head: 92, week: [36.7, 9.4], day: [-24.8, 15.6], rise: [8, 26, 50, 78, 108], swing: 8, big: 84, mid: 30, small: 21 }));
writeFileSync(join(OUT, "contributions-mobile.svg"), draw(weeks,
  { w: 640, m: 24, top: 118, head: 68, week: [19.1, 6.1], day: [-13.6, 10.4], rise: [5, 15, 29, 45, 62], swing: 5, big: 62, mid: 25, small: 19 }));
console.log("Drew contributions.svg and contributions-mobile.svg");
