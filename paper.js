/* The page of the PDF.
   layout() below is written once and is used twice: it draws the page that you see on the screen,
   and it draws the same page in the PDF. So the PDF always looks like the preview. */
'use strict';

const Paper = (() => {
  const W = 595.28, H = 841.89, M = 48;          // A4 and its side margin, in points
  const NAVY = '#0B1F4B', INK = '#171C28', GREY = '#596171', LINE = '#C9CED8', SOFT = '#EBEDF1';
  const EXTRA = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';   // letters 128 to 159 of a PDF font

  // the gender decides the hostel; before it is chosen, only the common name is shown
  const hostelOf = (data) => ({ Female: HOSTEL.girls, Male: HOSTEL.boys })[data.gender] || HOSTEL;

  /* ---------- small helpers ---------- */
  const date = (iso) => (/^\d{4}-/.test(iso || '') ? iso.split('-').reverse().join('/') : iso || '');
  const money = (n) => (n ? 'Rs. ' + Number(n).toLocaleString('en-IN') : '');
  const mobile = (n) => (/^\d{10}$/.test(n) ? n.slice(0, 5) + ' ' + n.slice(5) : n || '');
  // rahul kumar -> Rahul Kumar
  const title = (s) => s.replace(/\w\S*/g, (t) => (t === t.toUpperCase() || t === t.toLowerCase()
    ? t[0].toUpperCase() + t.slice(1).toLowerCase() : t));

  const images = new Map();                      // photos that are already open
  function openImage(src) {
    if (!images.has(src)) {
      if (images.size > 12) images.delete(images.keys().next().value);
      images.set(src, new Promise((done, fail) => {
        const img = new Image();
        img.onload = () => done(img);
        img.onerror = fail;
        img.src = src;
      }));
    }
    return images.get(src);
  }

  // English letters become numbers for the PDF font. Hindi gives null and is drawn as a picture.
  function codes(text) {
    const out = [];
    for (const c of text) {
      const n = c.codePointAt(0), x = EXTRA.indexOf(c);
      const code = (n >= 32 && n < 127) || (n >= 160 && n < 256) ? n : x >= 0 ? 128 + x : 0;
      if (!code || (window.PDF_FONTS && !PDF_FONTS.regular.widths[code - 32])) return null;
      out.push(code);
    }
    return out;
  }

  const scratch = document.createElement('canvas').getContext('2d');
  const css = (size, bold) => `${bold ? 600 : 400} ${size}px Plex, "Plex Hindi", "Noto Sans Devanagari", "Nirmala UI", sans-serif`;

  function widthOf(text, size, bold) {
    const list = codes(text);
    if (list && window.PDF_FONTS) {
      const w = PDF_FONTS[bold ? 'bold' : 'regular'].widths;
      return list.reduce((sum, n) => sum + w[n - 32], 0) * size / 1000;
    }
    scratch.font = css(size, bold);
    return scratch.measureText(text).width;
  }

  // Cuts a text into lines and says how high it will be.
  function prepare(text, { size, bold = false, width = 999 }) {
    const lines = [];
    for (const part of String(text).split(/\r?\n/)) {
      let line = '';
      for (let word of part.trim().split(/\s+/)) {
        const longer = line ? line + ' ' + word : word;
        if (widthOf(longer, size, bold) <= width) { line = longer; continue; }
        if (line) lines.push(line);
        while (widthOf(word, size, bold) > width && word.length > 1) {
          let n = word.length - 1;
          while (n > 1 && widthOf(word.slice(0, n), size, bold) > width) n--;
          lines.push(word.slice(0, n));
          word = word.slice(n);
        }
        line = word;
      }
      lines.push(line);
    }
    const hindi = lines.some((s) => !codes(s));
    const step = size * (hindi ? 1.42 : 1.22);
    return { lines, step, size, bold, hindi, height: lines.length * step };
  }

  /* ================= the page ================= */
  async function layout(s, kind, data, { draft = false, now = new Date() } = {}) {
    const visitor = kind === 'visitor';
    const photoW = 126, photoH = 147, photoX = W - M - photoW, tableW = photoX - M - 28, labelW = 104;

    // s.write needs a prepared text; this is the short way for one line
    const say = (text, x, top, look) => s.write(prepare(text, look), x, top, { color: INK, ...look });
    async function photo(src, x, top, w, h, caption) {
      if (!src && !draft) return;
      s.rect(x, top, w, h, SOFT);
      if (src) {
        const img = await openImage(src), k = Math.min(w / img.naturalWidth, h / img.naturalHeight);
        const iw = img.naturalWidth * k, ih = img.naturalHeight * k;
        await s.image(src, img, x + (w - iw) / 2, top + (h - ih) / 2, iw, ih);
      }
      s.frame(x, top, w, h, LINE);
      say(caption, x, top + h + 5, { size: 9.5, color: GREY });
    }

    /* the head of the page */
    s.logo(M, 40, 50);
    say(hostelOf(data).name, M + 63, 41, { size: 19, bold: true, color: NAVY });
    say(HOSTEL.address, M + 63, 65, { size: 9.5, color: GREY });
    say(HOSTEL.phones.map(mobile).join(', '), M + 63, 78, { size: 9.5, color: GREY });
    const edge = { width: 180, align: 'right' }, corner = W - M - 180;
    say(visitor ? 'Visitor' : 'Permanent renter', corner, 44.5, { size: 13, bold: true, color: NAVY, ...edge });
    say('Registration form', corner, 65, { size: 9.5, color: GREY, ...edge });
    say(now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), corner, 78, { size: 9.5, color: GREY, ...edge });
    s.rect(M, 105, W - 2 * M, 1.4, NAVY);

    /* name */
    let top = 128;
    if (data.name || !draft) {
      const words = title(data.name);
      let big = 23;                                          // a very long name gets smaller letters, so no word is broken
      while (big > 14 && (words.split(/\s+/).some((w) => widthOf(w, big, true) > tableW) || prepare(words, { size: big, bold: true, width: tableW }).lines.length > 2)) big -= 1;
      const name = prepare(words, { size: big, bold: true, width: tableW });
      s.write(name, M, top, { color: INK });
      top += name.height + 14;
    } else { s.rect(M, top + 5, 170, 15, SOFT); top += 42; }

    await photo(data.photo, photoX, 130, photoW, photoH, visitor ? 'Visitor' : 'Member');
    if (!visitor) await photo(data.father_pic, photoX, 306, photoW, photoH, 'Father');

    /* details, one line for each */
    const rows = visitor ? [
      ['Gender', data.gender],
      ['Mobile', mobile(data.whatsapp)],
      ['Purpose of stay', data.purpose],
      ['Room number', data.room_no],
      ['Start date', date(data.start_date)],
      ['Leaving date', date(data.leaving_date)],
      ['Total rent', money(data.total_rent)],
      ['Advance given', money(data.advance)]
    ] : [
      ['Gender', data.gender],
      ['Date of birth', data.dob],
      ['WhatsApp', mobile(data.whatsapp)],
      ['Address', data.address],
      ["Father's name", title(data.father_name)],
      ["Father's mobile", mobile(data.father_mobile)],
      ["Mother's name", title(data.mother_name)],
      ["Mother's mobile", mobile(data.mother_mobile)],
      ['Security deposit', money(data.deposit)]
    ];
    const signTop = H - 86, hasId = data.id_front || data.id_back || draft;
    const limit = hasId ? 480 : signTop - 60;                // the details must end above this line
    let size = 11.5, cells, used;
    for (;;) {                                               // a very long address gets slightly smaller letters
      cells = rows.map(([label, value]) => ({ label, empty: !value, text: prepare(value || '-', { size, bold: true, width: tableW - labelW }) }));
      used = cells.reduce((sum, c) => sum + c.text.height, 0);
      if (top + used + rows.length * 9 <= limit || size <= 8.5) break;
      size -= 0.5;
    }
    const pad = Math.max(4.5, Math.min(8.5, (limit - top - used) / rows.length / 2));
    s.rect(M, top, tableW, 0.7, LINE);
    for (const c of cells) {
      say(c.label, M, top + pad + (size - 10) * 0.88, { size: 10, color: GREY });
      if (draft && c.empty) s.rect(M + labelW, top + pad + 3, 92, 8, SOFT);
      else s.write(c.text, M + labelW, top + pad, { color: INK });
      top += c.text.height + 2 * pad;
      s.rect(M, top, tableW, 0.7, LINE);
    }

    /* ID card, front and back */
    if (hasId) {
      const idTop = Math.max(top + 16, 494), boxW = (W - 2 * M - 16) / 2, boxH = Math.min(166, signTop - 40 - (idTop + 24) - 16);
      say('ID card', M, idTop, { size: 12.5, bold: true, color: NAVY });
      await photo(data.id_front, M, idTop + 23, boxW, boxH, 'Front');
      await photo(data.id_back, M + boxW + 16, idTop + 23, boxW, boxH, 'Back');
    }

    /* signatures, and when the form was filled */
    [[M, 'Authority signature'], [W - M - 180, visitor ? 'Visitor signature' : 'Member signature']].forEach(([x, text]) => {
      s.rect(x, signTop, 180, 0.8, INK);
      say(text, x, signTop + 6, { size: 10 });
    });
    const clock = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, ' ').toLowerCase();
    say(`Form filled on ${now.toLocaleDateString('en-GB')} at ${clock}`, M, H - 42, { size: 9, color: GREY });
  }

  const M_SHAPE = 'M88 258V98H128L200 200L272 98H312V258H270V172L200 268L130 172V258Z', J_SHAPE = 'M226 98V288A46 46 0 0 1 134 288V280';

  /* ================= drawing on the screen ================= */
  function screen(canvas, width) {
    const k = canvas.width / W, c = canvas.getContext('2d');
    c.setTransform(k, 0, 0, k, 0, 0);
    c.fillStyle = '#fff';
    c.fillRect(0, 0, W, H);
    c.textBaseline = 'alphabetic';
    return {
      rect(x, top, w, h, color) { c.fillStyle = color; c.fillRect(x, top, w, h); },
      frame(x, top, w, h, color) { c.strokeStyle = color; c.lineWidth = 0.8; c.strokeRect(x, top, w, h); },
      image(src, img, x, top, w, h) { c.imageSmoothingQuality = 'high'; c.drawImage(img, x, top, w, h); },
      write(t, x, top, { color, align, width: w }) {
        c.font = css(t.size, t.bold);
        if ('fontKerning' in c) c.fontKerning = 'none';
        c.fillStyle = color;
        t.lines.forEach((line, i) => {
          const free = align ? w - widthOf(line, t.size, t.bold) : 0;
          c.fillText(line, x + (align === 'center' ? free / 2 : align === 'right' ? free : 0), top + i * t.step + t.size * (t.hindi ? 1.02 : 0.88));
        });
      },
      logo(x, top, size) {
        c.save();
        c.translate(x, top);
        c.scale(size / 400, size / 400);
        const ring = (r, fill, stroke, w) => { c.beginPath(); c.arc(200, 200, r, 0, 7); if (fill) { c.fillStyle = fill; c.fill(); } else { c.strokeStyle = stroke; c.lineWidth = w; c.stroke(); } };
        ring(200, NAVY); ring(178, null, '#FFC400', 10);
        c.strokeStyle = '#FFC400'; c.lineWidth = 40; c.stroke(new Path2D(J_SHAPE));
        const m = new Path2D(M_SHAPE);
        c.strokeStyle = NAVY; c.lineWidth = 22; c.stroke(m); c.fillStyle = '#fff'; c.fill(m);
        c.restore();
      }
    };
  }

  // Draws the page on a canvas. If a newer drawing starts meanwhile, the older one is dropped.
  const turns = new WeakMap();
  async function show(canvas, kind, data, options) {
    const turn = (turns.get(canvas) || 0) + 1;
    turns.set(canvas, turn);
    await Promise.all([loadScript('lib/pdf-fonts.js').catch(() => {}), document.fonts && document.fonts.load('400 12px Plex'),
      document.fonts && document.fonts.load('600 12px Plex'),
      ...['photo', 'father_pic', 'id_front', 'id_back'].filter((f) => data[f]).map((f) => openImage(data[f]))]);
    if (turns.get(canvas) !== turn || !canvas.clientWidth) return;
    const wide = Math.round(canvas.clientWidth * Math.min(3, Math.max(2, window.devicePixelRatio || 1)));
    canvas.width = wide;
    canvas.height = Math.round(wide * H / W);
    await layout(screen(canvas), kind, data, options);
  }

  /* ================= drawing in the PDF ================= */
  const rules = {};                              // the rules files, kept after the first load
  function getRules(file) {
    if (!rules[file]) {
      rules[file] = (async () => {
        if (location.protocol === 'file:') {     // opened by double-click, see lib/rules-offline.js
          await loadScript('lib/rules-offline.js');
          return window.RULES_OFFLINE[file];
        }
        const res = await fetch(file, { cache: 'no-cache' });
        if (!res.ok) throw new Error(file + ' ' + res.status);
        return res.arrayBuffer();
      })();
      rules[file].catch(() => { delete rules[file]; });   // try again next time
    }
    return rules[file];
  }
  const getLibraries = () => Promise.all([loadScript('lib/pdf-lib.min.js'), loadScript('lib/pdf-fonts.js')]);
  // called when a form opens and when the gender is chosen, so the PDF is quick to make later
  const warmUp = (hostel) => { getLibraries().catch(() => {}); if (hostel.rules) getRules(hostel.rules).catch(() => {}); };

  function pdfPage(doc, page) {
    const L = PDFLib;
    const colour = (hex) => L.rgb(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
    const put = (dict) => doc.context.register(doc.context.obj(dict));
    // puts our own letters in the PDF, so that names can be searched and copied
    ['regular', 'bold'].forEach((key) => {
      const f = PDF_FONTS[key], bytes = Uint8Array.from(atob(f.file), (c) => c.charCodeAt(0));
      const file = doc.context.register(doc.context.flateStream(bytes, { Length1: bytes.length }));
      const about = put({ Type: 'FontDescriptor', FontName: f.name, Flags: 32, FontBBox: f.bbox, ItalicAngle: 0, Ascent: f.ascent, Descent: f.descent, CapHeight: f.cap, StemV: key === 'bold' ? 130 : 90, FontFile2: file });
      page.node.setFontDictionary(L.PDFName.of(key), put({ Type: 'Font', Subtype: 'TrueType', BaseFont: f.name, FirstChar: 32, LastChar: 255, Widths: f.widths, Encoding: 'WinAnsiEncoding', FontDescriptor: about }));
    });
    const picture = async (canvas, x, top, w, h) => page.drawImage(await doc.embedPng(canvas.toDataURL('image/png')), { x, y: H - top - h, width: w, height: h });
    const waiting = [];                          // Hindi words are pictures; they are placed at the end

    return {
      finish: () => Promise.all(waiting),
      rect(x, top, w, h, color) { page.drawRectangle({ x, y: H - top - h, width: w, height: h, color: colour(color) }); },
      frame(x, top, w, h, color) { page.drawRectangle({ x, y: H - top - h, width: w, height: h, borderColor: colour(color), borderWidth: 0.8 }); },
      async image(src, img, x, top, w, h) { page.drawImage(await doc.embedJpg(src), { x, y: H - top - h, width: w, height: h }); },
      write(t, x, top, { color, align, width: w }) {
        if (t.hindi) {                           // drawn by the phone as a sharp picture
          const k = 4, box = Math.max(...t.lines.map((l) => widthOf(l, t.size, t.bold))) + 4, canvas = document.createElement('canvas');
          canvas.width = Math.ceil(box * k);
          canvas.height = Math.ceil(t.height * k);
          const c = canvas.getContext('2d');
          c.scale(k, k);
          c.font = css(t.size, t.bold);
          c.fillStyle = color;
          t.lines.forEach((line, i) => c.fillText(line, 0, i * t.step + t.size * 1.02));
          waiting.push(picture(canvas, x + (align === 'center' ? (w - box) / 2 : align === 'right' ? w - box : 0), top, box, t.height));
          return;
        }
        t.lines.forEach((line, i) => {
          const free = align ? w - widthOf(line, t.size, t.bold) : 0;
          const left = x + (align === 'center' ? free / 2 : align === 'right' ? free : 0);
          page.pushOperators(L.pushGraphicsState(), L.beginText(), L.setFillingColor(colour(color)), L.setFontAndSize(t.bold ? 'bold' : 'regular', t.size),
            L.moveText(left, H - top - i * t.step - t.size * 0.88), L.showText(L.PDFHexString.of(codes(line).map((n) => n.toString(16).padStart(2, '0')).join(''))), L.endText(), L.popGraphicsState());
        });
      },
      logo(x, top, size) {
        const at = { x, y: H - top, scale: size / 400 };
        page.drawCircle({ x: x + size / 2, y: H - top - size / 2, size: size / 2, color: colour(NAVY) });
        page.drawCircle({ x: x + size / 2, y: H - top - size / 2, size: size * 0.445, borderColor: colour('#FFC400'), borderWidth: size * 0.025 });
        page.drawSvgPath(J_SHAPE, { ...at, borderColor: colour('#FFC400'), borderWidth: 40 });
        page.drawSvgPath(M_SHAPE, { ...at, borderColor: colour(NAVY), borderWidth: 22 });
        page.drawSvgPath(M_SHAPE, { ...at, color: L.rgb(1, 1, 1) });
      }
    };
  }

  async function makePdf(kind, data) {
    const hostel = hostelOf(data);
    const [rulesFile] = await Promise.all([getRules(hostel.rules), getLibraries()]);
    if (document.fonts) await Promise.all(['400', '600'].map((w) => document.fonts.load(`${w} 12px Plex`)));
    const doc = await PDFLib.PDFDocument.create();
    doc.setTitle(`${data.name}, ${hostel.name}`);
    doc.setAuthor(hostel.name);
    const surface = pdfPage(doc, doc.addPage([W, H]));
    await layout(surface, kind, data);
    await surface.finish();
    const rulesDoc = await PDFLib.PDFDocument.load(rulesFile);
    (await doc.copyPages(rulesDoc, rulesDoc.getPageIndices())).forEach((p) => doc.addPage(p));
    return doc.save();
  }

  // Same file names as the old hostel app. A guest's file begins with BH (boys hostel) or GH (girls hostel).
  function fileName(kind, data) {
    const safe = (s) => (s || '').trim().replace(/[\\/:*?"<>|]+/g, ' ').trim().replace(/\s+/g, '_');
    if (kind === 'renter') return `${safe(data.name)}_${safe(data.father_name) || 'father'}.pdf`;
    const now = new Date();
    return `${data.gender === 'Female' ? 'GH' : 'BH'}Guest_${safe(data.name)}_${now.toLocaleString('en-US', { month: 'long' })}_${now.getFullYear()}.pdf`;
  }

  return { hostelOf, show, makePdf, fileName, title, warmUp };
})();
