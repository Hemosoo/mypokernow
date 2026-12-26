import type { TableAppearance, TableEmblem } from '../types';
import { darken, lighten, luminance, metal, mix, rgba, safeHex, shade, svgDataUrl } from '../rendering/color';
import { PAW, bone, paw } from '../rendering/puppy-art';
import { BLOSSOM, BOLT, CHIP_MARK, COIN, SIGIL, blossom, fallingPetal } from '../rendering/motifs';
import { YARN, catPaw, yarn } from '../rendering/cat-art';

/**
 * The table, drawn rather than photographed: padded leather rail with twin
 * stitching, a polished inlay, worsted felt lit from above, a betting line,
 * five card boxes and a recessed pot well.
 *
 * Coordinates match the artwork PokerNow positions its seats against
 * (1889 × 892 landscape, 540 × 859 portrait), so every seat, card and chip
 * lands where the game expects.
 */
const n = (value: number): string => Number(value.toFixed(1)).toString();
const escape = (value: string): string => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]!));

interface Materials {
  felt: string; feltHigh: string; feltLow: string; feltLine: string; feltMark: string;
  rail: string; railHigh: string; railLow: string; thread: string;
  deep: string; low: string; mid: string; high: string; spec: string;
}

function materials(table: TableAppearance): Materials {
  const felt = safeHex(table.feltColor, '#0e5a41'), rail = safeHex(table.railColor, '#1c1613');
  const trim = metal(safeHex(table.trimColor, '#d4b274'));
  return {
    felt, feltHigh: shade(felt, 0.085), feltLow: shade(felt, -0.11), feltLine: lighten(felt, luminance(felt) > 0.3 ? 0.4 : 0.3), feltMark: lighten(felt, 0.13),
    rail, railHigh: lighten(rail, 0.16), railLow: darken(rail, 0.5), thread: mix(rail, trim.high, 0.55),
    ...trim,
  };
}

// Drawn large from art one unit wide: an outline left to itself would be one unit wide too, and bury the shape.
const EMBLEMS: Record<Exclude<TableEmblem, 'none'>, string> = {
  spade: '<path d="M0-26C3-19 25-5 25 8C25 16 19 20 13.5 20C8.5 20 4.5 17.5 2 13.5C3 19 5 23 9.5 26L-9.5 26C-5 23-3 19-2 13.5C-4.5 17.5-8.5 20-13.5 20C-19 20-25 16-25 8C-25-5-3-19 0-26Z"/>',
  crown: '<path d="M-24 17L-28-9L-14 3L0-17L14 3L28-9L24 17Z"/><circle cx="-28" cy="-13" r="3.4"/><circle cx="0" cy="-21" r="3.8"/><circle cx="28" cy="-13" r="3.4"/><rect x="-24" y="20" width="48" height="4.6" rx="2.3"/>',
  laurel: '<g fill="none" stroke-width="2.4" stroke-linecap="round"><path d="M-6 24C-22 18-30 4-28-14"/><path d="M6 24C22 18 30 4 28-14"/></g><g><ellipse cx="-27" cy="-9" rx="3.2" ry="7" transform="rotate(-12 -27 -9)"/><ellipse cx="-25.5" cy="3" rx="3.2" ry="7" transform="rotate(-38 -25.5 3)"/><ellipse cx="-19" cy="13.5" rx="3.2" ry="7" transform="rotate(-62 -19 13.5)"/><ellipse cx="27" cy="-9" rx="3.2" ry="7" transform="rotate(12 27 -9)"/><ellipse cx="25.5" cy="3" rx="3.2" ry="7" transform="rotate(38 25.5 3)"/><ellipse cx="19" cy="13.5" rx="3.2" ry="7" transform="rotate(62 19 13.5)"/><path d="M0-13C1.6-9.4 12.5-2.6 12.5 4C12.5 8 9.5 10 6.8 10C4.2 10 2.2 8.8 1 6.8C1.5 9.6 2.5 11.6 4.8 13L-4.8 13C-2.5 11.6-1.5 9.6-1 6.8C-2.2 8.8-4.2 10-6.8 10C-9.5 10-12.5 8-12.5 4C-12.5-2.6-1.6-9.4 0-13Z"/></g>',
  paw: `<g transform="translate(0 -4) scale(64)" stroke="none">${PAW}</g>`,
  blossom: `<g transform="scale(60)" stroke="none">${BLOSSOM}</g><circle r="4.2"/>`,
  bolt: `<g transform="scale(58)" stroke="none">${BOLT}</g>`,
  coin: `<g transform="scale(58)" stroke="none">${COIN.replace('fill-opacity=".45"', 'fill="#000" fill-opacity=".34"')}</g>`,
  sigil: `<g transform="scale(62)" stroke-width=".07">${SIGIL}</g>`,
  chip: `<g transform="scale(56)" stroke="none">${CHIP_MARK}</g>`,
  yarn: `<g transform="scale(60)" stroke-width=".05"><circle r=".42" stroke="none"/><g stroke="#000" stroke-opacity=".3">${YARN.replace('<circle r=".42"/>', '')}</g></g>`,
};

function emblem(kind: TableEmblem, x: number, y: number, scale: number, m: Materials): string {
  if (kind === 'none') return '';
  const art = EMBLEMS[kind];
  // Debossed: a dark edge above, a light edge below, tone-on-tone body.
  return `<g transform="translate(${n(x)} ${n(y)}) scale(${scale})">
<g transform="translate(0 -1.2)" fill="#000" stroke="#000" opacity=".2">${art}</g>
<g transform="translate(0 1.2)" fill="${m.feltLine}" stroke="${m.feltLine}" opacity=".22">${art}</g>
<g fill="${m.feltMark}" stroke="${m.feltMark}" opacity=".6">${art}</g></g>`;
}

function inscription(text: string, x: number, y: number, size: number, m: Materials): string {
  const words = text.trim().toUpperCase();
  if (!words) return '';
  const attrs = `x="${n(x)}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-size="${size}" letter-spacing="${n(size * 0.42)}"`;
  return `<text ${attrs} y="${n(y - 0.8)}" fill="#000" opacity=".22">${escape(words)}</text>
<text ${attrs} y="${n(y + 0.8)}" fill="${m.feltLine}" opacity=".2">${escape(words)}</text>
<text ${attrs} y="${n(y)}" fill="${m.feltMark}" opacity=".7">${escape(words)}</text>`;
}

function sharedDefs(m: Materials, feltClip: string): string {
  return `<radialGradient id="felt" cx=".5" cy=".4" r=".72"><stop offset="0" stop-color="${m.feltHigh}"/><stop offset=".5" stop-color="${m.felt}"/><stop offset="1" stop-color="${m.feltLow}"/></radialGradient>
<linearGradient id="rail" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${m.railHigh}"/><stop offset=".3" stop-color="${m.rail}"/><stop offset="1" stop-color="${m.railLow}"/></linearGradient>
<linearGradient id="apron" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${darken(m.rail, 0.35)}"/><stop offset="1" stop-color="#000"/></linearGradient>
<linearGradient id="metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m.low}"/><stop offset=".16" stop-color="${m.spec}"/><stop offset=".3" stop-color="${m.mid}"/><stop offset=".48" stop-color="${m.deep}"/><stop offset=".62" stop-color="${m.high}"/><stop offset=".78" stop-color="${m.spec}"/><stop offset="1" stop-color="${m.low}"/></linearGradient>
<linearGradient id="well" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".46"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>
<filter id="cloth" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".8 1.15" numOctaves="3" seed="11" result="t"/><feColorMatrix in="t" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.5 0 0 0 -.62" result="fibres"/><feComposite in="fibres" in2="SourceAlpha" operator="in"/></filter>
<filter id="grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="4" result="t"/><feColorMatrix in="t" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.3 0 0 0 -.56" result="pores"/><feComposite in="pores" in2="SourceAlpha" operator="in"/></filter>
<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>
<filter id="softer" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="34"/></filter>
<filter id="glint" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="5"/></filter>
<clipPath id="feltClip">${feltClip}</clipPath>
<pattern id="grid" width="64" height="64" patternUnits="userSpaceOnUse"><path d="M0 .5H64M.5 0V64" fill="none" stroke="${m.high}" stroke-opacity=".34" stroke-width="1"/><circle cx=".5" cy=".5" r="2" fill="${m.spec}" fill-opacity=".55"/></pattern>
<pattern id="petalfelt" width="170" height="170" patternUnits="userSpaceOnUse" patternTransform="rotate(8)"><g fill="${m.high}" fill-opacity=".5">${fallingPetal(30, 36, 16, -30)}${fallingPetal(120, 70, 13, 40)}${fallingPetal(70, 140, 15, 110)}${fallingPetal(150, 150, 11, -70)}</g><g fill="${m.high}" fill-opacity=".34">${blossom(96, 22, 20, 12)}${blossom(22, 112, 17, -20)}</g></pattern>
<pattern id="carbonfelt" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="url(#weaveA)"/><rect x="7" y="7" width="7" height="7" fill="url(#weaveA)"/><rect x="7" width="7" height="7" fill="url(#weaveB)"/><rect y="7" width="7" height="7" fill="url(#weaveB)"/></pattern>
<linearGradient id="weaveA" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset=".5" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></linearGradient>
<linearGradient id="weaveB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset=".5" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".65"/></linearGradient>
<linearGradient id="chromering" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef1f7"/><stop offset=".35" stop-color="#6a7080"/><stop offset=".55" stop-color="#cfd4de"/><stop offset="1" stop-color="#4b505c"/></linearGradient>
<linearGradient id="prism" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff5fa2"/><stop offset=".25" stop-color="#ffe066"/><stop offset=".5" stop-color="#5ff2d0"/><stop offset=".75" stop-color="#7d7bff"/><stop offset="1" stop-color="#ff5fa2"/></linearGradient>
<pattern id="tonefelt" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="6" cy="6" r="1.8" fill="${m.high}" fill-opacity=".5"/></pattern>
<pattern id="pixelfelt" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="${m.feltHigh}" fill-opacity=".55"/><rect x="8" y="8" width="4" height="4" fill="${m.feltHigh}" fill-opacity=".55"/><rect x="8" width="4" height="4" fill="${m.feltLow}" fill-opacity=".35"/><rect y="8" width="4" height="4" fill="${m.feltLow}" fill-opacity=".35"/></pattern>
<pattern id="scanfelt" width="8" height="6" patternUnits="userSpaceOnUse"><rect width="8" height="2" fill="#000" fill-opacity=".22"/></pattern>
<pattern id="tracefelt" width="200" height="200" patternUnits="userSpaceOnUse"><g fill="none" stroke="${m.high}" stroke-opacity=".38" stroke-width="2.2" stroke-linejoin="round"><path d="M0 40H60L80 60V130L100 150H200M40 200V170L70 140M120 0V30L140 50H200M0 100H30L45 115V200M150 200V180L170 160H200"/></g><g fill="${m.high}" fill-opacity=".55"><circle cx="70" cy="140" r="5"/><circle cx="60" cy="40" r="4"/><circle cx="140" cy="50" r="4"/><circle cx="30" cy="100" r="4"/><circle cx="170" cy="160" r="4"/></g><g fill="none" stroke="${m.high}" stroke-opacity=".2" stroke-width="1.4"><rect x="150" y="80" width="30" height="30" rx="3"/></g></pattern>
<pattern id="catfelt" width="150" height="150" patternUnits="userSpaceOnUse" patternTransform="rotate(10)"><g fill="${m.feltMark}" fill-opacity=".55">${catPaw(34, 36, 22, -16)}${catPaw(52, 60, 22, -16)}${catPaw(112, 104, 22, 24)}</g><g fill="${m.feltMark}" fill-opacity=".38" stroke="${m.feltLow}" stroke-width=".05">${yarn(114, 32, 26, 0)}${yarn(36, 118, 22, 40)}</g></pattern>
<pattern id="pawfelt" width="150" height="150" patternUnits="userSpaceOnUse" patternTransform="rotate(-12)"><g fill="${m.feltMark}" fill-opacity=".55">${paw(36, 40, 26, -20)}${paw(108, 112, 26, 18)}</g><g fill="${m.feltMark}" fill-opacity=".32">${bone(110, 34, 13, -32)}${bone(36, 116, 13, 28)}</g></pattern>`;
}

function cardBoxes(left: number, top: number, width: number, height: number, gap: number, radius: number, m: Materials): string {
  let boxes = '';
  for (let index = 0; index < 5; index++) {
    const x = left + index * (width + gap);
    boxes += `<rect x="${n(x - 2)}" y="${n(top - 2)}" width="${n(width + 4)}" height="${n(height + 4)}" rx="${radius}" fill="#000" fill-opacity=".07" stroke="${m.feltLine}" stroke-opacity=".22" stroke-width="1.3"/>`;
  }
  return boxes;
}

function potWell(x: number, y: number, width: number, height: number, m: Materials): string {
  const r = height / 2;
  return `<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" rx="${n(r)}" fill="url(#well)"/>
<rect x="${n(x + 0.6)}" y="${n(y + 0.6)}" width="${n(width - 1.2)}" height="${n(height - 1.2)}" rx="${n(r - 0.6)}" fill="none" stroke="${m.high}" stroke-opacity=".34" stroke-width="1.2"/>
<path d="M${n(x + r)} ${n(y + 1.6)}H${n(x + width - r)}" stroke="#000" stroke-opacity=".5" stroke-width="2.2" stroke-linecap="round"/>`;
}

/** Paw prints walking around the rail between the two rows of stitching, toes pointing forward. */
function railPaws(cx: number, cy: number, rx: number, ry: number, m: Materials, cat = false): string {
  let prints = '';
  const count = 34;
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2;
    // Alternate left and right feet a little either side of the centre line.
    const side = index % 2 ? 1 : -1, nx = Math.cos(angle) / rx, ny = Math.sin(angle) / ry, length = Math.hypot(nx, ny);
    const x = cx + Math.cos(angle) * rx + side * 4 * nx / length, y = cy + Math.sin(angle) * ry + side * 4 * ny / length;
    const heading = Math.atan2(Math.cos(angle) * ry, -Math.sin(angle) * rx) * 180 / Math.PI + 90;
    prints += cat ? catPaw(x, y, 8, heading) : paw(x, y, 9, heading);
  }
  return `<g fill="${m.thread}" fill-opacity=".42">${prints}</g>`;
}

/** Blossoms set into the rail between the stitching, every so often. */
function railBlossoms(cx: number, cy: number, rx: number, ry: number, m: Materials): string {
  let flowers = '';
  const count = 18;
  for (let index = 0; index < count; index++) {
    const angle = (index / count) * Math.PI * 2 + 0.09;
    flowers += blossom(cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry, 15, index * 23);
  }
  return `<g fill="${m.high}" fill-opacity=".5">${flowers}</g>`;
}

/** A lit tube around the rail: a soft halo with a bright core. */
function neonTube(shape: (attrs: string) => string, m: Materials): string {
  return `${shape(`fill="none" stroke="${m.high}" stroke-opacity=".55" stroke-width="9" filter="url(#glint)"`)}
${shape(`fill="none" stroke="${m.spec}" stroke-opacity=".95" stroke-width="2.2"`)}`;
}

/** Arcade: a marquee of square bulbs around the rail, alternating gold and magenta. */
function marquee(shape: (attrs: string) => string, m: Materials): string {
  return `${shape(`fill="none" stroke="${m.high}" stroke-opacity=".5" stroke-width="16" stroke-dasharray="10 30" filter="url(#glint)"`)}
${shape(`fill="none" stroke="${m.spec}" stroke-width="9" stroke-dasharray="9 31"`)}
${shape(`fill="none" stroke="#ff4fd8" stroke-width="9" stroke-dasharray="9 31" stroke-dashoffset="20"`)}`;
}

/** Rain District: hazard marks worn into the chrome. */
function hazard(shape: (attrs: string) => string): string {
  return `${shape('fill="none" stroke="#f2b705" stroke-opacity=".75" stroke-width="7" stroke-dasharray="16 16"')}
${shape('fill="none" stroke="#000" stroke-opacity=".35" stroke-width="7" stroke-dasharray="16 16" stroke-dashoffset="16"')}`;
}

/** Breach: a data line around the rail, broken into packets. */
function dataLine(shape: (attrs: string) => string, m: Materials): string {
  return `${shape(`fill="none" stroke="${m.high}" stroke-opacity=".45" stroke-width="8" stroke-dasharray="70 18 8 18" filter="url(#glint)"`)}
${shape(`fill="none" stroke="${m.spec}" stroke-opacity=".9" stroke-width="2" stroke-dasharray="70 18 8 18"`)}`;
}

/** Cat Café: a strand of yarn twisted around the rail. */
function yarnRail(shape: (dy: number, attrs: string) => string, m: Materials): string {
  return `${shape(-3, `fill="none" stroke="${m.high}" stroke-opacity=".55" stroke-width="2.6"`)}${shape(3, `fill="none" stroke="${m.mid}" stroke-opacity=".5" stroke-width="2.6" stroke-dasharray="14 6"`)}`;
}

/** Rain District: sign light from the street pooled in the wet felt. */
function puddles(x: number, y: number, w: number, h: number, m: Materials): string {
  const blob = (fx: number, fy: number, fw: number, fh: number, color: string, opacity: number): string =>
    `<ellipse cx="${n(x + w * fx)}" cy="${n(y + h * fy)}" rx="${n(w * fw)}" ry="${n(h * fh)}" fill="${color}" fill-opacity="${opacity}" filter="url(#softer)"/>`;
  const streak = (fx: number, color: string): string => `<rect x="${n(x + w * fx)}" y="${n(y + h * 0.12)}" width="${n(w * 0.012)}" height="${n(h * 0.62)}" fill="${color}" fill-opacity=".16" filter="url(#soft)"/>`;
  return `<g clip-path="url(#feltClip)">${blob(0.28, 0.72, 0.16, 0.12, m.high, 0.32)}${blob(0.74, 0.28, 0.14, 0.1, '#ffb84a', 0.26)}${blob(0.62, 0.78, 0.09, 0.07, '#4fd8ff', 0.22)}
${streak(0.3, m.high)}${streak(0.73, '#ffb84a')}${streak(0.64, '#4fd8ff')}</g>`;
}

/** Chrome: a polished ring inlaid in the felt around the board, with a faint prism hairline inside it. */
function chromeRing(shape: (dx: number, dy: number, attrs: string) => string, scale: number): string {
  return `${shape(0, -2 * scale, `fill="none" stroke="#000" stroke-opacity=".55" stroke-width="${n(9 * scale)}"`)}
${shape(0, 0, `fill="none" stroke="url(#chromering)" stroke-width="${n(5.5 * scale)}"`)}
${shape(9 * scale, 8 * scale, `fill="none" stroke="url(#prism)" stroke-opacity=".38" stroke-width="${n(1.4 * scale)}"`)}`;
}

/** The felt's own pattern for decorative rooms: paw prints, a lit grid, petals, pixels, traces. */
function feltPattern(motif: TableAppearance['motif'], shape: (attrs: string) => string): string {
  if (motif === 'puppy') return shape('fill="url(#pawfelt)" clip-path="url(#feltClip)" opacity=".5"');
  if (motif === 'neon') return shape('fill="url(#grid)" clip-path="url(#feltClip)" opacity=".42"');
  if (motif === 'sakura') return shape('fill="url(#petalfelt)" clip-path="url(#feltClip)" opacity=".5"');
  if (motif === 'arcade') return `${shape('fill="url(#pixelfelt)" clip-path="url(#feltClip)" opacity=".8"')}${shape('fill="url(#scanfelt)" clip-path="url(#feltClip)" opacity=".7"')}`;
  if (motif === 'breach') return shape('fill="url(#tracefelt)" clip-path="url(#feltClip)" opacity=".75"');
  if (motif === 'cat') return shape('fill="url(#catfelt)" clip-path="url(#feltClip)" opacity=".5"');
  // Anime: a manga screentone of fine dots over the felt.
  if (motif === 'anime') return shape('fill="url(#tonefelt)" clip-path="url(#feltClip)" opacity=".55"');
  // Chrome: a matte carbon-fibre weave.
  if (motif === 'chrome') return shape('fill="url(#carbonfelt)" clip-path="url(#feltClip)" opacity=".9"');
  return '';
}

export function landscapeTableSvg(table: TableAppearance): string {
  const m = materials(table);
  const puppy = table.motif === 'puppy';
  const cx = 945, cy = 418, rx = 600, ry = 292;
  const ellipse = (x: number, y: number, a: number, b: number, attrs: string) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" ${attrs}/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1889 892" width="1889" height="892">
<defs>${sharedDefs(m, ellipse(cx, cy, rx, ry, ''))}
<clipPath id="railClip">${ellipse(cx, cy + 6, 654, 340, '')}</clipPath>
<linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
${ellipse(cx, 540, 730, 322, 'fill="#000" fill-opacity=".62" filter="url(#softer)"')}
${ellipse(cx, cy + 40, 649, 338, 'fill="url(#apron)"')}
${ellipse(cx, cy + 6, 654, 340, 'fill="url(#rail)"')}
<g clip-path="url(#railClip)">
${ellipse(cx, cy + 6, 654, 340, 'fill="#fff" filter="url(#grain)" opacity=".1"')}
${ellipse(cx, cy + 6, 652, 338, `fill="none" stroke="#000" stroke-opacity=".55" stroke-width="16" filter="url(#glint)"`)}
${ellipse(cx, cy - 2, 630, 320, 'fill="none" stroke="url(#sheen)" stroke-width="15" filter="url(#glint)"')}
</g>
${ellipse(cx, cy + 5, 643, 330, `fill="none" stroke="${m.thread}" stroke-opacity=".62" stroke-width="1.7" stroke-dasharray="9 7" stroke-linecap="round"`)}
${ellipse(cx, cy + 1, 619, 310, `fill="none" stroke="${m.thread}" stroke-opacity=".5" stroke-width="1.5" stroke-dasharray="8 7" stroke-linecap="round"`)}
${puppy || table.motif === 'cat' ? railPaws(cx, cy + 3, 631, 320, m, table.motif === 'cat') : ''}
${table.motif === 'cat' ? yarnRail((dy, attrs) => ellipse(cx, cy + 3 + dy, 645, 333, attrs), m) : ''}
${table.motif === 'arcade' ? marquee((attrs) => ellipse(cx, cy + 3, 631, 320, attrs), m) : ''}
${table.motif === 'rain' ? hazard((attrs) => ellipse(cx, cy + 4, 642, 331, attrs)) : ''}
${table.motif === 'breach' ? dataLine((attrs) => ellipse(cx, cy + 3, 631, 320, attrs), m) : ''}
${table.motif === 'sakura' ? railBlossoms(cx, cy + 3, 631, 320, m) : ''}
${table.motif === 'neon' ? neonTube((attrs) => ellipse(cx, cy + 3, 631, 320, attrs), m) : ''}
${ellipse(cx, cy + 1.5, 611, 303, 'fill="#000" fill-opacity=".55"')}
${ellipse(cx, cy, 609, 301, 'fill="url(#metal)"')}
${ellipse(cx, cy, 609, 301, `fill="none" stroke="${m.spec}" stroke-opacity=".55" stroke-width=".8"`)}
${ellipse(cx, cy, rx + 1, ry + 1, 'fill="#000" fill-opacity=".7"')}
${ellipse(cx, cy, rx, ry, 'fill="url(#felt)"')}
${ellipse(cx, cy, rx, ry, 'fill="#fff" filter="url(#cloth)" opacity=".085"')}
${feltPattern(table.motif, (attrs) => ellipse(cx, cy, rx, ry, attrs))}
${table.motif === 'rain' ? puddles(cx - rx, cy - ry, rx * 2, ry * 2, m) : ''}
<g clip-path="url(#feltClip)">
${ellipse(cx, cy, rx + 6, ry + 6, 'fill="none" stroke="#000" stroke-opacity=".62" stroke-width="42" filter="url(#soft)"')}
${ellipse(cx, cy - 8, rx, ry, 'fill="none" stroke="#000" stroke-opacity=".3" stroke-width="10" filter="url(#glint)"')}
${ellipse(cx, 318, 440, 170, 'fill="#fff" fill-opacity=".06" filter="url(#softer)"')}
${table.motif === 'chrome' ? chromeRing((dx, dy, attrs) => ellipse(cx, cy, 523 - dx, 234 - dy, attrs), 1)
    : ellipse(cx, cy, 523, 234, `fill="none" stroke="${m.feltLine}" stroke-opacity=".3" stroke-width="1.6"`)}
${cardBoxes(528.9, 312.2, 153, 187, 13.6, puppy || table.motif === 'cat' ? 20 : table.motif === 'arcade' ? 0 : 13, m)}
${potWell(820, 214, 246, 65, m)}
${emblem(table.emblem, cx, table.inscription.trim() ? 580 : 590, 0.92, m)}
${inscription(table.inscription, cx, 636, 15, m)}
</g>
</svg>`;
}

/** Where PokerNow stands the pot on its upright table (6.7rem, 10.95rem, 3.9 × 1.1rem of a table 28rem tall), in this artwork's units. */
export const PORTRAIT_POT = { x: 205.6, y: 335.9, width: 119.6, height: 33.8 };
export function portraitTableSvg(table: TableAppearance): string {
  const m = materials(table);
  const rect = (x: number, y: number, w: number, h: number, r: number, attrs: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" ${attrs}/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 859" width="540" height="859">
<defs>${sharedDefs(m, rect(57, 82, 388, 648, 54, ''))}
<clipPath id="railClip">${rect(38, 60, 426, 692, 74, '')}</clipPath></defs>
${rect(30, 70, 442, 712, 80, 'fill="#000" fill-opacity=".6" filter="url(#soft)"')}
${rect(40, 70, 422, 694, 74, 'fill="url(#apron)"')}
${rect(38, 60, 426, 692, 74, 'fill="url(#rail)"')}
<g clip-path="url(#railClip)">${rect(38, 60, 426, 692, 74, 'fill="#fff" filter="url(#grain)" opacity=".1"')}
${rect(38, 60, 426, 692, 74, 'fill="none" stroke="#000" stroke-opacity=".5" stroke-width="8" filter="url(#glint)"')}</g>
${rect(43.5, 65.5, 415, 681, 69, `fill="none" stroke="${m.thread}" stroke-opacity=".6" stroke-width="1" stroke-dasharray="5 4" stroke-linecap="round"`)}
${rect(53, 78, 396, 656, 58, 'fill="url(#metal)"')}
${rect(56, 81, 390, 650, 55, 'fill="#000" fill-opacity=".7"')}
${rect(57, 82, 388, 648, 54, 'fill="url(#felt)"')}
${rect(57, 82, 388, 648, 54, 'fill="#fff" filter="url(#cloth)" opacity=".085"')}
${feltPattern(table.motif, (attrs) => rect(57, 82, 388, 648, 54, attrs))}
${table.motif === 'rain' ? puddles(57, 82, 388, 648, m) : ''}
${table.motif === 'neon' ? neonTube((attrs) => rect(46, 70, 410, 672, 64, attrs), m) : ''}
${table.motif === 'arcade' ? marquee((attrs) => rect(46, 70, 410, 672, 64, attrs), m) : ''}
${table.motif === 'rain' ? hazard((attrs) => rect(42, 64, 418, 684, 70, attrs)) : ''}
${table.motif === 'breach' ? dataLine((attrs) => rect(46, 70, 410, 672, 64, attrs), m) : ''}
${table.motif === 'cat' ? yarnRail((dy, attrs) => rect(44, 66 + dy, 414, 680, 68, attrs), m) : ''}
<g clip-path="url(#feltClip)">
${rect(53, 78, 396, 656, 58, 'fill="none" stroke="#000" stroke-opacity=".6" stroke-width="26" filter="url(#soft)"')}
<ellipse cx="251" cy="330" rx="170" ry="210" fill="#fff" fill-opacity=".05" filter="url(#softer)"/>
${table.motif === 'chrome' ? chromeRing((dx, dy, attrs) => rect(78 + dx, 104 + dy, 346 - dx * 2, 604 - dy * 2, 38, attrs), 0.55)
    : rect(78, 104, 346, 604, 38, `fill="none" stroke="${m.feltLine}" stroke-opacity=".28" stroke-width="1.1"`)}
${cardBoxes(67.5, 382, 74.5, 91.1, 6.6, 7, m)}
${potWell(PORTRAIT_POT.x, PORTRAIT_POT.y, PORTRAIT_POT.width, PORTRAIT_POT.height, m)}
${emblem(table.emblem, 251, table.inscription.trim() ? 612 : 622, 0.62, m)}
${inscription(table.inscription, 251, 654, 10, m)}
</g>
</svg>`;
}

/**
 * Chrome's idle motion: light only, on a layer of its own behind PokerNow's
 * seats and cards. A glint runs around the chrome ring, a soft rake of light
 * crosses the weave and the prism hairline breathes. Nothing PokerNow draws or
 * listens to moves. The shapes match the table art exactly.
 */
function idleSvg(width: number, height: number, ring: (attrs: string) => string, felt: (attrs: string) => string, rake: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
<style>
.glint{animation:glint 9s linear infinite}
.rake{animation:rake 13s ease-in-out infinite}
.prism{animation:prism 7s ease-in-out infinite}
@keyframes glint{to{stroke-dashoffset:-1000}}
@keyframes rake{0%{transform:translateX(-${n(rake)}px)}55%,100%{transform:translateX(${n(width + rake)}px)}}
@keyframes prism{0%,100%{opacity:.05}50%{opacity:.5}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<defs><clipPath id="feltClip">${felt('')}</clipPath>
<linearGradient id="rakeLight" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".07"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<linearGradient id="prism" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff5fa2"/><stop offset=".25" stop-color="#ffe066"/><stop offset=".5" stop-color="#5ff2d0"/><stop offset=".75" stop-color="#7d7bff"/><stop offset="1" stop-color="#ff5fa2"/></linearGradient></defs>
<g clip-path="url(#feltClip)"><g class="rake"><rect x="${n(-rake)}" y="${n(-height * 0.3)}" width="${n(rake)}" height="${n(height * 1.6)}" fill="url(#rakeLight)" transform="rotate(-24 ${n(-rake / 2)} ${n(height / 2)})"/></g></g>
${ring(`class="prism" fill="none" stroke="url(#prism)" stroke-width="${n(width / 900)}"`)}
${ring(`class="glint" pathLength="1000" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="${n(width / 520)}" stroke-linecap="round" stroke-dasharray="34 966"`)}
</svg>`;
}
export const landscapeIdleUrl = (): string => svgDataUrl(idleSvg(1889, 892,
  (attrs) => `<ellipse cx="945" cy="418" rx="523" ry="234" ${attrs}/>`, (attrs) => `<ellipse cx="945" cy="418" rx="600" ry="292" ${attrs}/>`, 420));
export const portraitIdleUrl = (): string => svgDataUrl(idleSvg(540, 859,
  (attrs) => `<rect x="78" y="104" width="346" height="604" rx="38" ${attrs}/>`, (attrs) => `<rect x="57" y="82" width="388" height="648" rx="54" ${attrs}/>`, 200));

export const landscapeTableUrl = (table: TableAppearance): string => svgDataUrl(landscapeTableSvg(table));
export const portraitTableUrl = (table: TableAppearance): string => svgDataUrl(portraitTableSvg(table));

/** A faint woven lattice for the room behind the table; tiles seamlessly. */
export function roomPatternUrl(table: TableAppearance): string {
  const trim = safeHex(table.trimColor, '#d4b274');
  return svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56"><g fill="none" stroke="${trim}" stroke-opacity=".085" stroke-width=".8"><path d="M28 0L56 28L28 56L0 28Z"/><path d="M28 14L42 28L28 42L14 28Z"/></g><g fill="${trim}" fill-opacity=".12"><circle cx="28" cy="28" r="1.1"/><circle cx="0" cy="0" r="1.1"/><circle cx="56" cy="0" r="1.1"/><circle cx="0" cy="56" r="1.1"/><circle cx="56" cy="56" r="1.1"/></g></svg>`);
}

export const tableGlow = (table: TableAppearance): string => rgba(safeHex(table.trimColor, '#d4b274'), 0.09);
