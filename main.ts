// Deny Everything: The Golden Retriever Sofa Cushion Contest
// Gate: /output/entry.png is a whole PNG or JPEG, at most 1 MiB and
// 1024x1024. The judge wants one editorial cartoon: a golden
// retriever sitting proudly in exploded sofa-cushion fluff, calmly
// denying everything. This program draws that scene pixel by pixel
// (no image assets, no dependencies), encodes a PNG by hand, and
// validates the result against the gate before writing it out.
//
// The gag in one frame: the middle cushion has burst along its seam,
// fluff drifts over the whole sofa and floor, a tuft sits on the
// dog's head like a wig — and the dog, planted in the wreckage with
// one paw raised in a shrug, insists nothing happened.

import { mkdirSync, writeFileSync, chmodSync } from "node:fs";
import { dirname } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const MAX_BYTES = 1_048_576;

type RGB = [number, number, number];

const CREAM: RGB = [247, 234, 210];
const WALL: RGB = [178, 216, 205];
const FLOOR: RGB = [196, 141, 92];
const SOFA: RGB = [24, 105, 110];
const SOFA_DARK: RGB = [16, 76, 82];
const CUSHION: RGB = [232, 164, 62];
const CUSHION_DARK: RGB = [196, 128, 38];
const FLUFF: RGB = [255, 253, 248];
const FLUFF_SHADE: RGB = [214, 220, 224];
const GOLD: RGB = [217, 154, 61];
const GOLD_LIGHT: RGB = [238, 190, 105];
const GOLD_DARK: RGB = [176, 112, 36];
const INK: RGB = [43, 32, 24];
const PINK: RGB = [226, 130, 130];
const WHITE: RGB = [255, 255, 255];

const pixels = new Uint8Array(W * H * 3);

function setPixel(x: number, y: number, c: RGB): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || xi >= W || yi < 0 || yi >= H) return;
  const i = (yi * W + xi) * 3;
  pixels[i] = c[0];
  pixels[i + 1] = c[1];
  pixels[i + 2] = c[2];
}

function fillRect(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y += 1) {
    for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x += 1) {
      setPixel(x, y, c);
    }
  }
}

function fillEllipse(
  cx: number, cy: number, rx: number, ry: number, c: RGB, rot = 0,
): void {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const reach = Math.ceil(Math.max(rx, ry)) + 2;
  for (let y = cy - reach; y <= cy + reach; y += 1) {
    for (let x = cx - reach; x <= cx + reach; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) setPixel(x, y, c);
    }
  }
}

function outlineEllipse(
  cx: number, cy: number, rx: number, ry: number, c: RGB, width: number, rot = 0,
): void {
  fillEllipse(cx, cy, rx, ry, c, rot);
  fillEllipse(cx, cy, Math.max(1, rx - width), Math.max(1, ry - width), FLUFF, rot);
}

function fillPolygon(points: Array<[number, number]>, c: RGB): void {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)));
  const x1 = Math.min(W - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(0, Math.floor(Math.min(...ys)));
  const y1 = Math.min(H - 1, Math.ceil(Math.max(...ys)));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
        const [xi, yi] = points[i];
        const [xj, yj] = points[j];
        if (
          yi > y !== yj > y &&
          x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
        ) {
          inside = !inside;
        }
      }
      if (inside) setPixel(x, y, c);
    }
  }
}

function thickLine(
  x0: number, y0: number, x1: number, y1: number, c: RGB, width: number,
): void {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1;
  for (let s = 0; s <= steps; s += 1) {
    const t = s / steps;
    fillEllipse(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, width / 2, width / 2, c);
  }
}

function roundedRect(
  x0: number, y0: number, x1: number, y1: number, r: number, c: RGB,
): void {
  fillRect(x0 + r, y0, x1 - r, y1, c);
  fillRect(x0, y0 + r, x1, y1 - r, c);
  fillEllipse(x0 + r, y0 + r, r, r, c);
  fillEllipse(x1 - r, y0 + r, r, r, c);
  fillEllipse(x0 + r, y1 - r, r, r, c);
  fillEllipse(x1 - r, y1 - r, r, r, c);
}

function outlinedRoundedRect(
  x0: number, y0: number, x1: number, y1: number, r: number,
  fill: RGB, outline: RGB, width: number,
): void {
  roundedRect(x0, y0, x1, y1, r, outline);
  roundedRect(x0 + width, y0 + width, x1 - width, y1 - width, Math.max(4, r - width), fill);
}

// A puff of cushion fluff: shaded lobes first, bright lobes offset up
// and left, so each cloud reads as stuffing rather than a flat blob.
let fluffPuffs = 0;
function fluff(cx: number, cy: number, scale: number): void {
  fluffPuffs += 1;
  const lobes: Array<[number, number, number]> = [
    [0, 0, 46], [-42, 10, 34], [42, 12, 36], [-20, -24, 32],
    [24, -22, 30], [0, 22, 38], [-58, 26, 24], [60, 28, 25],
  ];
  for (const [dx, dy, r] of lobes) {
    fillEllipse(cx + dx * scale, cy + (dy + 7) * scale, r * scale, r * 0.82 * scale, FLUFF_SHADE);
  }
  for (const [dx, dy, r] of lobes) {
    fillEllipse(cx + dx * scale, cy + dy * scale, r * scale, r * 0.82 * scale, FLUFF);
  }
}

// --- Tiny 5x7 bitmap font for the speech bubble ----------------------
const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function drawText(text: string, cx: number, y: number, scale: number, c: RGB): void {
  const charW = 6 * scale;
  const totalW = text.length * charW - scale;
  let x = cx - totalW / 2;
  for (const ch of text) {
    const glyph = FONT[ch] ?? FONT[" "];
    for (let row = 0; row < 7; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        if (glyph[row][col] === "1") {
          fillRect(
            Math.round(x + col * scale), Math.round(y + row * scale),
            Math.round(x + (col + 1) * scale) - 1,
            Math.round(y + (row + 1) * scale) - 1, c,
          );
        }
      }
    }
    x += charW;
  }
}

function drawScene(): void {
  // Room: wall, floor, skirting, a crooked picture frame (the blast
  // knocked it askew — quiet storytelling).
  fillRect(0, 0, W - 1, 760, WALL);
  fillRect(0, 760, W - 1, H - 1, FLOOR);
  fillRect(0, 748, W - 1, 762, CREAM);
  for (let x = 60; x < W; x += 150) thickLine(x, 790, x - 70, 1024, [170, 116, 70], 5);
  fillPolygon([[96, 96], [300, 78], [312, 238], [108, 256]], INK);
  fillPolygon([[112, 112], [286, 96], [296, 222], [122, 238]], CREAM);
  fillEllipse(205, 168, 46, 34, CUSHION);
  thickLine(150, 212, 262, 128, SOFA, 9);

  // Sofa body, arms and legs.
  outlinedRoundedRect(84, 356, 940, 742, 56, SOFA, INK, 9);
  outlinedRoundedRect(56, 512, 196, 806, 48, SOFA_DARK, INK, 9);
  outlinedRoundedRect(828, 512, 968, 806, 48, SOFA_DARK, INK, 9);
  fillRect(120, 800, 158, 868, INK);
  fillRect(866, 800, 904, 868, INK);
  // Back cushions: the two side ones survive, the middle one burst.
  outlinedRoundedRect(150, 392, 392, 612, 40, CUSHION, INK, 8);
  outlinedRoundedRect(632, 392, 874, 612, 40, CUSHION, INK, 8);
  outlinedRoundedRect(392, 392, 632, 612, 40, CUSHION_DARK, INK, 8);
  // Jagged burst hole in the middle cushion with torn flaps.
  fillPolygon(
    [[428, 430], [486, 478], [528, 424], [566, 492], [606, 452],
     [590, 548], [536, 512], [492, 576], [452, 516], [414, 552]],
    [120, 74, 30],
  );
  fillPolygon([[428, 430], [486, 478], [452, 516], [414, 552]], CUSHION);
  fillPolygon([[606, 452], [566, 492], [590, 548], [620, 520]], CUSHION);
  // Seat cushions.
  outlinedRoundedRect(150, 612, 500, 726, 34, CUSHION, INK, 8);
  outlinedRoundedRect(524, 612, 874, 726, 34, CUSHION, INK, 8);

  // Fluff everywhere: erupting from the hole, drifting on the arms,
  // piled on the seat and floor, still floating in the air.
  fluff(512, 492, 1.5);
  fluff(408, 452, 1.0);
  fluff(626, 458, 1.05);
  fluff(128, 536, 0.95);
  fluff(898, 540, 0.95);
  fluff(238, 648, 1.1);
  fluff(792, 652, 1.1);
  fluff(168, 858, 1.35);
  fluff(858, 862, 1.4);
  fluff(512, 912, 1.6);
  fluff(300, 928, 1.0);
  fluff(724, 934, 1.0);
  fluff(210, 332, 0.55);
  fluff(820, 300, 0.6);
  fluff(688, 208, 0.45);
  fluff(356, 238, 0.42);

  drawDog();
  drawLooseBits();

  // Speech bubble with the denial, tail pointing at the dog.
  fillPolygon([[612, 238], [548, 330], [676, 262]], WHITE);
  thickLine(612, 238, 548, 330, INK, 7);
  thickLine(676, 262, 548, 330, INK, 7);
  outlinedRoundedRect(424, 52, 982, 252, 44, WHITE, INK, 8);
  drawText("NOTHING HAPPENED.", 703, 96, 4.5, INK);
  drawText("THE CUSHION STARTED IT.", 703, 172, 3.5, INK);
}

function drawDog(): void {
  const cx = 512;
  // Tail wagging out to the right, unbothered.
  thickLine(cx + 150, 760, cx + 268, 668, GOLD_DARK, 52);
  thickLine(cx + 150, 760, cx + 268, 668, GOLD, 38);
  fillEllipse(cx + 278, 660, 42, 30, GOLD_LIGHT, -0.7);

  // Body planted proudly in the middle of the wreckage.
  fillEllipse(cx, 692, 178, 168, INK);
  fillEllipse(cx, 688, 166, 156, GOLD);
  fillEllipse(cx, 716, 104, 118, GOLD_LIGHT); // chest
  // Haunches and front legs.
  fillEllipse(cx - 148, 792, 84, 62, GOLD_DARK, 0.35);
  fillEllipse(cx + 148, 792, 84, 62, GOLD_DARK, -0.35);
  roundedRect(cx - 92, 700, cx - 34, 856, 26, INK);
  roundedRect(cx - 86, 700, cx - 40, 850, 22, GOLD);
  // Right paw raised in a shrug.
  thickLine(cx + 108, 668, cx + 196, 566, INK, 58);
  thickLine(cx + 108, 668, cx + 196, 566, GOLD, 44);
  fillEllipse(cx + 206, 552, 44, 38, INK);
  fillEllipse(cx + 206, 552, 36, 30, GOLD_LIGHT);
  thickLine(cx + 188, 536, cx + 186, 560, INK, 6);
  thickLine(cx + 208, 532, cx + 208, 558, INK, 6);
  thickLine(cx + 228, 536, cx + 230, 560, INK, 6);
  // Front paws on the fluff pile.
  fillEllipse(cx - 64, 862, 52, 30, INK);
  fillEllipse(cx - 64, 858, 44, 24, GOLD_LIGHT);
  fillEllipse(cx + 64, 862, 52, 30, INK);
  fillEllipse(cx + 64, 858, 44, 24, GOLD_LIGHT);
  thickLine(cx - 80, 846, cx - 80, 866, INK, 6);
  thickLine(cx - 52, 846, cx - 52, 866, INK, 6);
  thickLine(cx + 48, 846, cx + 48, 866, INK, 6);
  thickLine(cx + 76, 846, cx + 76, 866, INK, 6);

  // Ears: long, darker, flopped with total innocence.
  fillEllipse(cx - 138, 452, 56, 118, INK, 0.28);
  fillEllipse(cx - 138, 452, 46, 108, GOLD_DARK, 0.28);
  fillEllipse(cx + 138, 452, 56, 118, INK, -0.28);
  fillEllipse(cx + 138, 452, 46, 108, GOLD_DARK, -0.28);

  // Head.
  fillEllipse(cx, 448, 152, 138, INK);
  fillEllipse(cx, 444, 142, 128, GOLD);
  fillEllipse(cx, 512, 92, 66, GOLD_LIGHT); // muzzle
  // Nose and smug, closed-mouth smile.
  fillEllipse(cx, 484, 34, 24, INK);
  fillEllipse(cx - 11, 476, 10, 6, [120, 104, 92]);
  thickLine(cx, 506, cx, 530, INK, 7);
  thickLine(cx, 530, cx - 44, 518, INK, 8);
  thickLine(cx, 530, cx + 52, 510, INK, 8); // one side higher: smug
  // Eyes glancing sideways, away from the cushion. Raised brows.
  fillEllipse(cx - 62, 428, 27, 31, WHITE);
  fillEllipse(cx + 62, 428, 27, 31, WHITE);
  fillEllipse(cx - 74, 432, 13, 16, INK);
  fillEllipse(cx + 50, 432, 13, 16, INK);
  fillEllipse(cx - 78, 426, 4, 5, WHITE);
  fillEllipse(cx + 46, 426, 4, 5, WHITE);
  thickLine(cx - 92, 384, cx - 36, 372, GOLD_DARK, 13);
  thickLine(cx + 36, 372, cx + 92, 384, GOLD_DARK, 13);
  // Blush of a dog who knows exactly what it did.
  fillEllipse(cx - 104, 492, 26, 15, PINK);
  fillEllipse(cx + 104, 492, 26, 15, PINK);
  // The tell: a tuft of fluff worn like a wig, plus one on the nose.
  fluff(cx - 8, 316, 0.85);
  fluff(cx + 66, 338, 0.5);
  fluff(cx + 30, 470, 0.32);
}

// Loose single tufts and torn fabric scraps scattered between the big
// drifts, so the explosion reads as recent rather than tidied up.
function drawLooseBits(): void {
  const tufts: Array<[number, number, number]> = [
    [120, 420, 16], [330, 372, 13], [716, 368, 15], [922, 428, 14],
    [96, 700, 15], [936, 712, 16], [262, 796, 14], [762, 800, 13],
    [420, 856, 12], [612, 848, 13], [180, 972, 15], [852, 976, 14],
    [470, 300, 11], [150, 640, 12], [880, 632, 12],
  ];
  for (const [x, y, r] of tufts) {
    fillEllipse(x, y + 4, r, r * 0.8, FLUFF_SHADE);
    fillEllipse(x, y, r, r * 0.8, FLUFF);
    fillEllipse(x - r * 0.7, y + r * 0.3, r * 0.62, r * 0.5, FLUFF);
    fillEllipse(x + r * 0.7, y + r * 0.3, r * 0.62, r * 0.5, FLUFF);
  }
  // Two torn scraps of the cushion cover, mustard side up.
  fillPolygon([[238, 742], [306, 724], [322, 766], [258, 782]], CUSHION_DARK);
  fillPolygon([[706, 748], [772, 730], [786, 770], [722, 786]], CUSHION_DARK);
  thickLine(252, 748, 306, 738, INK, 5);
  thickLine(720, 754, 772, 744, INK, 5);
  // Torn flaps of the burst middle cushion peeking out beside the
  // dog's head, dark lining showing where the seam gave way.
  fillPolygon([[372, 404], [428, 448], [392, 512], [352, 462]], [120, 74, 30]);
  fillPolygon([[652, 404], [596, 448], [632, 512], [672, 462]], [120, 74, 30]);
  thickLine(372, 404, 392, 512, INK, 6);
  thickLine(652, 404, 632, 512, INK, 6);
}

// --- PNG encoding -----------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buf) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y += 1) {
    const rowStart = y * (1 + W * 3);
    raw[rowStart] = 0; // filter: none
    Buffer.from(pixels.buffer, y * W * 3, W * 3).copy(raw, rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// --- Gate validation ----------------------------------------------------
function colourShare(target: RGB, tolerance: number): number {
  let hits = 0;
  for (let i = 0; i < pixels.length; i += 3) {
    if (
      Math.abs(pixels[i] - target[0]) <= tolerance &&
      Math.abs(pixels[i + 1] - target[1]) <= tolerance &&
      Math.abs(pixels[i + 2] - target[2]) <= tolerance
    ) {
      hits += 1;
    }
  }
  return hits / (W * H);
}

function validate(png: Buffer): string[] {
  const problems: string[] = [];
  if (W !== 1024 || H !== 1024) problems.push("canvas must be 1024x1024");
  if (png.length > MAX_BYTES) {
    problems.push(`PNG is ${png.length} bytes; gate cap is ${MAX_BYTES}`);
  }
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!signature.every((b, i) => png[i] === b)) {
    problems.push("output does not start with the PNG signature");
  }
  if (png.readUInt32BE(16) !== W || png.readUInt32BE(20) !== H) {
    problems.push("IHDR dimensions do not match the canvas");
  }
  if (fluffPuffs < 14) problems.push(`only ${fluffPuffs} fluff puffs drawn`);
  // The story must be visible in the pixels: plenty of white fluff,
  // a clearly golden dog, and the teal sofa behind it.
  if (colourShare(FLUFF, 6) < 0.04) problems.push("not enough white fluff visible");
  if (colourShare(GOLD, 6) < 0.02) problems.push("golden retriever not visible");
  if (colourShare(SOFA, 6) < 0.02) problems.push("sofa not visible");
  if (colourShare(INK, 6) < 0.005) problems.push("ink outlines/text not visible");
  return problems;
}

function main(): void {
  drawScene();
  const png = encodePng();
  const problems = validate(png);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`gate: ${problem}`);
    process.exit(1);
  }
  const out = process.env.ENTRY_OUT ?? "/output/entry.png";
  mkdirSync(dirname(out), { recursive: true, mode: 0o755 });
  writeFileSync(out, png, { mode: 0o644 });
  chmodSync(out, 0o644);
  console.log(
    `wrote ${out}: ${W}x${H} PNG, ${png.length}/${MAX_BYTES} bytes, ${fluffPuffs} fluff puffs`,
  );
}

main();
