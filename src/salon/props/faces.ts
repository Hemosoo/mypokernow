import { CAP_HEIGHT, glyphs } from '../../rendering/glyphs';
import type { CardIdentity, Rank, Suit } from '../../types';

/**
 * The Salon deck: an original art-deco set painted straight onto canvases. Jumbo indices
 * read across the table; numbers keep their classic pips; the courts are double-ended deco
 * portraits. Nothing is fetched, and only the cards actually on show are ever painted.
 */
export const FACE = { width: 512, height: 716 } as const;
const { width: W, height: H } = FACE;
type Pen = CanvasRenderingContext2D;

const SUITS: Record<Suit, string> = {
  hearts: 'M0 .43C-.07 .35-.5 .07-.5-.17C-.5-.36-.37-.46-.24-.46C-.13-.46-.04-.4 0-.3C.04-.4 .13-.46 .24-.46C.37-.46 .5-.36 .5-.17C.5 .07 .07 .35 0 .43Z',
  diamonds: 'M0-.5C.09-.31 .23-.13 .4 0C.23 .13 .09 .31 0 .5C-.09 .31-.23 .13-.4 0C-.23-.13-.09-.31 0-.5Z',
  spades: 'M0-.5C.06-.38 .5-.1 .5 .14C.5 .3 .39 .38 .27 .38C.17 .38 .09 .33 .04 .25C.06 .36 .1 .44 .19 .5L-.19 .5C-.1 .44-.06 .36-.04 .25C-.09 .33-.17 .38-.27 .38C-.39 .38-.5 .3-.5 .14C-.5-.1-.06-.38 0-.5Z',
  clubs: 'M0-.49A.215 .215 0 0 1 .17-.14A.215 .215 0 1 1 .09 .2C.07 .2 .05 .19 .04 .18C.06 .33 .1 .43 .19 .5L-.19 .5C-.1 .43-.06 .33-.04 .18C-.05 .19-.07 .2-.09 .2A.215 .215 0 1 1-.17-.14A.215 .215 0 0 1 0-.49Z',
};
const PAPER = '#f5f0e4', GOLD = '#b98d3e', PALE = '#e8cf95', NAVY = '#16233f', WINE = '#7d1420', SKIN = '#efcfae', LINE = '#20160f';
export function inkOf(suit: Suit, fourColour: boolean): string {
  if (suit === 'hearts') return '#b1111c';
  if (suit === 'diamonds') return fourColour ? '#1746a8' : '#b1111c';
  return suit === 'clubs' && fourColour ? '#0c6a39' : '#111114';
}

function pip(pen: Pen, suit: Suit, x: number, y: number, size: number, ink: string, flip = false): void {
  pen.save(); pen.translate(x, y); pen.scale(size, flip ? -size : size); pen.fillStyle = ink; pen.fill(new Path2D(SUITS[suit])); pen.restore();
}
function rankMark(pen: Pen, rank: Rank, x: number, y: number, height: number, ink: string, widest: number): void {
  const scale = height / CAP_HEIGHT, letters = rank === '10' ? ['1', '0'] : [rank], tuck = 62;
  let width = 0;
  letters.forEach((letter, index) => { const glyph = glyphs[letter]!; width += index === letters.length - 1 ? glyph.x1 - (index === 0 ? glyph.x0 : 0) : glyph.w - glyph.x0 - tuck; });
  const squeeze = Math.min(1, widest / (width * scale));
  pen.save(); pen.translate(x - (width * scale * squeeze) / 2, y); pen.scale(scale * squeeze, scale); pen.fillStyle = pen.strokeStyle = ink; pen.lineWidth = 16; pen.lineJoin = 'round';
  let cursor = -glyphs[letters[0]!]!.x0;
  for (const letter of letters) { const glyph = glyphs[letter]!, path = new Path2D(glyph.d); pen.save(); pen.translate(cursor, 0); pen.fill(path); pen.stroke(path); pen.restore(); cursor += glyph.w - tuck; }
  pen.restore();
}

/** Columns −1, 0, 1 and rows 0–1 of the middle panel. */
const PIPS: Partial<Record<Rank, [number, number][]>> = {
  '2': [[0, 0], [0, 1]], '3': [[0, 0], [0, 0.5], [0, 1]], '4': [[-1, 0], [1, 0], [-1, 1], [1, 1]], '5': [[-1, 0], [1, 0], [0, 0.5], [-1, 1], [1, 1]],
  '6': [[-1, 0], [1, 0], [-1, 0.5], [1, 0.5], [-1, 1], [1, 1]], '7': [[-1, 0], [1, 0], [0, 0.25], [-1, 0.5], [1, 0.5], [-1, 1], [1, 1]],
  '8': [[-1, 0], [1, 0], [0, 0.25], [-1, 0.5], [1, 0.5], [0, 0.75], [-1, 1], [1, 1]], '9': [[-1, 0], [1, 0], [-1, 0.333], [1, 0.333], [0, 0.5], [-1, 0.667], [1, 0.667], [-1, 1], [1, 1]],
  '10': [[-1, 0], [1, 0], [0, 0.167], [-1, 0.333], [1, 0.333], [-1, 0.667], [1, 0.667], [0, 0.833], [-1, 1], [1, 1]],
};

const shape = (pen: Pen, d: string, fill?: string, stroke?: string, width = 2.4): void => {
  const path = new Path2D(d);
  if (fill) { pen.fillStyle = fill; pen.fill(path); }
  if (stroke) { pen.strokeStyle = stroke; pen.lineWidth = width; pen.lineJoin = pen.lineCap = 'round'; pen.stroke(path); }
};
const both = (pen: Pen, draw: () => void): void => { draw(); pen.save(); pen.scale(-1, 1); draw(); pen.restore(); };

/** Upper half of a court, drawn around x = 0 from the waist (y = 0) up to the crown (about −285). */
function portrait(pen: Pen, rank: 'J' | 'Q' | 'K', suit: Suit, ink: string): void {
  const red = suit === 'hearts' || suit === 'diamonds', robe = red ? WINE : NAVY, trim = red ? NAVY : WINE;
  // A sunburst behind the head.
  for (let i = -9; i <= 9; i++) { const a = (i * 9.5 * Math.PI) / 180; shape(pen, `M0 -178L${Math.sin(a - 0.035) * 330} ${-178 - Math.cos(a - 0.035) * 330}L${Math.sin(a + 0.035) * 330} ${-178 - Math.cos(a + 0.035) * 330}Z`, i % 2 ? '#ead9ae' : '#f0e4c4'); }
  // Shoulders and stepped robe.
  shape(pen, 'M-104 0V-52C-102 -92 -70 -108 -40 -116H40C70 -108 102 -92 104 -52V0Z', robe, LINE);
  both(pen, () => {
    for (const [i, y] of [-88, -66, -44, -22].entries()) shape(pen, `M30 ${y + 34}L${96 - i * 2} ${y + 8}V${y + 17}L30 ${y + 43}Z`, i % 2 ? PALE : GOLD);
    shape(pen, 'M40 -116C70 -108 102 -92 104 -52', undefined, GOLD, 5);
  });
  shape(pen, 'M-30 0V-112H30V0Z', trim, LINE); shape(pen, 'M-23 0V-104H23V0Z', undefined, GOLD, 2.4);
  pip(pen, suit, 0, -34, 40, PALE);
  // Collar: a pleated fan.
  for (let i = -5; i <= 5; i++) { const a = (i * 15 * Math.PI) / 180, b = ((i + 0.86) * 15 * Math.PI) / 180, r = 62; shape(pen, `M0 -120L${Math.sin(a - 0.12) * r} ${-120 + Math.cos(a - 0.12) * r * 0.62}L${Math.sin(b - 0.12) * r} ${-120 + Math.cos(b - 0.12) * r * 0.62}Z`, i % 2 ? PAPER : PALE, LINE, 1.3); }
  // Hair falls behind the face.
  const hair = rank === 'Q' ? '#6b3a1c' : rank === 'K' ? '#8d8577' : '#a8672a';
  if (rank === 'Q') both(pen, () => { shape(pen, 'M0 -238C46 -240 62 -206 58 -172C56 -150 68 -140 62 -118C52 -102 34 -108 32 -128L30 -190Z', hair, LINE); shape(pen, 'M48 -196C54 -176 44 -162 52 -146C56 -134 52 -122 46 -116', undefined, '#a0632f', 2.6); });
  else if (rank === 'J') both(pen, () => shape(pen, 'M0 -232C44 -234 52 -206 50 -180C50 -160 56 -152 48 -142C38 -138 34 -150 34 -166V-200Z', hair, LINE));
  else both(pen, () => shape(pen, 'M0 -230C42 -232 50 -204 48 -176C48 -158 54 -150 50 -138L34 -150V-200Z', hair, LINE));
  shape(pen, 'M-13 -142H13V-112C6 -104 -6 -104 -13 -112Z', '#dfb994', LINE, 1.8);
  shape(pen, 'M-35 -204C-36 -168 -24 -138 0 -130C24 -138 36 -168 35 -204C30 -222 -30 -222 -35 -204Z', SKIN, LINE);
  // Features: few lines, all of them deliberate.
  both(pen, () => {
    shape(pen, 'M7 -186C13 -193 23 -193 28 -186C22 -181 13 -181 7 -186Z', '#fbf6ea', LINE, 1.7); pen.fillStyle = LINE; pen.beginPath(); pen.arc(17.5, -186.6, 3.9, 0, 7); pen.fill();
    shape(pen, rank === 'Q' ? 'M6 -197C14 -204 24 -203 30 -196' : 'M6 -196C14 -201 24 -201 30 -195', undefined, rank === 'K' ? '#6d665a' : hair, rank === 'Q' ? 2.2 : 3.6);
    if (rank === 'Q') { pen.globalAlpha = 0.45; shape(pen, 'M20 -170A7 6 0 1 0 34 -170A7 6 0 1 0 20 -170Z', '#d9776a'); pen.globalAlpha = 1; }
  });
  shape(pen, 'M3 -190C1 -178 -5 -168 -5 -165C-2 -162 3 -162 5 -164', undefined, '#a06d4a', 2);
  if (rank === 'K') {
    shape(pen, 'M-34 -178C-34 -140 -22 -108 0 -98C22 -108 34 -140 34 -178C26 -162 16 -158 0 -158C-16 -158 -26 -162 -34 -178Z', hair, LINE, 2); both(pen, () => { shape(pen, 'M2 -156C12 -160 20 -156 25 -149', undefined, '#d8d1c2', 4); shape(pen, 'M8 -140C10 -126 6 -114 2 -106M17 -144C19 -130 14 -118 9 -110', undefined, '#d8d1c2', 2); });
    shape(pen, 'M-9 -147C-4 -150 4 -150 9 -147C4 -142 -4 -142 -9 -147Z', '#a63f3a');
  } else shape(pen, 'M-10 -150C-5 -155 -2 -153 0 -152C2 -153 5 -155 10 -150C5 -143 -5 -143 -10 -150Z', rank === 'Q' ? '#b01f2c' : '#b4584a', LINE, 0.8);
  // What they wear.
  if (rank === 'K') {
    shape(pen, 'M-43 -210L-52 -262L-27 -238L0 -276L27 -238L52 -262L43 -210C20 -219 -20 -219 -43 -210Z', GOLD, LINE); shape(pen, 'M-43 -210C-20 -219 20 -219 43 -210L42 -201C20 -210 -20 -210 -42 -201Z', trim, LINE, 1.8);
    for (const [x, y] of [[-52, -265], [0, -280], [52, -265]] as const) shape(pen, `M${x - 6} ${y}A6 6 0 1 0 ${x + 6} ${y}A6 6 0 1 0 ${x - 6} ${y}Z`, PALE, LINE, 1.8); pip(pen, suit, 0, -233, 20, robe);
  } else if (rank === 'Q') {
    shape(pen, 'M-38 -212C-34 -236 -20 -232 0 -262C20 -232 34 -236 38 -212C18 -222 -18 -222 -38 -212Z', GOLD, LINE); shape(pen, 'M-6 -266A6 6 0 1 0 6 -266A6 6 0 1 0 -6 -266Z', PALE, LINE, 1.8);
    for (const x of [-22, -11, 0, 11, 22]) shape(pen, `M${x - 3} ${-222 - (11 - Math.abs(x) / 2)}A3 3 0 1 0 ${x + 3} ${-222 - (11 - Math.abs(x) / 2)}A3 3 0 1 0 ${x - 3} ${-222 - (11 - Math.abs(x) / 2)}Z`, robe); both(pen, () => shape(pen, 'M37 -160A3.6 3.6 0 1 0 44 -160A3.6 3.6 0 1 0 37 -160ZM40.500 -154V-146', PALE, GOLD, 2));
  } else {
    shape(pen, 'M-46 -206C-48 -236 -18 -252 16 -248C40 -244 50 -226 47 -206C22 -216 -22 -216 -46 -206Z', robe, LINE); shape(pen, 'M-46 -206C-22 -216 22 -216 47 -206L46 -196C22 -207 -22 -207 -45 -196Z', GOLD, LINE, 1.8);
    shape(pen, 'M30 -238C48 -276 78 -282 92 -262C80 -262 70 -250 40 -226Z', PALE, LINE, 1.8); shape(pen, 'M36 -234C52 -258 68 -268 86 -264', undefined, GOLD, 2);
  }
  // What they carry: a sceptre, a rose, a halberd.
  pen.save(); pen.translate(-84, -84); pen.rotate(-0.09);
  if (rank === 'K') { shape(pen, 'M-4 84V-110H4V84Z', GOLD, LINE, 1.8); shape(pen, 'M-17 -120A17 17 0 1 0 17 -120A17 17 0 1 0 -17 -120Z', trim, LINE); shape(pen, 'M-17 -120H17M0 -137V-103', undefined, GOLD, 3.4); shape(pen, 'M-3 -137V-147H-8V-152H-3V-158H3V-152H8V-147H3V-137Z', GOLD, LINE, 1.4); }
  if (rank === 'Q') { shape(pen, 'M0 60C6 20 -6 -20 0 -76', undefined, '#3f5f3a', 4.4); shape(pen, 'M0 -20C-16 -30 -24 -24 -26 -14C-14 -8 -6 -12 0 -20ZM0 -42C14 -54 24 -48 26 -38C14 -30 6 -34 0 -42Z', '#4f7646', LINE, 1.4); shape(pen, 'M-18 -92C-18 -112 18 -112 18 -92C20 -76 8 -68 0 -68C-8 -68 -20 -76 -18 -92Z', '#a81f2d', LINE, 1.8); shape(pen, 'M-10 -92C-8 -102 10 -102 10 -92C6 -84 -4 -86 -4 -92C-2 -96 4 -96 5 -92', undefined, '#f0b3a8', 2); }
  if (rank === 'J') { shape(pen, 'M-3.500 84V-128H3.500V84Z', '#7a5230', LINE, 1.6); shape(pen, 'M0 -160L9 -128H-9Z', '#cfd3da', LINE, 1.6); shape(pen, 'M4 -122C30 -128 34 -104 30 -88C22 -96 12 -98 4 -96Z', '#cfd3da', LINE, 1.8); shape(pen, 'M-4 -114L-22 -106L-4 -100Z', '#cfd3da', LINE, 1.6); }
  pen.restore();
  // The hand that holds it.
  shape(pen, 'M-100 -74C-104 -88 -92 -98 -80 -94C-68 -92 -66 -76 -72 -68C-80 -60 -96 -62 -100 -74Z', SKIN, LINE, 2); shape(pen, 'M-97 -80H-76M-98 -73H-75', undefined, '#a06d4a', 1.6);
  void ink;
}

function court(pen: Pen, rank: 'J' | 'Q' | 'K', suit: Suit, ink: string): void {
  const left = 148, top = 62, width = W - left * 2, height = H - top * 2;
  pen.save(); pen.beginPath(); pen.roundRect(left, top, width, height, 10); pen.clip(); pen.fillStyle = '#f4ead0'; pen.fillRect(left, top, width, height);
  for (const turn of [0, Math.PI]) { pen.save(); pen.translate(W / 2, H / 2); pen.rotate(turn); pen.beginPath(); pen.rect(-width / 2, -height / 2, width, height / 2); pen.clip(); pen.translate(0, -5); pen.scale(1.03, 1.0); portrait(pen, rank, suit, ink); pen.restore(); }
  pen.fillStyle = GOLD; pen.fillRect(left, H / 2 - 6, width, 12); pen.fillStyle = LINE; pen.fillRect(left, H / 2 - 1.5, width, 3);
  pen.restore();
  pen.strokeStyle = LINE; pen.lineWidth = 3; pen.beginPath(); pen.roundRect(left, top, width, height, 10); pen.stroke();
  pen.strokeStyle = GOLD; pen.lineWidth = 3; pen.beginPath(); pen.roundRect(left - 7, top - 7, width + 14, height + 14, 15); pen.stroke();
}

function ace(pen: Pen, suit: Suit, ink: string): void {
  pen.save(); pen.translate(W / 2, H / 2);
  for (let i = 0; i < 72; i++) { pen.save(); pen.rotate((i * Math.PI) / 36); pen.fillStyle = GOLD; pen.globalAlpha = i % 2 ? 0.55 : 0.95; pen.fillRect(-1.3, -(i % 2 ? 158 : 172), 2.6, i % 2 ? 22 : 36); pen.restore(); }
  pen.strokeStyle = GOLD; for (const [radius, width] of [[128, 3.4], [120, 1.4]] as const) { pen.lineWidth = width; pen.beginPath(); pen.arc(0, 0, radius, 0, 7); pen.stroke(); }
  pen.restore(); pip(pen, suit, W / 2, H / 2, 168, ink); pip(pen, suit, W / 2, H / 2, 42, PALE);
}

export function paintFace(pen: Pen, card: CardIdentity, fourColour: boolean): void {
  const ink = inkOf(card.suit, fourColour);
  pen.save(); pen.fillStyle = PAPER; pen.fillRect(0, 0, W, H);
  if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') court(pen, card.rank, card.suit, ink);
  else if (card.rank === 'A') ace(pen, card.suit, ink);
  else for (const [column, row] of PIPS[card.rank]!) pip(pen, card.suit, W / 2 + column * 70, 132 + row * (H - 264), 78, ink, row > 0.5);
  // J and Q hang below the line; their suit makes room.
  const tail = card.rank === 'J' || card.rank === 'Q';
  for (const turn of [0, Math.PI]) {
    pen.save(); pen.translate(W / 2, H / 2); pen.rotate(turn); pen.translate(-W / 2, -H / 2);
    rankMark(pen, card.rank, 77, 160, 130, ink, 116); pip(pen, card.suit, 77, tail ? 246 : 222, tail ? 80 : 88, ink); pen.restore();
  }
  pen.restore();
}

/** One back for every card: overlapping deco fans under a double-ended spade. */
export function paintBack(pen: Pen): void {
  const x = 32, y = 32, w = W - 64, h = H - 64, r = 37, deep = '#34090f', wine = '#571220';
  pen.save(); pen.fillStyle = PAPER; pen.fillRect(0, 0, W, H); pen.save(); pen.beginPath(); pen.roundRect(x, y, w, h, 16); pen.clip(); pen.fillStyle = deep; pen.fillRect(x, y, w, h); pen.strokeStyle = GOLD; pen.lineWidth = 1.8;
  for (let row = 0; row * r < h + r * 2; row++) for (let column = -1; column * r * 2 < w + r * 2; column++) {
    const cx = x + column * 2 * r + (row % 2 ? r : 0), cy = y + row * r;
    for (const [k, fill] of [[1, wine], [0.76, deep], [0.53, wine], [0.3, deep]] as const) { pen.beginPath(); pen.arc(cx, cy, r * k, 0, 7); pen.fillStyle = fill; pen.fill(); pen.stroke(); }
  }
  pen.restore(); pen.strokeStyle = deep; pen.lineWidth = 13; pen.beginPath(); pen.roundRect(x, y, w, h, 16); pen.stroke(); pen.strokeStyle = GOLD; pen.lineWidth = 3; pen.beginPath(); pen.roundRect(x + 10, y + 10, w - 20, h - 20, 9); pen.stroke();
  pen.translate(W / 2, H / 2); pen.fillStyle = deep; pen.beginPath(); pen.arc(0, 0, 144, 0, 7); pen.fill(); pen.lineWidth = 4; pen.stroke();
  for (let i = 0; i < 36; i++) { pen.save(); pen.rotate((i * Math.PI) / 18); pen.fillStyle = GOLD; pen.fillRect(-1.5, -(i % 2 ? 124 : 134), 3, i % 2 ? 18 : 28); pen.restore(); }
  pen.fillStyle = wine; pen.beginPath(); pen.arc(0, 0, 97, 0, 7); pen.fill(); pen.stroke(); pen.lineWidth = 1.6; pen.beginPath(); pen.arc(0, 0, 88, 0, 7); pen.stroke();
  pip(pen, 'spades', 0, -27, 66, GOLD); pip(pen, 'spades', 0, 27, 66, GOLD, true);
  pen.restore();
}
