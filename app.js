/* Pages, password, forms, download and email.
   Photos are in photo.js. The page of the PDF is in paper.js. */
'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const el = (tag, props = {}, ...inside) => { const e = Object.assign(document.createElement(tag), props); e.append(...inside); return e; };

// Loads a library only when it is needed, and only once.
const loaded = {};
function loadScript(src) {
  if (!loaded[src]) {
    loaded[src] = new Promise((done, fail) => {
      const tag = el('script', { src, onload: done });
      tag.onerror = () => { delete loaded[src]; tag.remove(); fail(new Error('Could not load ' + src)); };
      document.head.append(tag);
    });
  }
  return loaded[src];
}

// Memory of this browser tab only. It survives a reload and is gone when the tab is closed.
const memory = {
  read(key) { try { return JSON.parse(sessionStorage.getItem('hostel:' + key)); } catch (e) { return null; } },
  write(key, value) { try { sessionStorage.setItem('hostel:' + key, JSON.stringify(value)); } catch (e) { /* full or blocked */ } },
  remove(key) { try { sessionStorage.removeItem('hostel:' + key); } catch (e) { /* blocked */ } }
};

/* ================= names and links from config.js ================= */

if (!window.HOSTEL || !HOSTEL.girls || !HOSTEL.boys) {
  $('#hostels').hidden = true;
  $('#gate').hidden = false;
  $('#login-error').textContent = 'config.js is old or has a mistake. Upload the right one.';
  throw new Error('config.js');
}
$$('[data-text]').forEach((e) => { e.textContent = HOSTEL[e.dataset.text]; });
document.title = HOSTEL.name;
$('#phones').append(...HOSTEL.phones.map((n) => el('a', { href: 'tel:+91' + n, textContent: n.slice(0, 5) + ' ' + n.slice(5) })));

// Girls Hostel and Boys Hostel open their own websites. A hostel without a website yet says "Coming soon".
$$('[data-hostel]').forEach((link) => {
  const { site } = HOSTEL[link.dataset.hostel];
  if (site) { link.href = site; return; }
  link.addEventListener('click', (event) => {
    event.preventDefault();
    $('span', link).textContent = 'Coming soon';
  });
});

/* ================= password ================= */

let session = memory.read('session');            // { mail: link } after the right password, otherwise null

const fromBase64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));

// Returns null for a wrong password. The real password is not written anywhere in these files.
async function unlock(password) {
  const [, rounds, salt, hash] = HOSTEL.passwordHash.split('$');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-512', salt: fromBase64(salt), iterations: Number(rounds) }, key, 512));
  if (toBase64(bits.slice(0, 32)) !== hash) return null;
  return { mail: await openMailLink(bits.slice(32)) };
}

// The email link is locked with the same password, so visitors of the site cannot read or misuse it.
async function openMailLink(secret) {
  if (!HOSTEL.mailLink || HOSTEL.mailLink.startsWith('http')) return HOSTEL.mailLink;
  try {
    const [iv, data] = HOSTEL.mailLink.split('.').map(fromBase64);
    const key = await crypto.subtle.importKey('raw', secret, 'AES-GCM', false, ['decrypt']);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data));
  } catch (e) {
    return 'broken';
  }
}

const passwordBox = $('#password');
function sayLogin(text) {
  $('#login-error').textContent = text;
  $('#login .field').classList.toggle('bad', !!text);
  passwordBox.setAttribute('aria-invalid', !!text);
}
passwordBox.addEventListener('input', () => sayLogin(''));

$('#show-password').addEventListener('click', (event) => {
  const show = passwordBox.type === 'password';
  passwordBox.type = show ? 'text' : 'password';
  event.currentTarget.textContent = show ? 'Hide' : 'Show';
  event.currentTarget.setAttribute('aria-pressed', show);
});

$('#login').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('#login-button'), password = passwordBox.value.trim();
  if (button.disabled) return;
  if (!password) { sayLogin('Write the password.'); passwordBox.focus(); return; }
  if (!HOSTEL.passwordHash) { sayLogin('There is no password in config.js yet.'); return; }
  if (!window.crypto || !crypto.subtle) { sayLogin('Open this page with its https link.'); return; }
  button.disabled = true;
  button.textContent = 'Checking';
  let found = null;
  try { found = await unlock(password); } finally { button.disabled = false; button.textContent = 'Continue'; }
  if (!found) { sayLogin('This password is wrong.'); passwordBox.select(); return; }
  session = found;
  memory.write('session', session);
  passwordBox.value = '';
  sayLogin('');
  location.hash = 'menu';
});

function lock() { session = null; memory.remove('session'); }
$('#logout').addEventListener('click', () => {
  Object.values(forms).forEach((form) => form.clear());
  lock();
  location.hash = 'add';
});

/* ================= which page is open =================
   #home is the first page and #add is the page with the password. After the password come
   #menu, #renter, #renter-check, #visitor, #visitor-check and #done */

const NAMES = { renter: 'Permanent renter', visitor: 'Visitor' };
const longDate = (date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

let finished = null;                             // the last PDF that was made
let open = { page: 'home', view: '' };           // view: form, check or done
let sayMissing = false;                          // the form must show what is missing when it opens
const trail = [];                                // the way we came, so that Back really goes back

function showPage() {
  Photo.close();
  if ($('#ask').open) $('#ask').close();
  let [, page, check] = location.hash.match(/^#(add|menu|renter|visitor|done)(-check)?$/) || [null, 'home'];
  if (page === 'home' || page === 'add') lock();
  else if (!session) { history.replaceState(null, '', '#add'); page = 'add'; }
  if (page === 'done' && !finished) { history.replaceState(null, '', '#menu'); page = 'menu'; }
  open = { page, view: page === 'done' ? 'done' : forms[page] ? (check ? 'check' : 'form') : '' };
  if (trail[trail.length - 2] === location.hash) trail.pop(); else if (trail[trail.length - 1] !== location.hash) trail.push(location.hash);

  if (page === 'menu') Object.values(forms).forEach((form) => { if (form.finished) form.clear(); });
  const front = page === 'home' || page === 'add';
  $('#front').hidden = !front;
  $('#front').dataset.page = page;
  $('#add').hidden = $('#hostels').hidden = page !== 'home';
  $('#gate').hidden = page !== 'add';
  $('#app').hidden = front;
  $('#menu').hidden = page !== 'menu';
  $('#desk').hidden = !open.view;
  $('#app').toggleAttribute('data-split', !!open.view);
  window.scrollTo(0, 0);

  if (page === 'add' && ['', '#home'].includes(trail[trail.length - 2])) passwordBox.focus({ preventScroll: true });
  if (page === 'menu') {
    $('#today').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long' }) + ', ' + longDate(new Date());
    $('#menu h1').focus({ preventScroll: true });
  }
  if (open.view) showDesk();
  showMail();
}
window.addEventListener('hashchange', showPage);

function showDesk() {
  const { page, view } = open, kind = view === 'done' ? finished.kind : page, form = forms[kind];
  if (view !== 'done' && form.empty) form.clear();   // sets today's date again if the page stayed open since yesterday
  const hostel = Paper.hostelOf(view === 'done' ? finished.data : form.read());
  Paper.warmUp(hostel);

  $('#desk').dataset.view = view;
  $('#title').textContent = { form: NAMES[kind], check: 'Check the details', done: view === 'done' && finished.name }[view];
  $('#subtitle').textContent = view === 'form' ? '' : `${NAMES[kind]}, ${hostel.name}`;
  $('#check-rules').textContent = `The rules of ${hostel.name} are added as the next page.`;
  const back = $('#back');
  back.hidden = view === 'done';
  back.href = view === 'check' ? '#' + kind : '#menu';
  back.lastChild.textContent = view === 'check' ? 'Back to the form' : 'New registration';

  Object.values(forms).forEach((f) => { f.el.hidden = view !== 'form' || f !== form; });
  $('#check').hidden = view !== 'check';
  $('#finished').hidden = view !== 'done';
  $('#form-error').textContent = '';
  $('#clear').hidden = view !== 'form';
  $('#edit').hidden = view === 'form';
  $('#next').textContent = { form: 'Next', check: 'Download PDF', done: 'New registration' }[view];

  drawPage();
  $('#title').focus({ preventScroll: true });
  if (sayMissing && view === 'form') form.showErrors();
  sayMissing = false;
}

// Draws the page of the PDF beside the form. Many changes in one moment are drawn once.
let waiting = false;
function drawPage() {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => {
    waiting = false;
    const { page, view } = open;
    if (view === 'done') Paper.show($('#page'), finished.kind, finished.data, { now: finished.date });
    else if (view) Paper.show($('#page'), page, forms[page].read(), { draft: view === 'form' });
  });
}
window.addEventListener('resize', drawPage);

$('#back').addEventListener('click', (event) => {
  if (trail[trail.length - 2] === event.currentTarget.hash) { event.preventDefault(); history.back(); }
});

$('#next').addEventListener('click', async (event) => {
  const { page, view } = open, form = forms[page], button = event.currentTarget;
  if (view === 'done') location.hash = 'menu';
  if (view === 'check') makePdf(form);
  if (view !== 'form') return;
  button.disabled = true;
  button.textContent = 'Opening photo';           // seen only while a big photo is still opening
  await Photo.ready();
  button.disabled = false;
  if (open.page !== page || open.view !== view) return;
  button.textContent = 'Next';
  if (!form.showErrors()) location.hash = page + '-check';
});
$('#edit').addEventListener('click', () => {
  if (open.view === 'done') location.hash = finished.kind; else $('#back').click();
});
$('#clear').addEventListener('click', () => {
  if ($('#ask').showModal) $('#ask').showModal(); else forms[open.page].clear();
});
$('#ask').addEventListener('click', (event) => {
  const answer = event.target === event.currentTarget ? 'no' : (event.target.closest('[data-ask]') || { dataset: {} }).dataset.ask;
  if (!answer) return;
  $('#ask').close();
  if (answer === 'yes') { forms[open.page].clear(); drawPage(); window.scrollTo(0, 0); }
});

/* ================= writing in the boxes ================= */

const todayIso = () => { const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const hindiDigits = (s) => s.replace(/[०-९]/g, (d) => d.charCodeAt(0) - 0x0966);
const digitsOf = (s) => hindiDigits(s).replace(/\D/g, '');

// each kind of box shows its number in an easy way: 94159 70296, 14/08/2004, 2,000
const LOOK = {
  mobile(v) {
    let d = digitsOf(v);
    if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
    if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
    d = d.slice(0, 10);
    return d.length > 5 ? d.slice(0, 5) + ' ' + d.slice(5) : d;
  },
  date(v) { const d = digitsOf(v).slice(0, 8); return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/'); },
  money(v) { const d = digitsOf(v).slice(0, 7); return d ? Number(d).toLocaleString('en-IN') : ''; }
};
const lookOf = (input) => ['mobile', 'date', 'money'].find((k) => k in input.dataset);

// changes how a number looks without moving the cursor to a wrong place
function restyle(input) {
  const kind = lookOf(input), old = input.value;
  const value = kind ? LOOK[kind](old) : input.tagName === 'INPUT' && input.type !== 'date' ? hindiDigits(old) : old;
  if (value === old) return;
  const before = digitsOf(old.slice(0, input.selectionStart)).length, atEnd = input.selectionStart === old.length;
  input.value = value;
  if (document.activeElement !== input) return;
  let at = value.length;
  if (!atEnd) for (at = 0; at < value.length && digitsOf(value.slice(0, at)).length < before; at++);
  input.setSelectionRange(at, at);
}

function readDate(text) {                        // 14/08/2004 -> a real date, or null
  const [, d, m, y] = (text.match(/^(\d\d)\/(\d\d)\/(\d{4})$/) || []).map(Number);
  const date = new Date(y, m - 1, d);
  return y > 1900 && date.getDate() === d && date.getMonth() === m - 1 && date <= new Date() ? date : null;
}

function setupForm(box) {
  const kind = box.dataset.kind;
  const inputs = $$('input[name]:not([type="radio"]), textarea[name]', box);
  const genders = $$('input[name="gender"]', box), genderBox = $('.choice', box);
  const form = { kind, el: box, finished: false, empty: true, job: null };
  const photos = form.photos = $$('.photo', box).map((b) => Photo.setup(b, () => save(true)));

  const texts = () => ({
    gender: genders.filter((g) => g.checked).map((g) => g.value).join(''),
    ...Object.fromEntries(inputs.map((i) => [i.name, i.value.trim()]))
  });
  const pictures = () => Object.fromEntries(photos.map((p) => [p.field, p.value]));
  form.read = () => {
    const data = { ...texts(), ...pictures() };
    inputs.forEach((i) => { if (['mobile', 'money'].includes(lookOf(i))) data[i.name] = digitsOf(data[i.name]); });
    return data;
  };

  // Keeps a half-filled form safe if the phone reloads the page. Photos are big, so they are
  // written only when a photo changes, and typing stays fast.
  function save(photosToo) {
    if (photosToo || form.finished) memory.write(kind + '-photos', pictures());
    memory.write(kind, texts());
    form.finished = form.empty = false;
    allPhotosText();
    drawPage();
  }
  // the camera button takes only the photos that are still missing
  function allPhotosText() {
    const left = photos.filter((p) => !p.value).length;
    $('[data-all-photos]', box).textContent = left === photos.length ? 'Take all photos' : left ? 'Take the other photos' : 'Take all photos again';
  }
  const forget = form.forget = () => { memory.remove(kind); memory.remove(kind + '-photos'); };

  // small answers beside the boxes: age, nights, money still to pay, how many digits
  function hints() {
    const d = form.read(), out = (name) => $(`[data-for="${name}"]`, box);
    if (out('dob')) {
      const born = readDate(d.dob), t = new Date();
      const age = born && t.getFullYear() - born.getFullYear() - (t < new Date(t.getFullYear(), born.getMonth(), born.getDate()) ? 1 : 0);
      out('dob').textContent = born ? age + ' years' : '';
    }
    if (out('nights')) {
      const n = Math.round((Date.parse(d.leaving_date) - Date.parse(d.start_date)) / 864e5);
      out('nights').textContent = n > 0 && n < 400 ? n + (n === 1 ? ' night' : ' nights') : n === 0 ? 'Leaves the same day' : '';
      const left = d.total_rent - d.advance;
      out('balance').textContent = d.total_rent && d.advance ? (left > 0 ? `₹${left.toLocaleString('en-IN')} still to pay` : left === 0 ? 'Fully paid' : '') : '';
    }
    $$('.count', box).forEach((count) => {
      const n = digitsOf(count.previousElementSibling.value).length;
      count.textContent = n && n < 10 ? n + ' of 10' : '';
    });
  }

  form.fill = (values) => {
    genders.forEach((g) => { g.checked = g.value === values.gender; });
    inputs.forEach((i) => { i.value = values[i.name] || ''; });
    photos.forEach((p) => p.set(values[p.field], false));
    hints();
    allPhotosText();
  };
  form.clear = () => {
    form.fill({});
    $$('[data-default="today"]', box).forEach((i) => { i.value = todayIso(); });
    form.finished = false;
    form.empty = true;
    form.job = null;
    [genderBox, ...inputs].forEach((i) => showError(i, ''));
    forget();
    hints();
  };

  function check() {
    const d = form.read(), errors = {};
    if (!d.gender) errors.gender = 'Choose the gender.';
    if (!d.name) errors.name = 'Write the full name.';
    if ((kind === 'renter' || d.whatsapp) && d.whatsapp.length !== 10) errors.whatsapp = 'Write a 10-digit number.';
    if (d.dob && !readDate(d.dob)) errors.dob = 'Write the date like 14/08/2004.';
    if (d.start_date && d.leaving_date && d.leaving_date < d.start_date) errors.leaving_date = 'This is before the start date.';
    if (kind === 'renter') {
      if (!d.dob) errors.dob = 'Write the date of birth.';
      if (!d.address) errors.address = 'Write the address.';
      if (!d.father_name) errors.father_name = "Write the father's name.";
      if (digitsOf(d.father_mobile).length < 10) errors.father_mobile = 'Write a 10-digit number.';
      if (!d.mother_name) errors.mother_name = "Write the mother's name.";
    }
    photos.forEach((p) => { if (!p.optional && !p.value) errors[p.field] = 'Add this photo.'; });
    return errors;
  }
  function showError(input, text) {
    const field = input.closest('.field');
    let note = $('.error', field);
    if (!note && !text) return;
    if (!note) {
      note = el('p', { className: 'error', id: input.id + '-error' });
      input.setAttribute('aria-describedby', note.id);
      field.append(note);
    }
    note.textContent = text;
    field.classList.toggle('bad', !!text);
    input.setAttribute('aria-invalid', !!text);
  }
  // shows what is missing or wrong and goes to the first one; returns true if there is one
  form.showErrors = () => {
    const errors = check();
    [genderBox, ...inputs].forEach((i) => showError(i, errors[i.name] || ''));
    photos.forEach((p) => p.showError(errors[p.field] || ''));
    const first = $('.bad', box);
    if (first) {
      $('input:not([type="file"]), textarea, button', first).focus({ preventScroll: true });
      first.scrollIntoView({ block: 'center' });
    }
    return !!first;
  };

  box.addEventListener('input', (event) => {
    const input = event.target;
    if (!input.name) return;
    if (input.type === 'radio') Paper.warmUp(Paper.hostelOf(form.read()));
    else if (!event.isComposing || lookOf(input)) restyle(input);
    if (input.closest('.field').classList.contains('bad') && !check()[input.name]) showError(input.type === 'radio' ? genderBox : input, '');
    hints();
    save();
  });

  // Enter goes to the next box, and after the last box to the photos. It never makes the PDF.
  box.addEventListener('submit', (event) => event.preventDefault());
  genderBox.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); inputs[0].focus(); } });
  inputs.forEach((input, i) => {
    if (input.tagName !== 'INPUT') return;
    input.enterKeyHint = 'next';
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      if (inputs[i + 1]) inputs[i + 1].focus(); else { input.blur(); $('[data-photos]', box).scrollIntoView(); }
    });
  });

  $('[data-all-photos]', box).addEventListener('click', () => Photo.takeAll(photos));

  const draft = memory.read(kind);               // written before a reload
  if (draft) { form.fill({ ...draft, ...memory.read(kind + '-photos') }); form.empty = false; } else form.clear();
  return form;
}

const forms = {};
$$('form.entry').forEach((box) => { forms[box.dataset.kind] = setupForm(box); });

/* ================= PDF, download and email ================= */

async function makePdf(form) {
  const button = $('#next'), error = $('#form-error'), kind = form.kind;
  if (button.disabled) return;
  error.textContent = '';
  button.disabled = true;
  button.textContent = 'Making PDF';
  try {
    await Photo.ready();                         // a photo may still be opening
    if (form.showErrors()) {                     // something needed is missing: go back and show it on the form
      sayMissing = true;
      $('#back').click();
      return;
    }
    const data = form.read();
    ['name', 'father_name', 'mother_name'].forEach((n) => { if (data[n]) data[n] = Paper.title(data[n]); });
    const blob = new Blob([await Paper.makePdf(kind, data)], { type: 'application/pdf' });
    if (finished) URL.revokeObjectURL(finished.url);
    finished = {
      kind, data, name: data.name, date: new Date(), blob, fileName: Paper.fileName(kind, data), url: URL.createObjectURL(blob),
      link: session ? session.mail : '', mail: 'off'
    };
    settle(form.job);                            // a corrected PDF replaces the earlier email
    form.job = finished;
    form.finished = true;                        // the form is emptied when a new registration starts
    form.forget();
    showFinished();
    location.hash = 'done';
    download();
    sendMail(finished);
  } catch (e) {
    console.error(e);
    error.textContent = navigator.onLine === false || /load|fetch|rules/i.test(e.message)
      ? 'The PDF was not made. Check the internet and press the button again.'
      : 'The PDF was not made. Press the button again. If it still fails, remove the photos one by one and try.';
  } finally {
    button.disabled = false;
    if (open.view === 'check') button.textContent = 'Download PDF';
  }
}

function showFinished() {
  $('#done-file').textContent = finished.fileName;
  const again = $('#done-again');
  again.href = finished.url;
  again.download = finished.fileName;
}

function download() {
  const a = el('a', { href: finished.url, download: finished.fileName });
  document.body.append(a);
  a.click();
  a.remove();
}

const outbox = [];                               // emails that are going, or did not go

function settle(job) {                           // this email needs no more attention
  if (outbox.includes(job)) outbox.splice(outbox.indexOf(job), 1);
}

async function sendMail(job) {
  if (!job.link || job.link === 'broken') {
    job.mail = job.link || 'off';
    showMail();
    return;
  }
  if (!outbox.includes(job)) outbox.push(job);
  job.mail = 'sending';
  showMail();
  try {
    const base64 = await new Promise((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result.split(',')[1]);
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(job.blob);
    });
    const d = job.data;
    const res = await fetch(job.link, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // Google's script accepts only this kind from a web page
      body: JSON.stringify({
        kind: job.kind, name: `${d.name} (${d.gender === 'Female' ? 'Girls' : 'Boys'} Hostel)`, whatsapp: d.whatsapp, room: d.room_no || '',
        from: d.start_date || '', to: d.leaving_date || '', fileName: job.fileName, pdf: base64
      })
    });
    const answer = await res.json();
    if (!answer.ok) throw new Error(answer.error);
    job.mail = 'sent';
    settle(job);
  } catch (e) {
    console.error('Email:', e);
    job.mail = 'failed';
    job.reason = e instanceof TypeError || e instanceof SyntaxError
      ? 'Not sent. Check the internet and send it again. If it never goes, check the email steps in owner-tools.'
      : 'Not sent. ' + e.message;
  }
  showMail();
}

const MAIL_TEXT = {
  off: 'Not set up yet. The PDF is only on this device.',
  broken: 'Not working. The password and the email link in config.js do not match. Make config.js again with setup.html.',
  sending: 'Sending. Keep this page open.',
  sent: 'Sent to your inbox'
};

function sendAgainButton(job) {
  return el('button', { type: 'button', className: 'link', textContent: 'Send again', onclick: () => sendMail(job) });
}

function showMail() {
  if (finished) {
    const box = $('#done-mail');
    box.dataset.state = finished.mail;
    box.replaceChildren(el('h2', { textContent: 'Email' }), el('p', { textContent: MAIL_TEXT[finished.mail] || finished.reason }));
    if (finished.mail === 'failed') box.append(sendAgainButton(finished));
  }
  const rest = outbox.filter((job) => !(open.view === 'done' && job === finished));
  const bar = $('#mailbar');
  bar.hidden = !rest.length;
  bar.replaceChildren(...rest.map((job) => {
    const row = el('div', {}, job.mail === 'failed' ? `The email for ${job.name} was not sent` : `Sending the email for ${job.name}`);
    if (job.mail === 'failed') row.append(sendAgainButton(job));
    return row;
  }));
}

window.addEventListener('beforeunload', (event) => {
  if (outbox.some((job) => job.mail === 'sending')) event.preventDefault();
});

showPage();
