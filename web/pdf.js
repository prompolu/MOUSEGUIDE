// Makes the PDF file of a document the AI wrote, in the browser (the desktop app prints it itself, src/pdf.ts). A web
// page can't print to a file, so: the document is laid out in a hidden frame where nothing runs, cut into A4 pages or slides, and
// each page is drawn as a picture (an SVG image of the same HTML) over its words, which stay selectable, searchable and in
// reading order, and its links. Throws when the browser can't do it: the caller then prints instead.
'use strict';

window.mgPdf = async (title, html) => {
  const slides = html.includes('@page{size:1280px 720px'); // SLIDES_STYLE in supabase/functions/guide/chat.ts
  const MM = 96 / 25.4, MARGIN = slides ? 0 : 16 * MM, PAGE_W = slides ? 1280 : 210 * MM, PAGE_H = slides ? 720 : 297 * MM; // the page of PDF_STYLE, in CSS pixels
  const WIDTH = PAGE_W - 2 * MARGIN, HEIGHT = PAGE_H - 2 * MARGIN;
  const PT = 0.75, SHARP = slides ? 2 : 3; // PDF points per CSS pixel; picture pixels per CSS pixel (288 dpi; slides are larger)
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-same-origin'); // same origin so this page can measure it; no scripts
  f.style.cssText = `position:fixed;left:-9999px;top:0;width:${WIDTH}px;height:${HEIGHT}px;border:0;visibility:hidden`;
  f.srcdoc = html;
  try {
    await new Promise((r) => { f.onload = r; document.body.append(f); });
    const doc = f.contentDocument, css = doc.createElement('style');
    css.textContent = 'html{overflow:hidden}body{margin:0!important;padding:0!important}.doc-slide{border:0!important}'; // the margins are the page's
    doc.head.append(css);
    await Promise.all([...doc.images].map((i) => i.decode().catch(() => undefined)));
    const w = Math.max(WIDTH, doc.documentElement.scrollWidth); // a table too wide for the page shrinks everything to fit
    f.style.width = `${w}px`;
    const fit = WIDTH / w, pageH = HEIGHT / fit;

    // ---------- the words, the links, and the boxes a page break must not cut ----------
    const words = [], boxes = [], forced = [], range = doc.createRange();
    const texts = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const n = texts.currentNode;
      if (n.parentElement.closest('style,title')) continue;
      for (const m of n.data.matchAll(/\S+/g)) {
        const rects = (from, to) => { range.setStart(n, from); range.setEnd(n, to); return [...range.getClientRects()].filter((r) => r.width > 0); };
        const whole = rects(m.index, m.index + m[0].length);
        if (!whole.length) continue;
        if (whole.length === 1) { words.push({ s: m[0] + (/\s/.test(n.data[m.index + m[0].length] ?? '') ? ' ' : ''), r: whole[0] }); boxes.push(whole[0]); continue; }
        let at = m.index; // broken over lines (a long address, Chinese, Japanese): letter by letter
        for (const ch of m[0]) { const [r] = rects(at, at += ch.length); if (r) { words.push({ s: ch, r }); boxes.push(r); } }
      }
    }
    for (const e of doc.body.querySelectorAll('*')) {
      const r = e.getBoundingClientRect(), s = f.contentWindow.getComputedStyle(e);
      if (!r.height) continue;
      if (/^H[1-6]$/.test(e.tagName) || (e.tagName === 'TR' && !e.querySelector('td'))) boxes.push({ top: r.top, bottom: r.bottom + 60 }); // a heading stays with what follows
      else if (/^(IMG|TR)$/.test(e.tagName) || s.breakInside.startsWith('avoid')) boxes.push(r);
      if (/page|always|left|right/.test(s.breakBefore)) forced.push(r.top);
      if (/page|always|left|right/.test(s.breakAfter)) forced.push(r.bottom);
    }
    const end = Math.max(doc.body.getBoundingClientRect().bottom, ...words.map((x) => x.r.bottom));
    const starts = [0];
    for (let y = 0; ;) {
      let cut = Math.min(y + pageH, ...forced.filter((t) => t > y + 1 && t < end - 1));
      if (cut >= end) break;
      for (let moved = true; moved;) {
        moved = false;
        for (const b of boxes) if (b.top < cut && b.bottom > cut && b.top > y + 1 && b.bottom - b.top <= pageH) { cut = b.top; moved = true; }
      }
      starts.push(y = cut);
      if (starts.length > 300) throw new Error('too long');
    }

    // ---------- the pictures ----------
    const xml = new XMLSerializer().serializeToString(doc.documentElement).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g, '');
    const pages = [];
    for (const [k, top] of starts.entries()) {
      const h = Math.min(pageH, (starts[k + 1] ?? end) - top), W = Math.round(WIDTH * SHARP), H = Math.max(1, Math.round(h * fit * SHARP));
      const img = new Image();
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 ${top} ${w} ${h}"><foreignObject width="${w}" height="${end + 1}">${xml}</foreignObject></svg>`)}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
      g.drawImage(img, 0, 0, W, H);
      const jpeg = await new Promise((ok, no) => { c.toBlob((b) => (b ? ok(b) : no(new Error('no picture'))), 'image/jpeg', 0.93); });
      pages.push({ top, h, W, H, jpeg: new Uint8Array(await jpeg.arrayBuffer()), text: '', links: [] });
      c.width = 0; // frees its memory now
    }

    // ---------- the words under the pictures: fonts of plain boxes, up to 255 different letters each ----------
    const pageOf = (y) => pages[starts.findLastIndex((t) => t <= y + 1)] ?? pages[0];
    const num = (v) => v.toFixed(2), hex = (v, n) => v.toString(16).padStart(n, '0');
    const utf16 = (s) => [...Array(s.length).keys()].map((i) => hex(s.charCodeAt(i), 4)).join('');
    const px = (p, x, y) => [(MARGIN + x * fit) * PT, (PAGE_H - MARGIN - (y - p.top) * fit) * PT]; // PDF counts up from the bottom
    const letters = new Map();
    for (const { s, r } of words) {
      const p = pageOf(r.top), chars = [...s], size = r.height * fit * PT * 0.8, n = Math.max(1, [...s.trimEnd()].length), step = r.width / n;
      const scale = (step * fit * PT) / (size * 0.5) * 100; // every letter is half as wide as high, then stretched to the word
      for (let i = 0; i < chars.length;) {
        const font = (c) => { if (!letters.has(c)) letters.set(c, letters.size); return Math.floor(letters.get(c) / 255); };
        const k = font(chars[i]), from = i;
        let codes = '';
        for (; i < chars.length && font(chars[i]) === k; i++) codes += hex((letters.get(chars[i]) % 255) + 1, 2);
        const [x, y] = px(p, r.left + from * step, r.bottom - r.height * 0.22);
        p.text += `/F${k} ${num(size)} Tf ${num(scale)} Tz 1 0 0 1 ${num(x)} ${num(y)} Tm <${codes}> Tj\n`;
      }
    }
    for (const a of doc.querySelectorAll('a[href]')) {
      if (!/^(https?:|mailto:|tel:)/i.test(a.getAttribute('href').trim())) continue;
      for (const r of a.getClientRects()) { const p = pageOf(r.top); p.links.push([...px(p, r.left, r.bottom), ...px(p, r.right, r.top)].map(num).join(' ') + `|${a.href.replace(/[()\\]/g, '\\$&')}`); }
    }

    // ---------- the file ----------
    const parts = ['%PDF-1.5\n'], at = [];
    let size = parts[0].length, last = 3; // 1 the catalog, 2 the pages, 3 the title
    const push = (x) => { const b = typeof x === 'string' ? new TextEncoder().encode(x) : x; parts.push(b); size += b.length; };
    const put = (id, dict, stream) => {
      at[id] = size;
      const bytes = typeof stream === 'string' ? new TextEncoder().encode(stream) : stream;
      push(`${id} 0 obj\n<<${dict}${bytes ? `/Length ${bytes.length}` : ''}>>\n`);
      if (bytes) { push('stream\n'); push(bytes); push('\nendstream\n'); }
      push('endobj\n');
      return id;
    };
    const add = (dict, stream) => put(++last, dict, stream);
    const box = add('', '500 0 0 -200 500 800 d1 0 -200 500 1000 re f'); // readers skip letters that draw nothing: plain boxes, behind the picture
    const fonts = [];
    for (let k = 0; k * 255 < letters.size; k++) {
      const set = [...letters.keys()].slice(k * 255, (k + 1) * 255), map = [];
      for (let i = 0; i < set.length; i += 100) { const some = set.slice(i, i + 100); map.push(`${some.length} beginbfchar\n${some.map((c, j) => `<${hex(i + j + 1, 2)}> <${utf16(c)}>`).join('\n')}\nendbfchar`); }
      const toUnicode = add('', `/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /U${k} def /CMapType 2 def\n1 begincodespacerange <00> <ff> endcodespacerange\n${map.join('\n')}\nendcmap CMapName currentdict /CMap defineresource pop end end`);
      fonts.push(`/F${k} ${add(`/Type/Font/Subtype/Type3/FontBBox[0 -200 500 800]/FontMatrix[.001 0 0 .001 0 0]/CharProcs<</g ${box} 0 R>>/Encoding<</Type/Encoding/Differences[1 ${set.map(() => '/g').join('')}]>>/FirstChar 1/LastChar ${set.length}/Widths[${set.map(() => 500).join(' ')}]/Resources<<>>/ToUnicode ${toUnicode} 0 R`)} 0 R`);
    }
    const kids = pages.map((p) => {
      const image = add(`/Type/XObject/Subtype/Image/Width ${p.W}/Height ${p.H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, p.jpeg);
      const [x, y] = px(p, 0, p.top + p.h);
      const content = add('', `1 g BT\n${p.text}ET\nq ${num(WIDTH * PT)} 0 0 ${num(p.h * fit * PT)} ${num(x)} ${num(y)} cm /I Do Q`);
      const annots = p.links.map((l) => { const i = l.indexOf('|'); return `<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${l.slice(0, i)}]/A<</S/URI/URI(${l.slice(i + 1)})>>>>`; });
      return add(`/Type/Page/Parent 2 0 R/MediaBox[0 0 ${num(PAGE_W * PT)} ${num(PAGE_H * PT)}]/Contents ${content} 0 R/Resources<</XObject<</I ${image} 0 R>>/Font<<${fonts.join('')}>>>>${annots.length ? `/Annots[${annots.join('')}]` : ''}`);
    });
    put(1, '/Type/Catalog/Pages 2 0 R/ViewerPreferences<</DisplayDocTitle true>>');
    put(2, `/Type/Pages/Count ${kids.length}/Kids[${kids.map((k) => `${k} 0 R`).join(' ')}]`);
    put(3, `/Title<feff${utf16(title)}>/Creator(Lemai)`);
    const xref = size;
    push(`xref\n0 ${last + 1}\n0000000000 65535 f \n${Array.from({ length: last }, (_, i) => `${String(at[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${last + 1}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  } finally {
    f.remove();
  }
};
