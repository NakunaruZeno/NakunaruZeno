// Canonical Sword Art Online (Aincrad) Minimalist UI Card Renderer
// Reconstructs authentic SAO Aincrad UI anatomy with generous, high-legibility typography
// sized specifically for GitHub's ~830px README container (~0.65x display scale).
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import * as icons from 'simple-icons';
import subsetFont from 'subset-font';

const root = new URL('../', import.meta.url);
const config = JSON.parse(await readFile(new URL('profile/config.json', root), 'utf8'));

/* ---------- Canonical Aincrad Palette (Light = Daytime Aincrad, Dark = Night / Boss Room) ---------- */

const THEMES = {
  light: {
    outerBg: '#E7EBF0',
    outerStroke: '#C6CDD6',
    panelBg: '#FFFFFF',
    panelAlt: '#F5F7FA',
    panelStroke: '#D5DCE4',
    divider: '#DCE2E9',
    text: '#2F3540',
    sub: '#545D6B',
    muted: '#7B8594',
    amber: '#EBA600',
    amberDeep: '#C98900',
    amberSoft: '#FFF6DF',
    hpLight: '#8AD82E',
    hpDark: '#56B824',
    hpHousing: '#4A5059',
    hpHousingInner: '#353A42',
    blue: '#4A90E2',
    blueSoft: '#EBF3FC',
    circleOuter: '#C5CCD5',
    circleFill: '#F7F8FA',
    circleIcon: '#4E5560',
    track: '#E5E9EF',
    sheen: '#FFFFFF',
    sheenOpacity: 0.65,
    langPalette: ['#EBA600', '#4A90E2', '#64C22C', '#7C69EF', '#38A3C7', '#94A3B8'],
  },
  dark: {
    outerBg: '#14171D',
    outerStroke: '#2D3340',
    panelBg: '#1C2029',
    panelAlt: '#222732',
    panelStroke: '#323947',
    divider: '#2B313E',
    text: '#F2F4F8',
    sub: '#B1B9C6',
    muted: '#828B9C',
    amber: '#F0AC0A',
    amberDeep: '#D49100',
    amberSoft: '#2E2513',
    hpLight: '#8EE032',
    hpDark: '#52B824',
    hpHousing: '#2B303B',
    hpHousingInner: '#181B22',
    blue: '#539BF5',
    blueSoft: '#19293F',
    circleOuter: '#495162',
    circleFill: '#242934',
    circleIcon: '#C8CFD9',
    track: '#2A303C',
    sheen: '#FFFFFF',
    sheenOpacity: 0.09,
    langPalette: ['#F0AC0A', '#539BF5', '#6FD132', '#9580FF', '#45B8D9', '#6B7280'],
  },
};

/* ---------- Live GitHub Data ---------- */

let data;
try {
  data = JSON.parse(await readFile(new URL('profile/data/github.json', root), 'utf8'));
} catch {
  data = {
    stats: { commits: 174, pullRequests: 5, issues: 1, stars: 12, repos: 8, followers: 0 },
    repoStars: {},
    languages: { JavaScript: 60, Rust: 12, HTML: 9, CSS: 6, Python: 5, Other: 8 },
    total: 174,
    weeks: [],
  };
}

/* ---------- Embedded SAO-Style Condensed Geometric Font (Barlow Semi Condensed) ---------- */

const fonts = Object.fromEntries(
  await Promise.all(
    [
      ['400', 'barlow-semi-condensed-latin-400-normal.woff2'],
      ['600', 'barlow-semi-condensed-latin-600-normal.woff2'],
      ['700', 'barlow-semi-condensed-latin-700-normal.woff2'],
    ].map(async ([weight, file]) => [
      weight,
      await readFile(new URL(`node_modules/@fontsource/barlow-semi-condensed/files/${file}`, root)),
    ]),
  ),
);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const n = (v) => Number(v.toFixed(2));
const fmt = (v) => Number(v || 0).toLocaleString('en-US');

const isWide = (ch) => /[\u3000-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/.test(ch);
const chUnits = (ch) => (isWide(ch) ? 1.95 : 1);
const strUnits = (s) => [...String(s)].reduce((a, ch) => a + chUnits(ch), 0);

function truncateUnits(str, maxUnits) {
  let acc = 0;
  let out = '';
  for (const ch of String(str)) {
    const u = chUnits(ch);
    if (acc + u > maxUnits - 1) return `${out}…`;
    acc += u;
    out += ch;
  }
  return out;
}

function wrapText(str, maxUnits, maxLines) {
  const s = String(str);
  const hasCjk = [...s].some(isWide);
  const lines = [];
  if (!hasCjk) {
    let cur = '';
    for (const word of s.split(/\s+/)) {
      if (!cur) cur = word;
      else if (strUnits(`${cur} ${word}`) <= maxUnits) cur = `${cur} ${word}`;
      else {
        lines.push(cur);
        cur = word;
      }
    }
    if (cur) lines.push(cur);
  } else {
    let cur = '';
    let acc = 0;
    for (const ch of s) {
      const u = chUnits(ch);
      if (acc + u > maxUnits && cur) {
        lines.push(cur);
        cur = ch === ' ' ? '' : ch;
        acc = ch === ' ' ? 0 : u;
      } else {
        cur += ch;
        acc += u;
      }
    }
    if (cur) lines.push(cur);
  }
  if (lines.length > maxLines) {
    const trimmed = lines.slice(0, maxLines);
    const last = trimmed[maxLines - 1];
    trimmed[maxLines - 1] = strUnits(last) >= maxUnits - 1 ? truncateUnits(last, maxUnits) : `${last.replace(/[.,;:\s]+$/, '')}…`;
    return trimmed;
  }
  return lines;
}

/* ---------- Canonical Aincrad Floating Window Builder ---------- */

function aincradCanvas(w, h, theme, { framed = true, sheen = true } = {}) {
  const used = { 400: new Set(), 600: new Set(), 700: new Set() };
  const body = [];
  const defs = [];
  const css = [];

  const c = {
    w,
    h,
    theme,
    add: (s) => body.push(s),
    def: (s) => defs.push(s),
    css: (s) => css.push(s),
    text(x, y, value, { size = 19, weight = 400, fill = theme.text, anchor = 'start', spacing = 0, extra = '' } = {}) {
      const wKey = weight >= 700 ? 700 : weight >= 500 ? 600 : 400;
      for (const ch of String(value)) {
        if (ch.charCodeAt(0) < 0x2600) used[wKey].add(ch);
      }
      const ls = spacing ? ` letter-spacing="${spacing}"` : '';
      return `<text x="${n(x)}" y="${n(y)}" class="sao" font-size="${size}" font-weight="${wKey}" fill="${fill}" text-anchor="${anchor}"${ls}${extra}>${esc(value)}</text>`;
    },
    async finish(label) {
      const faces = [];
      for (const weight of [400, 600, 700]) {
        if (!used[weight].size) continue;
        const sub = await subsetFont(fonts[weight], [...used[weight]].join(''), { targetFormat: 'woff2' });
        faces.push(`@font-face{font-family:SAO;font-weight:${weight};src:url(data:font/woff2;base64,${sub.toString('base64')}) format('woff2')}`);
      }

      const outerFrame = framed
        ? `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="4" fill="${theme.outerBg}" stroke="${theme.outerStroke}" stroke-width="1.3"/>
<rect x="8" y="8" width="${w - 16}" height="${h - 16}" rx="2" fill="${theme.panelBg}" stroke="${theme.panelStroke}" stroke-width="1"/>`
        : '';

      const sheenEl =
        framed && sheen
          ? `<g clip-path="url(#winClip)"><rect class="win-sheen" x="-260" y="-20" width="170" height="${h + 40}" fill="url(#sheenG)" transform="skewX(-18)"/></g>`
          : '';

      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">
<style>${faces.join('')}
.sao{font-family:SAO,"Hiragino Kaku Gothic ProN","Yu Gothic UI",Meiryo,sans-serif}
.win-sheen{animation:winSheen 10s ease-in-out infinite}
@keyframes winSheen{0%,60%{transform:translateX(-120px) skewX(-18deg);opacity:0}70%{opacity:1}92%{transform:translateX(${w + 360}px) skewX(-18deg);opacity:1}98%,100%{transform:translateX(${w + 360}px) skewX(-18deg);opacity:0}}
.glide{animation:glide 2.2s ease-in-out infinite}
@keyframes glide{0%,100%{transform:translateX(0)}50%{transform:translateX(3px)}}
.breathe{animation:breathe 2.6s ease-in-out infinite}
@keyframes breathe{0%,100%{opacity:1}50%{opacity:.4}}
${css.join('\n')}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<defs>
<linearGradient id="sheenG" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="${theme.sheen}" stop-opacity="0"/><stop offset="50%" stop-color="${theme.sheen}" stop-opacity="${theme.sheenOpacity}"/><stop offset="100%" stop-color="${theme.sheen}" stop-opacity="0"/></linearGradient>
<linearGradient id="amberG" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="${theme.amber}"/><stop offset="100%" stop-color="${theme.amberDeep}"/></linearGradient>
<linearGradient id="hpG" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="${theme.hpLight}"/><stop offset="100%" stop-color="${theme.hpDark}"/></linearGradient>
<clipPath id="winClip"><rect x="8" y="8" width="${w - 16}" height="${h - 16}" rx="2"/></clipPath>
${defs.join('')}
</defs>
${outerFrame}
${sheenEl}
${body.join('\n')}
</svg>
`;
    },
  };
  return c;
}

/* ---------- Iconic SAO Reusable Primitives ---------- */

function saoCircleButton(theme, cx, cy, r, iconKey, { active = false, color = null } = {}) {
  const fill = active ? 'url(#amberG)' : color ?? theme.circleFill;
  const outerStroke = active ? theme.amber : theme.circleOuter;
  const innerStroke = active ? '#FFFFFF' : theme.panelStroke;
  const iconColor = active || color ? '#FFFFFF' : theme.circleIcon;
  const iconSize = Math.round(r * 0.92);
  return `<g>
  <circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r + 5)}" fill="${theme.panelBg}" stroke="${outerStroke}" stroke-width="${active ? 2 : 1.4}"/>
  <circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="${fill}" stroke="${innerStroke}" stroke-width="1"/>
  ${vectorIcon(iconKey, cx - iconSize / 2, cy - iconSize / 2, iconSize, iconColor)}
</g>`;
}

function saoConfirmCircle(theme, cx, cy, r, accent = theme.blue) {
  return `<g>
  <circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="none" stroke="${accent}" stroke-width="2"/>
  <circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r - 4.6)}" fill="none" stroke="${accent}" stroke-width="1.5" opacity="0.85"/>
</g>`;
}

function saoPopoutWindow(theme, x, y, w, h) {
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="3" fill="${theme.outerBg}" stroke="${theme.outerStroke}" stroke-width="1.3"/>
<rect x="${n(x + 6)}" y="${n(y + 6)}" width="${n(w - 12)}" height="${n(h - 12)}" rx="2" fill="${theme.panelBg}" stroke="${theme.panelStroke}" stroke-width="1"/>
<rect x="${n(x + 6)}" y="${n(y + 6)}" width="${n(w - 12)}" height="50" rx="2" fill="${theme.panelAlt}"/>
<line x1="${n(x + 6)}" y1="${n(y + 56)}" x2="${n(x + w - 6)}" y2="${n(y + 56)}" stroke="${theme.divider}" stroke-width="1.2"/>
<rect x="${n(x + 22)}" y="${n(y + 22)}" width="4.5" height="18" rx="1" fill="${theme.amber}"/>`;
}

/* ---------- Vector Icons ---------- */

const LINE_ICONS = {
  linkedin: '<rect x="2" y="2" width="20" height="20" rx="3"/><path d="M7 10v7M7 7v.01M11 17v-7M11 13c0-4 6-4 6 0v4"/>',
  email: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M3 7l9 7 9-7"/>',
  'aws s3': '<path d="M6.5 16.5h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.7 7.2 3.8 3.8 0 0 0 6.5 16.5Z"/><path d="M7 20c3.2 1.6 6.8 1.6 10 0"/>',
  'sql server': '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/><path d="M4.5 5.5v6.5c0 1.65 3.36 3 7.5 3s7.5-1.35 7.5-3V5.5"/><path d="M4.5 12v6.5c0 1.65 3.36 3 7.5 3s7.5-1.35 7.5-3V12"/>',
  assembly: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 1v4M15 1v4M9 19v4M15 19v4M1 9h4M1 15h4M19 9h4M19 15h4"/>',
  antigravity: '<polygon points="12,3 20,19 12,15 4,19"/><circle cx="12" cy="11" r="1.8"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M5 20c0-3.8 3.2-6 7-6s7 2.2 7 6"/>',
  education: '<path d="M12 3L2 8l10 5 10-5-10-5z"/><path d="M6 10.5v5.5c0 1.8 2.7 3 6 3s6-1.2 6-3v-5.5"/>',
  strength: '<polygon points="13,2 4,14 11,14 10,22 20,10 13,10"/>',
  goal: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  languages: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/>',
  skills: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  quest: '<path d="M14.5 3.5l6 6-11 11H3.5v-6l11-11z"/><path d="M12 6l6 6"/>',
  generic: '<path d="M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16"/>',
};

const SLUGS = {
  'react native': 'react',
  'c++': 'cplusplus',
  html5: 'html5',
  css: 'css',
  postgresql: 'postgresql',
  docker: 'docker',
  prisma: 'prisma',
  claude: 'claude',
  git: 'git',
  trello: 'trello',
  rust: 'rust',
  javascript: 'javascript',
  github: 'github',
  facebook: 'facebook',
};

function vectorIcon(name, x, y, size, colour) {
  const key = name.toLowerCase();
  if (LINE_ICONS[key]) {
    return `<svg x="${n(x)}" y="${n(y)}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${colour}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${LINE_ICONS[key]}</svg>`;
  }
  const slug = SLUGS[key] ?? key.replace(/\+/g, 'plus').replace(/\./g, 'dot').replace(/[^a-z0-9]/g, '');
  const icon = icons[`si${slug.charAt(0).toUpperCase()}${slug.slice(1)}`];
  if (icon) return `<svg x="${n(x)}" y="${n(y)}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${colour}"><path d="${icon.path}"/></svg>`;
  return `<svg x="${n(x)}" y="${n(y)}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${colour}" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${LINE_ICONS.generic}</svg>`;
}

/* ---------- 1. HERO — Canonical Stepped SAO HP Bar + Floating Green Cursor ---------- */

function heroCard(theme, lang) {
  const L = config[lang];
  const c = aincradCanvas(1280, 324, theme);

  c.def(`<linearGradient id="hpGlint" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#fff" stop-opacity="0"/><stop offset="50%" stop-color="#fff" stop-opacity=".6"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  const hpInnerPoly = '352,80 916,80 904,96 716,96 700,112 352,112';
  c.def(`<clipPath id="hpNotchClip"><polygon points="${hpInnerPoly}"/></clipPath>`);

  c.css(`.cursor-bob{animation:bob 3.2s ease-in-out infinite}
@keyframes bob{0%,100%{transform:translateY(-6px)}50%{transform:translateY(6px)}}
.cursor-ring{transform-origin:1138px 218px;animation:ringPulse 3.2s ease-in-out infinite}
@keyframes ringPulse{0%,100%{transform:scale(0.92);opacity:.45}50%{transform:scale(1.08);opacity:.85}}
.hp-sweep{animation:hpSweep 4.8s ease-in-out infinite}
@keyframes hpSweep{0%{transform:translateX(-120px)}45%,100%{transform:translateX(620px)}}`);

  // Top Header Strip
  c.add(`<rect x="8" y="8" width="1264" height="44" rx="2" fill="${theme.panelAlt}"/>`);
  c.add(`<line x1="8" y1="52" x2="1272" y2="52" stroke="${theme.divider}" stroke-width="1"/>`);
  c.add(`<circle class="breathe" cx="34" cy="30" r="5" fill="${theme.hpLight}"/>`);
  c.add(c.text(52, 36, L.systemTag, { size: 17, weight: 600, fill: theme.sub, spacing: 1.4 }));
  c.add(c.text(1248, 36, L.location, { size: 16, weight: 600, fill: theme.muted, anchor: 'end', spacing: 1.2 }));

  // Canonical Stepped SAO HP Bar Housing
  c.add(`<polygon points="36,70 936,70 918,108 722,108 702,126 36,126" fill="${theme.hpHousing}" stroke="${theme.outerStroke}" stroke-width="1.3"/>`);
  c.add(c.text(54, 108, config.displayName, { size: 30, weight: 700, fill: '#FFFFFF', spacing: 0.5 }));
  c.add(`<line x1="336" y1="80" x2="336" y2="116" stroke="#FFFFFF" stroke-width="1.8" opacity="0.65"/>`);
  c.add(`<polygon points="${hpInnerPoly}" fill="${theme.hpHousingInner}"/>`);
  c.add(`<g clip-path="url(#hpNotchClip)">
    <polygon points="352,80 886,80 874,96 716,96 700,112 352,112" fill="url(#hpG)"/>
    <rect x="352" y="80" width="540" height="8" fill="#FFFFFF" opacity="0.22"/>
    <rect class="hp-sweep" x="352" y="78" width="120" height="38" fill="url(#hpGlint)"/>
  </g>`);

  // HP Readout & Level Tucked Underneath Notch
  c.add(`<rect x="724" y="114" width="122" height="29" rx="2" fill="${theme.hpHousing}" opacity="0.94"/>`);
  c.add(c.text(785, 134.5, `${fmt(data.total)} / ${fmt(data.total)}`, { size: 17, weight: 600, fill: '#FFFFFF', anchor: 'middle', spacing: 0.5 }));
  c.add(`<rect x="852" y="114" width="84" height="29" rx="2" fill="${theme.amber}"/>`);
  c.add(c.text(894, 134.5, 'LV: 03', { size: 17, weight: 700, fill: '#FFFFFF', anchor: 'middle', spacing: 0.8 }));

  // Handle, Role & Calm Motto (wrapped safely away from right cursor)
  c.add(c.text(38, 178, `@${config.handle}`, { size: 22, weight: 700, fill: theme.amber, spacing: 0.6 }));
  c.add(c.text(204, 178, `·   ${L.role}`, { size: 22.5, weight: 600, fill: theme.text }));

  const mottoLines = wrapText(L.motto, lang === 'ja' ? 56 : 86, 2);
  mottoLines.forEach((line, i) => {
    c.add(c.text(38, 214 + i * 26, line, { size: 19, weight: 400, fill: theme.sub }));
  });

  // Bottom Status Chips
  const badgeColors = [theme.hpDark, theme.blue, theme.amber];
  const badges = (L.heroBadges || ['MINIMALIST', 'LOCAL-FIRST', 'UIT · OEP 2028']).map((txt, i) => [txt, badgeColors[i % badgeColors.length]]);
  let bx = 38;
  badges.forEach(([txt, col]) => {
    const bw = Math.round(strUnits(txt) * 9.5 + 34);
    c.add(`<rect x="${bx}" y="266" width="${bw}" height="34" rx="2" fill="${theme.panelAlt}" stroke="${theme.divider}" stroke-width="1"/>`);
    c.add(`<rect x="${bx}" y="266" width="4" height="34" rx="1" fill="${col}"/>`);
    c.add(c.text(bx + 16, 289, txt, { size: 15.5, weight: 600, fill: theme.sub, spacing: 0.8 }));
    bx += bw + 14;
  });

  // Floating Green Player Cursor Prism (centered cleanly on right)
  const cx = 1138;
  c.add(`<ellipse class="cursor-ring" cx="${cx}" cy="218" rx="50" ry="13" fill="none" stroke="${theme.hpLight}" stroke-width="1.8"/>`);
  c.add(`<ellipse cx="${cx}" cy="218" rx="30" ry="7.5" fill="${theme.hpLight}" opacity="0.16"/>`);
  c.add(`<g class="cursor-bob">
    <polygon points="${cx},86 ${cx - 32},128 ${cx},200" fill="${theme.hpLight}"/>
    <polygon points="${cx},86 ${cx + 32},128 ${cx},200" fill="${theme.hpDark}"/>
    <polygon points="${cx},86 ${cx - 32},128 ${cx},142" fill="#FFFFFF" opacity="0.38"/>
    <polygon points="${cx},86 ${cx + 32},128 ${cx},200 ${cx - 32},128" fill="none" stroke="#FFFFFF" stroke-width="1.5" opacity="0.85"/>
  </g>`);

  return c.finish(`${config.displayName} (${config.handle}) — ${L.role}`);
}

/* ---------- 1b. Canonical SAO Language Switcher Buttons ---------- */

function langPill(theme, { code, label, active }) {
  const w = active ? 204 : 264;
  const h = 46;
  const c = aincradCanvas(w, h, theme, { framed: false, sheen: false });
  if (active) {
    c.add(`<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="3" fill="${theme.panelBg}" stroke="${theme.blue}" stroke-width="1.6"/>`);
    c.add(saoConfirmCircle(theme, 25, 23, 10.5, theme.blue));
    c.add(c.text(48, 29, `${code}  ·  ${label}`, { size: 18, weight: 700, fill: theme.text, spacing: 0.4 }));
  } else {
    c.add(`<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="3" fill="${theme.panelBg}" stroke="${theme.outerStroke}" stroke-width="1.4"/>`);
    c.add(`<circle cx="25" cy="23" r="11.5" fill="url(#amberG)"/>`);
    c.add(`<polygon class="glide" points="23,17.5 31,23 23,28.5" fill="#FFFFFF"/>`);
    c.add(c.text(48, 29, code, { size: 17.5, weight: 700, fill: theme.amber, spacing: 0.6 }));
    c.add(`<line x1="78" y1="11" x2="78" y2="35" stroke="${theme.divider}" stroke-width="1.3"/>`);
    c.add(c.text(92, 29, label, { size: 17.5, weight: 600, fill: theme.text }));
  }
  return c.finish(`${code} ${label}`);
}

/* ---------- 2. PLAYER PROFILE — Snappy SAO Circular Menu + Pop-Out List Window ---------- */

function profileCard(theme, lang) {
  const L = config[lang];
  const fields = L.profileFields;
  const rowH = 84;
  const listTop = 74;
  const h = listTop + fields.length * rowH + 22;
  const c = aincradCanvas(1280, h, theme, { framed: false, sheen: false });

  c.css(`.sao-step{animation:saoStep 12s cubic-bezier(0.22,1,0.36,1) infinite}
@keyframes saoStep{
  0%,22.5%{transform:translateY(0px)}
  25%,47.5%{transform:translateY(${rowH}px)}
  50%,72.5%{transform:translateY(${rowH * 2}px)}
  75%,97.5%{transform:translateY(${rowH * 3}px)}
  100%{transform:translateY(0px)}
}`);

  const menuX = 48;
  const firstY = listTop + 42;
  const iconKeys = ['education', 'strength', 'goal', 'languages'];

  c.add(`<line x1="${menuX}" y1="${firstY}" x2="${menuX}" y2="${firstY + (fields.length - 1) * rowH}" stroke="${theme.outerStroke}" stroke-width="2"/>`);
  fields.forEach((_, i) => {
    c.add(saoCircleButton(theme, menuX, firstY + i * rowH, 24, iconKeys[i], { active: false }));
  });

  const wx = 116;
  const ww = 1162;
  c.add(saoPopoutWindow(theme, wx, 6, ww, h - 12));
  c.add(c.text(wx + 38, 45, L.sectionProfile, { size: 24, weight: 700, fill: theme.text, spacing: 1 }));
  c.add(c.text(wx + ww - 22, 44, L.sectionProfileSub, { size: 15.5, weight: 600, fill: theme.muted, anchor: 'end', spacing: 1.3 }));

  fields.forEach((f, i) => {
    const ry = listTop + i * rowH;
    const bg = i % 2 === 0 ? theme.panelBg : theme.panelAlt;
    c.add(`<rect x="${wx + 16}" y="${ry + 5}" width="${ww - 32}" height="${rowH - 10}" rx="2" fill="${bg}" stroke="${theme.divider}" stroke-width="1"/>`);
    c.add(`<circle cx="${wx + 46}" cy="${ry + 42}" r="15" fill="${theme.panelAlt}" stroke="${theme.circleOuter}" stroke-width="1.3"/>`);
    c.add(vectorIcon(iconKeys[i], wx + 37, ry + 33, 18, theme.circleIcon));
    c.add(c.text(wx + 74, ry + 48, f.label, { size: 17, weight: 700, fill: theme.amber, spacing: 1.1 }));
    c.add(`<line x1="${wx + 210}" y1="${ry + 18}" x2="${wx + 210}" y2="${ry + 66}" stroke="${theme.divider}" stroke-width="1.1"/>`);
    c.add(c.text(wx + 232, ry + 36, f.value, { size: 21.5, weight: 700, fill: theme.text }));
    c.add(c.text(wx + 232, ry + 63, f.meta, { size: 17, weight: 400, fill: theme.sub }));
  });

  c.add(`<g class="sao-step">
    <circle cx="${menuX}" cy="${firstY}" r="29" fill="none" stroke="${theme.amber}" stroke-width="2.5"/>
    <circle cx="${menuX}" cy="${firstY}" r="24" fill="url(#amberG)" opacity="0.24"/>
    <polygon points="${menuX + 36},${firstY - 10} ${menuX + 52},${firstY} ${menuX + 36},${firstY + 10}" fill="${theme.amber}"/>
    <rect x="${wx + 16}" y="${listTop + 5}" width="5" height="${rowH - 10}" rx="1.5" fill="${theme.amber}"/>
    <rect x="${wx + 16}" y="${listTop + 5}" width="${ww - 32}" height="${rowH - 10}" rx="2" fill="none" stroke="${theme.amber}" stroke-width="1.6"/>
  </g>`);

  return c.finish(`${L.sectionProfile}: ${fields.map((f) => `${f.label} — ${f.value}`).join('; ')}`);
}

/* ---------- 3. EQUIPPED SKILLS — Active Amber Equipment Circle + Pop-Out Window ---------- */

function stackCard(theme, lang) {
  const L = config[lang];
  const groups = L.stackGroups;
  const h = 362;
  const c = aincradCanvas(1280, h, theme, { framed: false, sheen: false });

  const menuX = 48;
  const menuY = 64;
  c.add(saoCircleButton(theme, menuX, menuY, 24, 'skills', { active: true }));
  c.add(`<polygon points="${menuX + 36},${menuY - 10} ${menuX + 52},${menuY} ${menuX + 36},${menuY + 10}" fill="${theme.amber}"/>`);

  const wx = 116;
  const ww = 1162;
  c.add(saoPopoutWindow(theme, wx, 6, ww, h - 12));
  c.add(c.text(wx + 38, 45, L.sectionStack, { size: 24, weight: 700, fill: theme.text, spacing: 1 }));
  c.add(c.text(wx + ww - 22, 44, L.sectionStackSub, { size: 15.5, weight: 600, fill: theme.muted, anchor: 'end', spacing: 1.3 }));

  const boxes = [
    { x: wx + 18, y: 74, w: 644, h: 126 },
    { x: wx + 678, y: 74, w: 466, h: 126 },
    { x: wx + 18, y: 214, w: 644, h: 122 },
    { x: wx + 678, y: 214, w: 466, h: 122 },
  ];

  groups.forEach((g, gi) => {
    const b = boxes[gi];
    c.add(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="2" fill="${theme.panelAlt}" stroke="${theme.divider}" stroke-width="1"/>`);
    c.add(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="3.5" fill="${gi === 0 ? theme.amber : gi === 1 ? theme.blue : theme.hpDark}" opacity="0.88"/>`);
    c.add(c.text(b.x + 18, b.y + 32, g.title, { size: 16.5, weight: 700, fill: theme.sub, spacing: 1.2 }));

    let cx = b.x + 16;
    const cy = b.y + 52;
    g.items.forEach((item) => {
      const chipW = Math.round(strUnits(item) * 8.6 + 46);
      c.add(`<rect x="${cx}" y="${cy}" width="${chipW}" height="46" rx="2" fill="${theme.panelBg}" stroke="${theme.panelStroke}" stroke-width="1"/>`);
      c.add(`<circle cx="${cx + 21}" cy="${cy + 23}" r="13.5" fill="${theme.panelAlt}" stroke="${theme.circleOuter}" stroke-width="1.1"/>`);
      c.add(vectorIcon(item, cx + 12.5, cy + 14.5, 17, theme.circleIcon));
      c.add(c.text(cx + 41, cy + 29, item, { size: 17.5, weight: 600, fill: theme.text }));
      cx += chipW + 8;
    });
  });

  return c.finish(`${L.sectionStack}: ${groups.flatMap((g) => g.items).join(', ')}`);
}

/* ---------- 4. PLAYER STATUS & SKILL PROFICIENCY (2 Side-by-Side SAO Dialogs) ---------- */

function streaks() {
  const days = (data.weeks || []).flat();
  let longest = [];
  let run = [];
  for (const d of days) {
    run = d.count ? [...run, d] : [];
    if (run.length > longest.length) longest = run;
  }
  const past = days.at(-1)?.count ? days : days.slice(0, -1);
  let start = past.length;
  while (start && past[start - 1].count) start--;
  return { longest, current: past.slice(start) };
}

function statusCard(theme, lang) {
  const L = config[lang];
  const { longest } = streaks();
  const c = aincradCanvas(630, 386, theme);

  c.def(`<linearGradient id="stGlint" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="#fff" stop-opacity="0"/><stop offset="50%" stop-color="#fff" stop-opacity=".55"/><stop offset="100%" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  c.css(`.st-glint{animation:stGlint 5.4s ease-in-out infinite}@keyframes stGlint{0%{transform:translateX(-80px)}45%,100%{transform:translateX(350px)}}`);

  c.add(`<rect x="8" y="8" width="614" height="50" rx="2" fill="${theme.panelAlt}"/>`);
  c.add(`<line x1="8" y1="58" x2="622" y2="58" stroke="${theme.divider}" stroke-width="1"/>`);
  c.add(`<rect x="24" y="24" width="4.5" height="18" rx="1" fill="${theme.amber}"/>`);
  c.add(c.text(38, 40, L.sectionTelemetry, { size: 22.5, weight: 700, fill: theme.text, spacing: 0.9 }));
  c.add(c.text(602, 39, 'GITHUB STATUS', { size: 15, weight: 600, fill: theme.muted, anchor: 'end', spacing: 1.2 }));

  // Mini Stepped HP/Contributions Bar
  c.add(c.text(28, 94, lang === 'ja' ? '年間コントリビューション' : 'YEARLY CONTRIBUTIONS', { size: 17, weight: 600, fill: theme.sub, spacing: 0.9 }));
  c.add(c.text(602, 94, `${fmt(data.total)} PTS`, { size: 23, weight: 700, fill: theme.hpDark, anchor: 'end' }));
  c.add(`<polygon points="28,106 602,106 590,124 466,124 454,136 28,136" fill="${theme.hpHousing}"/>`);
  c.add(`<polygon points="32,110 546,110 536,120 464,120 452,132 32,132" fill="url(#hpG)"/>`);

  const rows = [
    [lang === 'ja' ? '公開リポジトリ' : 'Public Repositories', data.stats.repos, 12, theme.blue],
    [lang === 'ja' ? '獲得スター数' : 'Total Stars Earned', data.stats.stars, 20, theme.amber],
    [lang === 'ja' ? 'プルリクエスト' : 'Pull Requests', data.stats.pullRequests, 15, theme.hpDark],
    [lang === 'ja' ? '最長連続ストリーク' : 'Longest Streak', `${longest.length}d`, 14, theme.blue, longest.length],
  ];

  rows.forEach(([label, val, cap, col, raw], i) => {
    const y = 156 + i * 52;
    const numeric = raw ?? Number(val || 0);
    const fillW = Math.round(238 * Math.min(1, Math.max(0.15, numeric / cap)));
    const cid = `sb${i}`;
    c.def(`<clipPath id="${cid}"><rect x="282" y="${y + 14}" width="${fillW}" height="14" rx="2"/></clipPath>`);

    c.add(`<rect x="24" y="${y}" width="582" height="42" rx="2" fill="${i % 2 === 0 ? theme.panelAlt : theme.panelBg}" stroke="${theme.divider}" stroke-width="0.9"/>`);
    c.add(`<circle cx="42" cy="${y + 21}" r="5" fill="${col}"/>`);
    c.add(c.text(58, y + 27.5, label, { size: 19, weight: 600, fill: theme.text }));
    c.add(`<rect x="282" y="${y + 14}" width="238" height="14" rx="2" fill="${theme.track}"/>`);
    c.add(`<g clip-path="url(#${cid})"><rect x="282" y="${y + 14}" width="${fillW}" height="14" rx="2" fill="${col}"/><rect class="st-glint" x="282" y="${y + 13}" width="64" height="16" fill="url(#stGlint)" style="animation-delay:${i * 0.6}s"/></g>`);
    c.add(c.text(592, y + 28, String(val), { size: 21, weight: 700, fill: col, anchor: 'end' }));
  });

  return c.finish(`${L.sectionTelemetry}: ${data.total} contributions, ${data.stats.repos} repos, ${data.stats.stars} stars`);
}

function languageShares() {
  const excluded = new Set((config.excludeLanguages ?? []).map((s) => s.toLowerCase()));
  const sorted = Object.entries(data.languages || {})
    .filter(([name]) => !excluded.has(name.toLowerCase()))
    .sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 5);
  const rest = sorted.slice(5).reduce((sum, [, v]) => sum + v, 0);
  if (rest) top.push(['Other', rest]);
  const total = top.reduce((sum, [, v]) => sum + v, 0);
  if (!total) return [];
  return top.map(([name, v]) => ({ name, pct: (v / total) * 100 }));
}

function languageCard(theme, lang) {
  const L = config[lang];
  const shares = languageShares();
  const c = aincradCanvas(630, 386, theme);

  c.add(`<rect x="8" y="8" width="614" height="50" rx="2" fill="${theme.panelAlt}"/>`);
  c.add(`<line x1="8" y1="58" x2="622" y2="58" stroke="${theme.divider}" stroke-width="1"/>`);
  c.add(`<rect x="24" y="24" width="4.5" height="18" rx="1" fill="${theme.amber}"/>`);
  c.add(c.text(38, 40, L.sectionLanguages, { size: 22.5, weight: 700, fill: theme.text, spacing: 0.9 }));
  c.add(c.text(602, 39, 'SKILL PROFICIENCY', { size: 15, weight: 600, fill: theme.muted, anchor: 'end', spacing: 1.2 }));

  shares.forEach((s, i) => {
    const y = 74 + i * 49;
    const col = theme.langPalette[i % theme.langPalette.length];
    const isTop = i === 0;
    const barMax = 286;
    const barW = Math.max(12, Math.round((barMax * s.pct) / 100));

    c.add(`<rect x="24" y="${y}" width="582" height="40" rx="2" fill="${isTop ? theme.amberSoft : i % 2 === 0 ? theme.panelBg : theme.panelAlt}" stroke="${isTop ? theme.amber : theme.divider}" stroke-width="${isTop ? 1.3 : 0.9}"/>`);
    c.add(`<circle cx="43" cy="${y + 20}" r="5.5" fill="${col}"/>`);
    c.add(c.text(58, y + 26.5, s.name, { size: 19.5, weight: isTop ? 700 : 600, fill: theme.text }));
    c.add(`<rect x="230" y="${y + 13}" width="${barMax}" height="14" rx="2" fill="${theme.track}"/>`);
    c.add(`<rect x="230" y="${y + 13}" width="${barW}" height="14" rx="2" fill="${col}"/>`);
    for (let t = 1; t < 10; t++) {
      c.add(`<line x1="${230 + t * 28.6}" y1="${y + 13}" x2="${230 + t * 28.6}" y2="${y + 27}" stroke="${theme.panelBg}" stroke-width="1.3" opacity="0.65"/>`);
    }
    c.add(c.text(592, y + 26.5, s.pct < 1 ? '<1%' : `${Math.round(s.pct)}%`, { size: 20, weight: 700, fill: isTop ? theme.amberDeep : theme.sub, anchor: 'end' }));
  });

  return c.finish(`${L.sectionLanguages}: ${shares.map((s) => `${s.name} ${Math.round(s.pct)}%`).join(', ')}`);
}

/* ---------- 5. ACTIVITY TIMELINE — Aincrad 12-Month Pulse ---------- */

const fmtDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const fmtRange = (run) => (!run.length ? '—' : run.length === 1 ? fmtDate(run[0].date) : `${fmtDate(run[0].date)} – ${fmtDate(run.at(-1).date)}`);

function timelineCard(theme, lang) {
  const L = config[lang];
  const { longest, current } = streaks();
  const c = aincradCanvas(1280, 304, theme);

  c.css(`.scan{animation:scan 7.8s linear infinite}@keyframes scan{0%{transform:translateX(0);opacity:0}8%{opacity:1}88%{opacity:1}100%{transform:translateX(840px);opacity:0}}`);
  c.def(`<linearGradient id="scanA" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="${theme.amber}" stop-opacity="0"/><stop offset="85%" stop-color="${theme.amber}" stop-opacity="0.22"/><stop offset="100%" stop-color="${theme.amber}" stop-opacity="0.85"/></linearGradient>`);

  c.add(`<rect x="8" y="8" width="1264" height="50" rx="2" fill="${theme.panelAlt}"/>`);
  c.add(`<line x1="8" y1="58" x2="1272" y2="58" stroke="${theme.divider}" stroke-width="1"/>`);
  c.add(`<rect x="24" y="24" width="4.5" height="18" rx="1" fill="${theme.amber}"/>`);
  c.add(c.text(38, 40, L.sectionTimeline, { size: 23, weight: 700, fill: theme.text, spacing: 1 }));
  c.add(c.text(1248, 39, L.sectionTimelineSub, { size: 15.5, weight: 600, fill: theme.muted, anchor: 'end', spacing: 1.3 }));

  const weeks = (data.weeks || []).slice(-52);
  const weekTotals = weeks.map((w) => ({
    start: w[0]?.date || '',
    total: w.reduce((s, d) => s + (d.count || 0), 0),
    hasStreak: w.some((d) => longest.some((ld) => ld.date === d.date)),
  }));
  const maxW = Math.max(1, ...weekTotals.map((w) => w.total));

  const baseY = 224;
  const chartH = 122;
  c.add(`<line x1="32" y1="${baseY}" x2="874" y2="${baseY}" stroke="${theme.divider}" stroke-width="1.2"/>`);
  c.add(`<line x1="32" y1="${baseY - 61}" x2="874" y2="${baseY - 61}" stroke="${theme.divider}" stroke-width="0.9" stroke-dasharray="3 6"/>`);

  weekTotals.forEach((wk, i) => {
    const x = 40 + i * 16;
    const barH = wk.total > 0 ? Math.max(10, Math.round((wk.total / maxW) * chartH)) : 4;
    const col = wk.hasStreak ? theme.hpDark : wk.total >= maxW * 0.65 ? theme.amber : wk.total > 0 ? theme.blue : theme.track;
    c.add(`<rect x="${x}" y="${baseY - barH}" width="10" height="${barH}" rx="1.5" fill="${col}"/>`);
    if (wk.start) {
      const dt = new Date(`${wk.start}T00:00:00Z`);
      if (i > 0 && dt.getUTCDate() <= 7 && i < weekTotals.length - 2) {
        c.add(c.text(x, 248, dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase(), { size: 14.5, weight: 600, fill: theme.muted }));
      }
    }
  });

  c.add(`<rect class="scan" x="32" y="88" width="48" height="138" fill="url(#scanA)"/>`);

  c.add(`<rect x="34" y="266" width="12" height="12" rx="1.5" fill="${theme.hpDark}"/>`);
  c.add(c.text(54, 277, lang === 'ja' ? '最長連続期間' : 'Longest streak window', { size: 16, fill: theme.sub }));
  c.add(`<rect x="248" y="266" width="12" height="12" rx="1.5" fill="${theme.amber}"/>`);
  c.add(c.text(268, 277, lang === 'ja' ? 'ピーク活動週' : 'Peak activity week', { size: 16, fill: theme.sub }));

  c.add(`<line x1="900" y1="76" x2="900" y2="282" stroke="${theme.divider}" stroke-width="1.2"/>`);
  const statsList = [
    [lang === 'ja' ? '年間貢献数' : 'TOTAL CONTRIBUTIONS', fmt(data.total), lang === 'ja' ? '過去12か月' : 'Past 12 months', theme.blue],
    [lang === 'ja' ? '現在の連続日数' : 'CURRENT STREAK', `${current.length} ${lang === 'ja' ? '日' : 'days'}`, fmtRange(current), theme.hpDark],
    [lang === 'ja' ? '最長連続記録' : 'LONGEST STREAK', `${longest.length} ${lang === 'ja' ? '日' : 'days'}`, fmtRange(longest), theme.amber],
  ];
  statsList.forEach(([label, val, sub, col], i) => {
    const y = 80 + i * 68;
    c.add(`<rect x="920" y="${y}" width="332" height="58" rx="2" fill="${i % 2 === 0 ? theme.panelAlt : theme.panelBg}" stroke="${theme.divider}" stroke-width="0.9"/>`);
    c.add(`<rect x="920" y="${y}" width="4.5" height="58" rx="1" fill="${col}"/>`);
    c.add(c.text(938, y + 25, label, { size: 15, weight: 700, fill: theme.sub, spacing: 0.8 }));
    c.add(c.text(938, y + 47, sub, { size: 15, fill: theme.muted }));
    c.add(c.text(1238, y + 38, val, { size: 28, weight: 700, fill: col, anchor: 'end' }));
  });

  return c.finish(`${L.sectionTimeline}: ${fmt(data.total)} contributions, longest streak ${longest.length} days`);
}

/* ---------- 6. SELECTED PROJECTS — Uniform 6 Clickable Aincrad Quest Cards ---------- */

function projectsBanner(theme, lang) {
  const L = config[lang];
  const c = aincradCanvas(1280, 82, theme, { framed: false, sheen: false });
  const menuX = 48;
  const cy = 41;
  c.add(saoCircleButton(theme, menuX, cy, 22, 'quest', { active: true }));
  c.add(`<polygon points="${menuX + 34},${cy - 9} ${menuX + 49},${cy} ${menuX + 34},${cy + 9}" fill="${theme.amber}"/>`);
  c.add(`<rect x="116" y="8" width="1162" height="66" rx="3" fill="${theme.outerBg}" stroke="${theme.outerStroke}" stroke-width="1.3"/>`);
  c.add(`<rect x="122" y="14" width="1150" height="54" rx="2" fill="${theme.panelBg}" stroke="${theme.panelStroke}" stroke-width="1"/>`);
  c.add(`<rect x="138" y="31" width="4.5" height="20" rx="1" fill="${theme.amber}"/>`);
  c.add(c.text(156, 49, L.sectionProjects, { size: 24, weight: 700, fill: theme.text, spacing: 1 }));
  c.add(c.text(1252, 48, L.sectionProjectsSub, { size: 16, weight: 600, fill: theme.muted, anchor: 'end', spacing: 1.1 }));
  return c.finish(L.sectionProjects);
}

const LANG_COLORS = {
  JavaScript: '#EBA600',
  Rust: '#D96B27',
  TypeScript: '#3178C6',
  Python: '#3572A5',
};

function projectCard(theme, p, idx, lang) {
  const L = config[lang];
  const c = aincradCanvas(630, 302, theme);
  const indexLabel = String(idx + 1).padStart(2, '0');
  const stars = data.repoStars?.[p.repo] ?? 0;

  // Uniform Clean Header across all 6 projects
  c.add(`<rect x="8" y="8" width="614" height="62" rx="2" fill="${theme.panelAlt}"/>`);
  c.add(`<line x1="8" y1="70" x2="622" y2="70" stroke="${theme.divider}" stroke-width="1.1"/>`);

  c.add(`<circle cx="42" cy="39" r="19" fill="${theme.panelBg}" stroke="${theme.circleOuter}" stroke-width="1.5"/>`);
  c.add(c.text(42, 45.5, indexLabel, { size: 17.5, weight: 700, fill: theme.sub, anchor: 'middle' }));
  c.add(c.text(74, 48, p.name, { size: 27, weight: 700, fill: theme.text, spacing: 0.4 }));

  if (stars > 0) {
    c.add(`<rect x="534" y="22" width="70" height="34" rx="2" fill="${theme.panelBg}" stroke="${theme.panelStroke}" stroke-width="1"/>`);
    c.add(`<path d="M551 31.5l2.2 4.4 4.9.7-3.5 3.5.8 4.9-4.4-2.3-4.4 2.3.8-4.9-3.5-3.5 4.9-.7z" fill="${theme.amber}"/>`);
    c.add(c.text(582, 45.5, String(stars), { size: 19, weight: 700, fill: theme.text, anchor: 'middle' }));
  }

  // Larger, Effortlessly Readable 3-Line Description
  const desc = p.description[lang];
  const lines = wrapText(desc, lang === 'ja' ? 46 : 48, 3);
  lines.forEach((line, i) => {
    c.add(c.text(26, 108 + i * 29, line, { size: lang === 'ja' ? 18.5 : 20, weight: 400, fill: theme.sub }));
  });

  // Clean SAO Item Tags
  let tx = 26;
  p.tags.slice(0, 3).forEach((tag) => {
    const tw = Math.round(strUnits(tag) * 9.6 + 28);
    c.add(`<rect x="${tx}" y="198" width="${tw}" height="32" rx="2" fill="${theme.panelAlt}" stroke="${theme.divider}" stroke-width="1"/>`);
    c.add(c.text(tx + tw / 2, 219.5, tag, { size: 16, weight: 600, fill: theme.sub, anchor: 'middle', spacing: 0.4 }));
    tx += tw + 10;
  });

  // Bottom Action Bar with Blue Confirm Circle
  c.add(`<line x1="24" y1="246" x2="606" y2="246" stroke="${theme.divider}" stroke-width="1"/>`);
  c.add(`<circle cx="34" cy="272" r="6" fill="${LANG_COLORS[p.language] ?? theme.blue}"/>`);
  c.add(c.text(50, 278.5, p.language, { size: 19.5, weight: 600, fill: theme.text }));

  const actX = lang === 'ja' ? 468 : 494;
  c.add(saoConfirmCircle(theme, actX, 272, 10.5, theme.blue));
  c.add(c.text(actX + 20, 278.5, L.openLabel, { size: 18, weight: 700, fill: theme.blue, spacing: 0.8 }));
  c.add(`<polygon class="glide" points="594,266 603,272 594,278" fill="${theme.amber}"/>`);

  return c.finish(`${p.name}: ${desc}`);
}

/* ---------- 7. CONNECT BAR — 4 Clickable SAO Menu Ring Cards ---------- */

const LINKS = [
  ['github', 'GitHub'],
  ['linkedin', 'LinkedIn'],
  ['email', 'Email'],
  ['facebook', 'Facebook'],
];

function linkCard(theme, key, label, index) {
  const c = aincradCanvas(300, 94, theme, { sheen: false });
  const isAmber = index % 2 === 1;
  c.add(saoCircleButton(theme, 50, 47, 21, key, { active: isAmber, color: isAmber ? null : theme.blue }));
  c.add(c.text(92, 55, label, { size: 24, weight: 700, fill: theme.text, spacing: 0.5 }));
  c.add(`<polygon class="glide" points="264,40 274,47 264,54" fill="${theme.amber}"/>`);
  return c.finish(label);
}

/* ---------- 8. FOOTER — Clean Minimalist Quote Bar ---------- */

function footerCard(theme, lang) {
  const L = config[lang];
  const c = aincradCanvas(1280, 124, theme, { sheen: false });
  c.def(`<linearGradient id="fLineL" gradientUnits="userSpaceOnUse" x1="60" y1="36" x2="616" y2="36"><stop offset="0%" stop-color="${theme.amber}" stop-opacity="0"/><stop offset="70%" stop-color="${theme.divider}" stop-opacity="1"/><stop offset="100%" stop-color="${theme.amber}" stop-opacity="1"/></linearGradient>`);
  c.def(`<linearGradient id="fLineR" gradientUnits="userSpaceOnUse" x1="664" y1="36" x2="1220" y2="36"><stop offset="0%" stop-color="${theme.amber}" stop-opacity="1"/><stop offset="30%" stop-color="${theme.divider}" stop-opacity="1"/><stop offset="100%" stop-color="${theme.amber}" stop-opacity="0"/></linearGradient>`);

  c.add(`<line x1="60" y1="36" x2="616" y2="36" stroke="url(#fLineL)" stroke-width="1.5"/>`);
  c.add(`<line x1="664" y1="36" x2="1220" y2="36" stroke="url(#fLineR)" stroke-width="1.5"/>`);
  c.add(saoConfirmCircle(theme, 640, 36, 9.5, theme.amber));
  c.add(`<circle class="breathe" cx="640" cy="36" r="3.2" fill="${theme.hpLight}"/>`);

  c.add(c.text(640, 84, `“${L.quote}”`, { size: 22, weight: 600, fill: theme.text, anchor: 'middle', spacing: 0.3 }));

  return c.finish(L.quote);
}

/* ---------- Render All Cards & Write README.md + README.ja.md ---------- */

const cards = [
  ['header-en', (t) => heroCard(t, 'en')],
  ['header-ja', (t) => heroCard(t, 'ja')],
  ['lang-en-active', (t) => langPill(t, { code: 'EN', label: 'English', active: true })],
  ['lang-ja-switch', (t) => langPill(t, { code: 'JP', label: '日本語版へ切替', active: false })],
  ['lang-en-switch', (t) => langPill(t, { code: 'EN', label: 'English Version', active: false })],
  ['lang-ja-active', (t) => langPill(t, { code: 'JP', label: '日本語版', active: true })],
  ['about-en', (t) => profileCard(t, 'en')],
  ['about-ja', (t) => profileCard(t, 'ja')],
  ['stack-en', (t) => stackCard(t, 'en')],
  ['stack-ja', (t) => stackCard(t, 'ja')],
  ['stats-en', (t) => statusCard(t, 'en')],
  ['stats-ja', (t) => statusCard(t, 'ja')],
  ['languages-en', (t) => languageCard(t, 'en')],
  ['languages-ja', (t) => languageCard(t, 'ja')],
  ['streak-en', (t) => timelineCard(t, 'en')],
  ['streak-ja', (t) => timelineCard(t, 'ja')],
  ['projects-en', (t) => projectsBanner(t, 'en')],
  ['projects-ja', (t) => projectsBanner(t, 'ja')],
  ...config.projects.slice(0, 6).flatMap((p, i) => [
    [`project-${i + 1}-en`, (t) => projectCard(t, p, i, 'en')],
    [`project-${i + 1}-ja`, (t) => projectCard(t, p, i, 'ja')],
  ]),
  ...LINKS.map(([key, label], i) => [`link-${key}`, (t) => linkCard(t, key, label, i)]),
  ['footer-en', (t) => footerCard(t, 'en')],
  ['footer-ja', (t) => footerCard(t, 'ja')],
];

const outDir = new URL('profile/cards/', root);
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
const labels = {};
const hashes = {};

for (const [name, draw] of cards) {
  for (const [mode, theme] of Object.entries(THEMES)) {
    const svg = await draw(theme);
    if (!svg.startsWith('<svg ') || !svg.trimEnd().endsWith('</svg>')) {
      throw new Error(`Invalid SVG generated for ${name}-${mode}`);
    }
    labels[name] = svg.match(/aria-label="([^"]*)"/)[1];
    hashes[`${name}-${mode}`] = createHash('sha1').update(svg).digest('hex').slice(0, 8);
    await writeFile(new URL(`${name}-${mode}.svg`, outDir), svg);
  }
}

const picture = (name, width, attrs = '') =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg?v=${hashes[`${name}-dark`]}"><img src="profile/cards/${name}-light.svg?v=${hashes[`${name}-light`]}"${width ? ` width="${width}"` : ''}${attrs} alt="${labels[name]}"></picture>`;
const linked = (name, width, url, attrs = '') => (url ? `<a href="${esc(url)}">${picture(name, width, attrs)}</a>` : picture(name, width, attrs));
const row = (align, ...items) => `<p align="${align}">\n${items.join('\n')}\n</p>`;

const href = (key) => {
  const value = config.links[key];
  return key === 'email' && value ? `mailto:${value}` : value;
};

function buildReadme(lang) {
  const isJa = lang === 'ja';
  const langBar = isJa
    ? row(
        'right',
        linked('lang-en-switch', null, `https://github.com/${config.username}`, ' height="42"'),
        '&nbsp;',
        picture('lang-ja-active', null, ' height="42"'),
      )
    : row(
        'right',
        picture('lang-en-active', null, ' height="42"'),
        '&nbsp;',
        linked('lang-ja-switch', null, './README.ja.md', ' height="42"'),
      );

  const projectItems = config.projects.slice(0, 6).map((p, i) => linked(`project-${i + 1}-${lang}`, '49%', p.url));
  const projectRows = [];
  for (let i = 0; i < projectItems.length; i += 2) {
    projectRows.push(row('center', ...projectItems.slice(i, i + 2)));
  }

  return (
    [
      '<!-- Generated by profile/render.mjs. Edit profile/config.json, not this file. -->',
      row('center', picture(`header-${lang}`, '100%')),
      langBar,
      row('center', picture(`about-${lang}`, '100%')),
      row('center', picture(`stack-${lang}`, '100%')),
      row('center', picture(`stats-${lang}`, '49%'), picture(`languages-${lang}`, '49%')),
      row('center', picture(`streak-${lang}`, '100%')),
      row('center', picture(`projects-${lang}`, '100%')),
      ...projectRows,
      row('center', ...LINKS.map(([key]) => linked(`link-${key}`, '23%', href(key)))),
      row('center', picture(`footer-${lang}`, '100%')),
    ].join('\n\n') + '\n'
  );
}

await writeFile(new URL('README.md', root), buildReadme('en'));
await writeFile(new URL('README.ja.md', root), buildReadme('ja'));
console.log(`Rendered ${cards.length * 2} high-legibility Aincrad SAO cards (dark + light, EN + JA) and updated README.md + README.ja.md.`);
