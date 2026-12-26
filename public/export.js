import { styleExportedArticle } from './typography.js';

const DIVIDER_TEXT = '──────────';
export function articleText(article, markers = false, photoOffset = 0) {
  let photo = photoOffset;
  return [...article.children].map(node => node.tagName === 'IMG'
    ? (markers ? `[사진 ${String(++photo).padStart(2, '0')}]` : '')
    : node.tagName === 'HR' ? DIVIDER_TEXT
    : node.tagName === 'TABLE' ? [...node.rows].map(row => [...row.cells].map(cell => cell.innerText || cell.textContent).join(' : ')).join('\n')
    : node.querySelector('a[href]') ? [...node.querySelectorAll('a[href]')].map(a => `${a.textContent}\n${a.href}`).join('\n')
    : node.tagName === 'BLOCKQUOTE' ? `“${node.innerText || node.textContent}”`
    : (node.innerText || node.textContent)).filter(Boolean).join('\n\n');
}

export function clipboardHtml(article) {
  const copy = article.cloneNode(true);
  copy.querySelectorAll('p,td').forEach(p => {
    p.style.cssText = p.tagName === 'TD' ? 'border:1px solid #dfe5d7;padding:10px 12px;font-size:13px;line-height:1.9;'
      : p.classList.contains('photo-caption')
      ? 'font-size:12px;line-height:1.8;text-align:center;color:#7b8374;margin:8px 0 22px;'
      : p.classList.contains('post-info') ? 'line-height:1.9;padding:16px;background-color:#f5f7f0;border-left:2px solid #9eaf8b;margin:20px 0;'
      : 'line-height:1.9;margin:14px 0;';
    if (p.querySelector('a[href]')) return;
    const lines = (p.innerText || p.textContent).split('\n');
    p.replaceChildren();
    lines.forEach((line, i) => { if (i) p.append(document.createElement('br')); p.append(document.createTextNode(line)); });
  });
  copy.querySelectorAll('img').forEach(img => { img.removeAttribute('data-name'); img.style.cssText = 'max-width:100%;height:auto;display:block;margin:20px 0;'; });
  copy.querySelectorAll('h1').forEach(h => { h.style.cssText = 'font-size:26px;line-height:1.6;font-weight:bold;margin:24px 0;' + (copy.dataset.template === 'warm' ? 'text-align:center;' : ''); });
  copy.querySelectorAll('h2').forEach(h => { h.style.cssText = 'font-size:19px;line-height:1.8;font-weight:bold;margin:32px 0 14px;'; });
  copy.querySelectorAll('blockquote').forEach(q => {
    q.style.cssText = 'font-size:18px;line-height:1.9;padding:18px 20px;margin:30px 0;border-left:3px solid #9eae8d;color:#526449;';
    q.textContent.split('\n').forEach((line, i) => { if (!i) q.replaceChildren(); else q.append(document.createElement('br')); q.append(document.createTextNode(line)); });
  });
  copy.querySelectorAll('hr').forEach(hr => { const line = document.createElement('p'); line.textContent = DIVIDER_TEXT; line.style.cssText = 'text-align:center;color:#526449;margin:24px 0;'; hr.replaceWith(line); });
  copy.querySelectorAll('table').forEach(table => { table.style.cssText = 'border-collapse:collapse;width:100%;margin:20px 0;border:1px solid #dfe5d7;'; });
  copy.querySelectorAll('th').forEach(th => { th.style.cssText = 'border:1px solid #dfe5d7;padding:10px 12px;background:#f3f6ed;text-align:left;font-size:13px;font-weight:bold;'; });
  styleExportedArticle(copy);
  return '<!doctype html><html><body><!--StartFragment-->' + copy.innerHTML + '<!--EndFragment--></body></html>';
}

export async function pngBlob(source) {
  const image = new Image(); image.src = source; await image.decode();
  const canvas = document.createElement('canvas'); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
  canvas.getContext('2d').drawImage(image, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('사진을 변환하지 못했어요.')), 'image/png'));
}

// ZIP with stored entries: no external library or image-hosting service required.
export function zipFiles(files) {
  const archive = createZip();
  for (const {name, bytes} of files) archive.add(name, bytes);
  return archive.finish();
}

export function createZip() {
  const encoder = new TextEncoder(); const local = []; const central = []; let offset = 0; let centralSize = 0;
  const table = Uint32Array.from({length:256}, (_, value) => {
    for (let bit=0; bit<8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value;
  });
  const crc32 = bytes => {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ table[(crc ^ byte) & 255];
    return (crc ^ 0xffffffff) >>> 0;
  };
  function add(filename, bytes, blob) {
    const name = encoder.encode(filename); const crc = crc32(bytes);
    const header = new Uint8Array(30 + name.length); const h = new DataView(header.buffer);
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(12, 33, true);
    h.setUint32(14, crc, true); h.setUint32(18, bytes.length, true); h.setUint32(22, bytes.length, true); h.setUint16(26, name.length, true); header.set(name, 30);
    local.push(header, blob ?? bytes);
    const entry = new Uint8Array(46 + name.length); const e = new DataView(entry.buffer);
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x800, true); e.setUint16(14, 33, true);
    e.setUint32(16, crc, true); e.setUint32(20, bytes.length, true); e.setUint32(24, bytes.length, true); e.setUint16(28, name.length, true); e.setUint32(42, offset, true); entry.set(name, 46);
    central.push(entry); centralSize += entry.length; offset += header.length + bytes.length;
  }
  function finish() {
    const end = new Uint8Array(22); const view = new DataView(end.buffer);
    view.setUint32(0, 0x06054b50, true); view.setUint16(8, central.length, true); view.setUint16(10, central.length, true); view.setUint32(12, centralSize, true); view.setUint32(16, offset, true);
    return new Blob([...local, ...central, end], { type: 'application/zip' });
  }
  return {add, finish};
}


// Leave headroom for clipboard wrappers and editor bookkeeping.
export const NAVER_COPY_BUDGET = 4_000_000;
export function splitClipboardArticle(article, maxBytes = NAVER_COPY_BUDGET) {
  const parts = [];
  let part = article.cloneNode(false);
  const size = node => new Blob([clipboardHtml(node)]).size;
  for (const child of article.children) {
    part.append(child.cloneNode(true));
    if (size(part) <= maxBytes) continue;
    const last = part.lastElementChild;
    last.remove();
    if (part.children.length) parts.push(part);
    part = article.cloneNode(false);
    part.append(last);
    if (size(part) > maxBytes) throw new Error('사진 한 장 또는 문단 하나가 복사 한도를 넘어요. 사진 ZIP으로 업로드하거나 긴 문단을 나눠주세요.');
  }
  if (part.children.length) parts.push(part);
  return parts;
}

function clipboardPart(article, photoOffset = 0) {
  const html = clipboardHtml(article);
  return {
    html,
    bytes: new Blob([html]).size,
    text: articleText(article, true, photoOffset),
    photoCount: article.querySelectorAll('img').length
  };
}

function imageSizeLimit(sizes, budget) {
  const sorted = [...sizes].sort((a, b) => a - b);
  for (const [index, size] of sorted.entries()) {
    const share = Math.floor(budget / (sorted.length - index));
    if (size > share) return share;
    budget -= size;
  }
  return sorted.at(-1) ?? 0;
}

const clipboardEncodings = [
  { maxSide: 1400, quality: 0.76 },
  { maxSide: 1400, quality: 0.62 },
  { maxSide: 1120, quality: 0.62 },
  { maxSide: 960, quality: 0.56 },
  { maxSide: 880, quality: 0.50 }
];

async function compactClipboardImage(source, sizeLimit) {
  const image = new Image();
  image.src = source;
  try { await image.decode(); } catch { return source; }
  const canvas = document.createElement('canvas');
  canvas.width = 0;
  const context = canvas.getContext('2d');
  if (!context) return source;

  let best = source;
  for (const { maxSide, quality } of clipboardEncodings) {
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
    }
    const jpeg = canvas.toDataURL('image/jpeg', quality);
    if (jpeg.length < best.length) best = jpeg;
    if (best.length <= sizeLimit) break;
  }
  return best;
}

export async function prepareClipboardParts(article, maxBytes = NAVER_COPY_BUDGET) {
  const full = clipboardPart(article);
  if (full.bytes <= maxBytes) return [full];

  // Work on the clipboard copy so a large paste never reduces preview or saved-photo quality.
  const copy = article.cloneNode(true);
  const photos = [...copy.querySelectorAll('img')];
  const sourceSizes = photos.map(photo => photo.src.length);
  const imageBudget = maxBytes - full.bytes + sourceSizes.reduce((sum, size) => sum + size, 0);
  if (imageBudget > 0 && photos.length) {
    const limit = imageSizeLimit(sourceSizes, imageBudget);
    for (const photo of photos) {
      if (photo.src.length > limit) photo.src = await compactClipboardImage(photo.src, limit);
    }
    const compact = clipboardPart(copy);
    if (compact.bytes <= maxBytes) return [compact];
  }

  let photoOffset = 0;
  return splitClipboardArticle(copy, maxBytes).map(article => {
    const part = clipboardPart(article, photoOffset);
    photoOffset += part.photoCount;
    return part;
  });
}

// Naver only keeps photos that live on its own servers. After the photos are uploaded in the
// Naver editor, its copied HTML carries their addresses; reuse them so one paste places every photo.
const NAVER_PHOTO_HOST = /(^|\.)(postfiles|blogfiles|blogthumb|mblogthumb-phinf|blogthumb-phinf|postfiles\d*)\.pstatic\.net$|(^|\.)phinf\.pstatic\.net$/i;
export function naverImageUrls(html) {
  const urls = [];
  for (const [, , raw] of String(html ?? '').matchAll(/<img\b[^>]*?\ssrc\s*=\s*(["'])(.*?)\1/gi)) {
    const src = raw.replace(/&amp;/g, '&').trim();
    let url;
    try { url = new URL(src); } catch { continue; }
    if (url.protocol !== 'https:' || !NAVER_PHOTO_HOST.test(url.hostname)) continue;
    if (!urls.includes(url.href)) urls.push(url.href);
  }
  return urls;
}
const photoStem = name => {
  let text = String(name ?? '');
  try { text = decodeURIComponent(text); } catch { /* keep the raw name */ }
  return text.split(/[\\/]/).pop().replace(/\.[a-z0-9]{2,5}$/i, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
};
const urlStem = href => photoStem(new URL(href).pathname.split('/').pop());
// Pair the photos in the article with the photos uploaded to Naver.
// 1) by original file name (Naver keeps it in the address), 2) by photo ZIP number, 3) by upload order.
export function matchNaverPhotos(urls, names) {
  const count = names.length;
  if (!count || urls.length < count) return null;
  const stems = names.map(photoStem);
  if (stems.every(Boolean) && new Set(stems).size === count) {
    const picked = stems.map(stem => urls.filter(href => urlStem(href) === stem));
    if (picked.every(found => found.length === 1)) return { urls: picked.map(([href]) => href), by: 'name' };
  }
  if (urls.length !== count) return null;
  const numbered = urls.map(href => { const match = /^(\d{2})$/.exec(urlStem(href)); return match ? Number(match[1]) : null; });
  if (numbered.every(n => n !== null) && new Set(numbered).size === count)
    return { urls: urls.map((href, i) => [numbered[i], href]).sort((a, b) => a[0] - b[0]).map(([, href]) => href), by: 'number' };
  return { urls: [...urls], by: 'order' };
}
export function photoFingerprint(article) {
  return [...article.querySelectorAll('img')].map(img => `${img.src.length}:${img.src.slice(-24)}`).join('|');
}
export function applyNaverImages(article, urls) {
  const photos = [...article.querySelectorAll('img')];
  if (!urls?.length || photos.length !== urls.length) return false;
  photos.forEach((photo, i) => { photo.src = urls[i]; });
  return true;
}
