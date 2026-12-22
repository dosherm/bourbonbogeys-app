// Gets a chosen picture ready to upload: smaller, and redrawn, which drops hidden
// details such as where a photo was taken. Runs in the browser.

export const KINDS = {
  logoUrl: { name: 'logo', width: 1000, height: 1000, keepClear: true },
  photoUrl: { name: 'photo', width: 2400, height: 1600, keepClear: false },
};
const LIMIT = 40 * 1024 * 1024; // before shrinking

/** The size to draw at: inside the box, never bigger than it was */
export function fitInside(w, h, maxW, maxH) {
  const s = Math.min(1, maxW / w, maxH / h);
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
}

/** A message for the person, not a fault to log */
export class PictureProblem extends Error {}

async function open(file) {
  // <img> reads every format the browser can show, SVG and (in Safari) iPhone HEIC included
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new PictureProblem('This browser can\'t open that file. Try a JPG or PNG.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
const toBlob = (canvas, type, quality) => new Promise(done => { canvas.toBlob(done, type, quality); });

/** @returns {Promise<Blob>} a JPEG for photos; for logos a WebP or PNG, which keep see-through backgrounds */
export async function preparePicture(file, kind) {
  if (file.size > LIMIT) throw new PictureProblem('That file is too big. Pick one under 40 MB.');
  const { width: maxW, height: maxH, keepClear } = KINDS[kind];
  const img = await open(file);
  // A vector drawing can be drawn sharply at any size, and may not state one
  const vector = file.type === 'image/svg+xml';
  const w = img.naturalWidth || maxW, h = img.naturalHeight || maxH;
  const size = vector ? fitInside(w * 100, h * 100, maxW, maxH) : fitInside(w, h, maxW, maxH);
  const canvas = Object.assign(document.createElement('canvas'), size), ctx = canvas.getContext('2d');
  if (!keepClear) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size.width, size.height); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, size.width, size.height);
  // Safari can't write WebP and hands back a PNG instead, which is fine
  const blob = await toBlob(canvas, keepClear ? 'image/webp' : 'image/jpeg', keepClear ? 0.92 : 0.82);
  if (!blob || blob.size >= 5 * 1024 * 1024) throw new PictureProblem('That picture is still too big after shrinking. Try a smaller one.');
  return blob;
}
