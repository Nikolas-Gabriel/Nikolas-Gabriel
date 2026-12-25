import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as icons from 'simple-icons';

const root = fileURLToPath(new URL('../', import.meta.url));
const config = JSON.parse(await readFile(resolve(root, 'profile/config.json'), 'utf8'));
let fetched;
try {
  fetched = JSON.parse(await readFile(resolve(root, 'profile/data/github.json'), 'utf8'));
  if (fetched.username?.toLowerCase() !== config.username.toLowerCase()) fetched = undefined;
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const font = await readFile(resolve(root, 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2'));
const photo = await sharp(resolve(root, config.photo)).rotate().extract(config.photoCrop)
  .resize(40, 40, { fit: 'fill' }).greyscale().raw().toBuffer();
const histogram = Array(256).fill(0);
for (const value of photo) histogram[value]++;
let cumulative = 0;
const tones = histogram.map(count => {
  const midpoint = cumulative + count / 2;
  cumulative += count;
  return Math.min(6, Math.max(0, Math.round((1 - midpoint / photo.length) * 6)));
});
const cards = [];
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const format = value => new Intl.NumberFormat('en-US').format(value);

// Interpolate from the card background to the portfolio accent.
function blend(start, end, amount) {
  const a = start.match(/[\da-f]{2}/gi).map(value => parseInt(value, 16));
  const b = end.match(/[\da-f]{2}/gi).map(value => parseInt(value, 16));
  return '#' + a.map((value, index) => Math.round(value + (b[index] - value) * amount)
    .toString(16).padStart(2, '0')).join('');
}
function theme(mode) {
  const dark = mode === 'dark';
  const background = dark ? '#140A0B' : '#FBF3EC';
  const accent = dark ? config.accent : blend(config.accent, '#075535', 0.86);
  return {
    background, accent,
    border: dark ? '#2E1A1C' : '#EAD3CC',
    text: dark ? '#FBF3EC' : '#1E0B0C',
    secondary: dark ? '#A98F8B' : '#7A5E5A',
    shades: Array.from({ length: 7 }, (_, index) => blend(background, accent, index / 6))
  };
}

function sampleDays() {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return Array.from({ length: 365 }, (_, index) => {
    const date = new Date(today.getTime() - (364 - index) * 86400000);
    const value = (index * 37 + Math.floor(index / 7) * 13) % 19;
    return { date: date.toISOString().slice(0, 10), contributionCount: value < 7 ? 0 : 1 + value % 4 };
  });
}
const days = fetched?.days ?? sampleDays();
const stats = fetched ?? { commits: 120, pullRequests: 12, issues: 8, ...config.publicSnapshot };
const languages = fetched?.languages ?? config.publicSnapshot.languages;

function streaks(entries) {
  let best = [], run = [];
  for (const entry of entries) {
    run = entry.contributionCount > 0 ? [...run, entry] : [];
    if (run.length > best.length) best = [...run];
  }
  const last = entries.at(-1);
  const current = last?.contributionCount ? run.length :
    (() => {
      let count = 0;
      for (let index = entries.length - 2; index >= 0 && entries[index].contributionCount > 0; index--) count++;
      return count;
    })();
  return { best, current };
}
const streak = streaks(days);
const glyphs = {
  A:['01110','10001','10001','11111','10001','10001','10001'],
  B:['11110','10001','10001','11110','10001','10001','11110'],
  C:['01111','10000','10000','10000','10000','10000','01111'],
  D:['11110','10001','10001','10001','10001','10001','11110'],
  E:['11111','10000','10000','11110','10000','10000','11111'],
  F:['11111','10000','10000','11110','10000','10000','10000'],
  G:['01111','10000','10000','10111','10001','10001','01110'],
  H:['10001','10001','10001','11111','10001','10001','10001'],
  I:['11111','00100','00100','00100','00100','00100','11111'],
  J:['00111','00010','00010','00010','10010','10010','01100'],
  K:['10001','10010','10100','11000','10100','10010','10001'],
  L:['10000','10000','10000','10000','10000','10000','11111'],
  M:['10001','11011','10101','10101','10001','10001','10001'],
  N:['10001','11001','10101','10011','10001','10001','10001'],
  O:['01110','10001','10001','10001','10001','10001','01110'],
  P:['11110','10001','10001','11110','10000','10000','10000'],
  Q:['01110','10001','10001','10001','10101','10010','01101'],
  R:['11110','10001','10001','11110','10100','10010','10001'],
  S:['01111','10000','10000','01110','00001','00001','11110'],
  T:['11111','00100','00100','00100','00100','00100','00100'],
  U:['10001','10001','10001','10001','10001','10001','01110'],
  V:['10001','10001','10001','10001','10001','01010','00100'],
  W:['10001','10001','10001','10101','10101','11011','10001'],
  X:['10001','10001','01010','00100','01010','10001','10001'],
  Y:['10001','10001','01010','00100','00100','00100','00100'],
  Z:['11111','00001','00010','00100','01000','10000','11111']
};

function drawing(mode, width, height, title) {
  const t = theme(mode);
  const parts = [];
  const letters = [title];
  function rect(x, y, w, h, fill, radius = 2) {
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}"/>`;
  }
  function animated(markup, position = 0, kind = 'build') {
    const delay = (Math.max(0, Math.min(1, position)) * 1.35).toFixed(3);
    return `<g class="${kind}" style="animation-delay:${delay}s">${markup}</g>`;
  }
  function label(x, y, value, size = 20, color = t.text, extra = '') {
    letters.push(String(value));
    return `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" ${extra}>${escape(value)}</text>`;
  }
  function heading(kicker, name) {
    parts.push(label(28, 34, kicker, 14, t.secondary), label(28, 69, name, 27));
  }
  function sample(note = 'Sample data') {
    parts.push(label(28, height - 19, note, 13, t.secondary));
  }
  async function save(name) {
    const characters = [...new Set(letters.join('') + ' ')].join('');
    const subset = await subsetFont(font, characters, { targetFormat: 'woff2', noHinting: true });
    const css = `@font-face{font-family:JetBrains;src:url(data:font/woff2;base64,${subset.toString('base64')}) format('woff2');font-weight:400}
      text{font-family:JetBrains,monospace;font-weight:400}
      .build,.drop,.flip{animation:build 12s ease-in-out infinite both}
      .drop{animation-name:drop}
      .flip{animation-name:flip;transform-box:fill-box;transform-origin:center}
      @keyframes build{0%,2%{opacity:0}6%,85%{opacity:1}92%,100%{opacity:0}}
      @keyframes drop{0%,2%{opacity:0;transform:translateY(-9px)}6%,85%{opacity:1;transform:translateY(0)}92%,100%{opacity:0;transform:translateY(0)}}
      @keyframes flip{0%,2%{opacity:0;transform:scaleX(.15)}6%,85%{opacity:1;transform:scaleX(1)}92%,100%{opacity:0;transform:scaleX(.15)}}
      .sweep{animation:sweep 12s linear infinite;opacity:0}
      @keyframes sweep{0%,12%{opacity:0;transform:translateX(-180px)}15%{opacity:.5}24%{opacity:0;transform:translateX(850px)}100%{opacity:0;transform:translateX(850px)}}
      @media(prefers-reduced-motion:reduce){.build,.drop,.flip,.sweep{animation:none;opacity:1;transform:none}.sweep{display:none}}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(title)}"><title>${escape(title)}</title><style>${css}</style>${rect(1, 1, width - 2, height - 2, t.border, 18)}${rect(3, 3, width - 6, height - 6, t.background, 16)}${parts.join('')}</svg>`;
    const filename = `${name}-${mode}.svg`;
    await writeFile(resolve(root, 'profile/cards', filename), svg);
    if (mode === 'light') cards.push({ name, title });
  }
  return { t, parts, rect, animated, label, heading, sample, save };
}

await mkdir(resolve(root, 'profile/cards'), { recursive: true });

function wrap(value, limit) {
  const lines = [];
  let line = '';
  for (const word of String(value).split(/\s+/)) {
    if (line && (line + ' ' + word).length > limit) {
      lines.push(line);
      line = word;
    } else {
      line = line ? line + ' ' + word : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

for (const mode of ['light', 'dark']) {
  {
    const c = drawing(mode, 1280, 420, config.name);
    const diagonals = Array.from({ length: 79 }, () => []);
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 40; x++) {
        const luminance = photo[y * 40 + x];
        const level = tones[luminance];
        diagonals[x + y].push(c.rect(24 + x * 9.3, 24 + y * 9.3, 7.9, 7.9, c.t.shades[level], 1.7));
      }
    }
    diagonals.forEach((tiles, index) => c.parts.push(c.animated(tiles.join(''), index / 78)));
    // A quiet field remains behind the pixel lettering.
    for (let y = 0; y < 15; y++) {
      for (let x = 0; x < 67; x++) {
        const shade = (x * 17 + y * 31 + x * y * 3) % 11;
        c.parts.push(c.rect(430 + x * 12.1, 26 + y * 12.1, 9.4, 9.4, c.t.shades[shade < 7 ? 0 : 1], 2));
      }
    }
    const words = config.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/\s+/);
    const pitch = Math.min(12, 790 / (Math.max(...words.map(word => word.length)) * 6));
    const rowHeight = Math.min(87, 174 / words.length);
    const clips = [];
    words.forEach((word, line) => {
      [...word].forEach((character, index) => {
        const glyph = glyphs[character];
        if (!glyph) return;
        glyph.forEach((row, y) => [...row].forEach((pixel, x) => {
          if (pixel !== '1') return;
          const tile = c.rect(434 + (index * 6 + x) * pitch, 29 + line * rowHeight + y * (rowHeight - 5) / 7,
            pitch - 2, (rowHeight - 5) / 7 - 2, c.t.accent, 2);
          clips.push(tile);
          c.parts.push(c.animated(tile, (index * 6 + x) / (word.length * 6)));
        }));
      });
    });
    c.parts.push(`<defs><clipPath id="name-clip">${clips.join('')}</clipPath>
      <linearGradient id="shine"><stop stop-color="white" stop-opacity="0"/><stop offset=".5" stop-color="white"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient></defs>
      <g clip-path="url(#name-clip)"><rect class="sweep" x="430" y="20" width="140" height="190" fill="url(#shine)"/></g>`);
    wrap(config.role, 65).forEach((line, index) => c.parts.push(c.label(430, 250 + index * 28, line, 19, c.t.text)));
    c.parts.push(c.label(430, 382, `●  ${config.location}`, 18, c.t.secondary));
    await c.save('header');
  }
  {
    const c = drawing(mode, 1280, 310, 'About · git log');
    c.heading('01 / ABOUT', 'git log --graph');
    config.about.slice(0, 4).forEach((entry, index) => {
      const y = 105 + index * 48;
      let hash = 2166136261;
      for (const character of entry.message) hash = Math.imul(hash ^ character.codePointAt(0), 16777619) >>> 0;
      const shortHash = hash.toString(16).padStart(8, '0').slice(0, 7);
      c.parts.push(c.animated(c.rect(42, y - 11, 13, 13, c.t.accent, 3) +
        (index < 3 ? c.rect(47, y + 2, 3, 36, c.t.accent, 1) : ''), index / 4));
      c.parts.push(c.label(76, y, shortHash, 19, c.t.accent));
      c.parts.push(c.label(180, y, (index === 0 ? '(HEAD -> main) ' : '') + entry.message, 20));
      c.parts.push(c.label(1100, y, entry.date, 16, c.t.secondary));
    });
    await c.save('about');
  }
  {
    const count = Math.min(config.stack.length, 16);
    const c = drawing(mode, 1280, 110 + Math.ceil(count / 8) * 150 + 20, 'Stack');
    c.heading('02 / TOOLKIT', 'Stack');
    const iconNames = {
      'Python':'siPython', 'Lua':'siLua', 'JavaScript':'siJavascript', 'HTML':'siHtml5',
      'CSS':'siCss', 'Node.js':'siNodedotjs', 'Firebase':'siFirebase', 'Chart.js':'siChartdotjs',
      'Git':'siGit', 'GitHub':'siGithub'
    };
    config.stack.slice(0, 16).forEach((name, index) => {
      const x = 28 + index % 8 * 153;
      const y = 94 + Math.floor(index / 8) * 150;
      const icon = icons[iconNames[name] ?? 'si' + name.replace(/[^a-z0-9]/gi, '')];
      const mark = icon
        ? `<svg x="${x + 48}" y="${y + 22}" width="42" height="42" viewBox="0 0 24 24"><path fill="${c.t.accent}" d="${icon.path}"/></svg>`
        : `<path d="M${x + 56} ${y + 28}l-10 14 10 14m28 -28 10 14 -10 14m-9 -32 -10 36" fill="none" stroke="${c.t.accent}" stroke-width="3"/>`;
      c.parts.push(c.animated(c.rect(x, y, 136, 136, c.t.border, 9) +
        c.rect(x + 2, y + 2, 132, 132, c.t.background, 7) + mark +
        c.label(x + 68, y + 105, name, 16, c.t.text, 'text-anchor="middle"'), index / Math.max(count - 1, 1), 'flip'));
    });
    await c.save('stack');
  }
  {
    const c = drawing(mode, 630, 350, 'GitHub stats');
    c.heading('03 / ACTIVITY', 'Stats');
    const values = [
      ['Commits', stats.commits], ['PRs', stats.pullRequests], ['Issues', stats.issues],
      ['Stars', stats.stars], ['Repos', stats.repos]
    ];
    const maximum = Math.max(1, ...values.map(([, value]) => value));
    values.forEach(([name, value], index) => {
      const x = 65 + index * 112;
      const blocks = value > 0 ? Math.max(1, Math.round(9 * Math.log1p(value) / Math.log1p(maximum))) : 0;
      c.parts.push(c.label(x + 24, 105, format(value), 19, c.t.text, 'text-anchor="middle"'));
      for (let block = 0; block < blocks; block++) {
        c.parts.push(c.animated(c.rect(x, 286 - block * 17, 48, 13, c.t.shades[2 + Math.floor(block * 4 / Math.max(blocks, 1))], 3),
          (index + block / 9) / 5, 'drop'));
      }
      c.parts.push(c.label(x + 24, 320, name, 15, c.t.secondary, 'text-anchor="middle"'));
    });
    if (!fetched) c.sample('Sample data · commits, PRs, issues');
    await c.save('stats');
  }
  {
    const c = drawing(mode, 630, 350, 'Languages');
    c.heading('04 / CODE', 'Languages');
    const ranked = Object.entries(languages).filter(([, size]) => size > 0).sort((a, b) => b[1] - a[1]);
    const entries = ranked.slice(0, 5);
    if (ranked.length > 5) entries.push(['Other', ranked.slice(5).reduce((sum, [, size]) => sum + size, 0)]);
    const total = entries.reduce((sum, [, size]) => sum + size, 0);
    const allocations = entries.map(([name, size], index) => ({
      name, index, exact: size / total * 100, count: Math.floor(size / total * 100)
    }));
    let remaining = 100 - allocations.reduce((sum, item) => sum + item.count, 0);
    for (const item of [...allocations].sort((a, b) => (b.exact % 1) - (a.exact % 1))) {
      if (remaining-- > 0) item.count++;
    }
    const squares = allocations.flatMap(item => Array(item.count).fill(item.index));
    for (let index = 0; index < 100; index++) {
      const shade = squares[index] === undefined ? 0 : 1 + squares[index];
      c.parts.push(c.animated(c.rect(28 + index % 10 * 22, 92 + Math.floor(index / 10) * 22, 18, 18, c.t.shades[shade], 3), index / 99));
    }
    allocations.slice(0, 10).forEach((item, index) => {
      const y = 108 + index * 22;
      c.parts.push(c.rect(270, y - 13, 13, 13, c.t.shades[1 + item.index], 2));
      c.parts.push(c.label(293, y, `${item.name}  ${item.count}%`, 16));
    });
    if (!fetched) c.sample(`Public snapshot · ${config.publicSnapshot.date}`);
    await c.save('languages');
  }
  {
    const c = drawing(mode, 1280, 290, 'Contribution streak');
    c.heading('05 / CONTRIBUTIONS', 'Streak');
    const first = new Date(days[0].date + 'T00:00:00Z');
    const bestDates = new Set(streak.best.map(day => day.date));
    const offset = first.getUTCDay();
    const weeks = Math.ceil((offset + days.length) / 7);
    const step = Math.min(15, 805 / weeks);
    days.forEach((day, index) => {
      const slot = offset + index;
      const x = 28 + Math.floor(slot / 7) * step;
      const y = 94 + slot % 7 * step;
      const level = day.contributionCount === 0 ? 0 : Math.min(5, day.contributionCount);
      const fill = bestDates.has(day.date) ? c.t.shades[6] : c.t.shades[level];
      c.parts.push(c.animated(c.rect(x, y, step - 3, step - 3, fill, 2), index / days.length));
    });
    c.parts.push(c.label(28, 229, streak.best.length ? `Longest streak: ${streak.best[0].date} — ${streak.best.at(-1).date}` : 'No streak in this period', 15, c.t.secondary));
    const total = days.reduce((sum, day) => sum + day.contributionCount, 0);
    [['Total contributions', total], ['Current streak', `${streak.current} days`], ['Longest streak', `${streak.best.length} days`]]
      .forEach(([name, value], index) => {
        const y = 98 + index * 58;
        c.parts.push(c.label(875, y, name, 15, c.t.secondary), c.label(875, y + 25, typeof value === 'number' ? format(value) : value, 23));
      });
    if (streak.current) {
      const end = days.length - (days.at(-1).contributionCount ? 1 : 2);
      c.parts.push(c.label(875, 272, `${days[end - streak.current + 1].date} — ${days[end].date}`, 13, c.t.secondary));
    }
    if (!fetched) c.sample();
    await c.save('streak');
  }
  {
    const c = drawing(mode, 1280, 90, 'Projects');
    c.parts.push(c.label(28, 35, '06 / SELECTED WORK', 14, c.t.secondary), c.label(28, 68, 'Projects', 27));
    c.parts.push(c.animated(c.parts.splice(0).join('')));
    await c.save('projects');
  }
  for (const [index, project] of config.projects.entries()) {
    const c = drawing(mode, 630, 245, project.name);
    c.parts.push(c.label(28, 33, `${project.type ?? 'Repository'} / 0${index + 1}`, 14, c.t.secondary));
    const names = wrap(project.name, 30);
    names.forEach((line, lineIndex) => c.parts.push(c.label(28, 67 + lineIndex * 24, line, 22)));
    const start = 102 + (names.length - 1) * 24;
    wrap(project.description, 49).slice(0, 3).forEach((line, lineIndex) =>
      c.parts.push(c.label(28, start + lineIndex * 21, line, 16, c.t.secondary)));
    c.parts.push(c.rect(28, 191, 11, 11, c.t.accent, 6), c.label(47, 202, project.language, 15));
    c.parts.push(c.label(28, 228, project.tags.join('  /  '), 15, c.t.secondary));
    c.parts.push(c.animated(c.parts.splice(0).join(''), index / Math.max(config.projects.length, 1)));
    await c.save(`project-${index + 1}`);
  }
  for (const [index, link] of config.links.entries()) {
    const c = drawing(mode, 300, 100, link.name);
    const icon = icons[link.icon];
    if (icon) {
      c.parts.push(`<svg x="22" y="32" width="34" height="34" viewBox="0 0 24 24"><path fill="${c.t.accent}" d="${icon.path}"/></svg>`);
    } else {
      c.parts.push(`<path d="M25 50h28m-14 -14v28" stroke="${c.t.accent}" stroke-width="3"/>`);
    }
    c.parts.push(c.label(70, 57, link.name, 18));
    c.parts.push(c.animated(c.parts.splice(0).join(''), index / Math.max(config.links.length, 1)));
    await c.save(`link-${index + 1}`);
  }
  {
    const c = drawing(mode, 1280, 130, 'git push origin main');
    c.parts.push(c.label(28, 37, 'git push origin main', 20));
    for (let index = 0; index < 80; index++) {
      c.parts.push(c.animated(c.rect(28 + index * 15.3, 53, 12, 12, c.t.accent, 2), index / 79));
    }
    c.parts.push(c.label(28, 103, 'Everything up-to-date', 18, c.t.secondary));
    await c.save('footer');
  }
}

function picture(name, alt, width, url) {
  const image = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img src="profile/cards/${name}-light.svg" alt="${escape(alt)}" width="${width}"></picture>`;
  return url ? `<a href="${escape(url)}">${image}</a>` : image;
}
const readme = [
  picture('header', config.name + ' — ' + config.role, '100%'),
  picture('about', 'About — git log', '100%'),
  picture('stack', 'Technology stack', '100%'),
  picture('stats', 'GitHub statistics', '49%') + ' ' + picture('languages', 'Language sizes', '49%'),
  picture('streak', 'Contribution calendar and streaks', '100%'),
  picture('projects', 'Projects', '100%')
];
for (let index = 0; index < config.projects.length; index += 2) {
  readme.push(config.projects.slice(index, index + 2).map((project, offset) =>
    picture(`project-${index + offset + 1}`, project.name, '49%', project.url)).join(' '));
}
readme.push(config.links.map((link, index) => picture(`link-${index + 1}`, link.name, '23%', link.url)).join(' '));
readme.push(picture('footer', 'git push origin main — Everything up-to-date', '100%'));
await writeFile(resolve(root, 'README.md'), readme.join('\n\n') + '\n');
console.log(`Rendered ${cards.length} cards in light and dark mode.`);
