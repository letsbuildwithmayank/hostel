/* Photos.
   Many phones show only "upload" and hide the camera when a page asks for a photo. So every photo here has
   its own two buttons: Camera (inside the page, or the phone's camera app if the browser blocks that) and
   Upload (gallery or files). */
'use strict';

const Photo = (() => {
  // shape of the box, biggest side in pixels, and the line shown on the camera
  const SHAPES = {
    face: { ratio: 6 / 7, max: 1000, hint: 'Keep the face inside the frame' },
    card: { ratio: 3 / 2, max: 1600, hint: 'Fill the frame with the card' }
  };
  const working = new Set();                     // photos that are still opening

  /* ---------- turn any photo into a small, upright JPEG ---------- */

  function draw(source, sx, sy, sw, sh, max, turn) {
    const scale = Math.min(1, max / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale)), h = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = turn ? h : w;
    canvas.height = turn ? w : h;
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff';                        // see-through PNGs get a white background
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.imageSmoothingQuality = 'high';
    if (turn) { c.translate(h, 0); c.rotate(Math.PI / 2); }
    c.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.85);
  }

  function openImage(src) {
    return new Promise((done, fail) => {
      const img = new Image();
      img.onload = () => (img.naturalWidth ? done(img) : fail(new Error('empty')));
      img.onerror = () => fail(new Error('unreadable'));
      img.src = src;
    });
  }

  async function openFile(file) {
    const url = URL.createObjectURL(file);
    try { return await openImage(url); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }

  async function isHeic(file) {                  // the photo format of iPhones and some Android phones
    const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 32).arrayBuffer()));
    return head.slice(4, 8) === 'ftyp' && /hei|hev|mif1|msf1/.test(head);
  }

  async function readFile(file, max) {
    let img;
    try {
      img = await openFile(file);
    } catch (e) {
      if (!(await isHeic(file))) throw e;
      await loadScript('lib/heic-to.js');        // big library, so it loads only for such photos
      img = await openFile(await HeicTo({ blob: file, type: 'image/jpeg', quality: 0.92 }));
    }
    return draw(img, 0, 0, img.naturalWidth, img.naturalHeight, max);
  }

  async function rotate(dataUrl) {
    const img = await openImage(dataUrl);
    return draw(img, 0, 0, img.naturalWidth, img.naturalHeight, Infinity, true);
  }

  /* ---------- one photo box on a form ---------- */

  function setup(box, onChange) {
    const label = box.dataset.label, shape = SHAPES[box.dataset.shape];
    box.innerHTML = `
      <div class="thumb"><svg class="icon"><use href="#i-${box.dataset.icon}"/></svg><img alt="" hidden><span class="busy" hidden>Opening</span></div>
      <div>
        <p class="name"></p><p class="note" role="status"></p><p class="error" role="alert"></p>
        <div class="photo-do"><button type="button" data-act="camera">Camera</button><button type="button" data-act="upload">Upload</button></div>
        <div class="photo-edit" hidden><button type="button" class="link" data-act="rotate">Rotate</button><button type="button" class="link" data-act="remove">Remove</button></div>
      </div>
      <input type="file" accept="image/*" tabindex="-1" aria-hidden="true">
      <input type="file" accept="image/*" capture="environment" tabindex="-1" aria-hidden="true">`;
    const find = (s) => box.querySelector(s);
    const [gallery, phoneCamera] = box.querySelectorAll('input');
    const img = find('img'), optional = 'optional' in box.dataset;
    let value = '';
    find('.name').textContent = optional ? label : label + ' *';
    box.querySelectorAll('[data-act]').forEach((b) => b.setAttribute('aria-label', `${label}: ${b.textContent}`));

    const slot = {
      field: box.dataset.field, label, shape, optional, box,
      get value() { return value; },
      set(next, tellForm = true) {
        value = next || '';
        img.hidden = !value;
        if (value) img.src = value; else img.removeAttribute('src');
        find('.photo-edit').hidden = !value;
        find('.note').textContent = value ? 'Added' : optional ? 'Optional' : '';
        slot.showError('');
        if (tellForm) onChange();
      },
      showError(text) {
        find('.error').textContent = text;
        box.classList.toggle('bad', !!text);
      },
      upload: () => gallery.click(),
      openPhoneCamera: () => phoneCamera.click()
    };
    slot.set('', false);

    const pick = async (event) => {
      const input = event.target, file = input.files[0];
      if (!file) return;
      const job = readFile(file, shape.max);
      working.add(job);
      find('.busy').hidden = false;
      try {
        slot.set(await job);
        await img.decode();
        if (shape === SHAPES.card && img.naturalHeight > img.naturalWidth) find('.note').textContent = 'Added. If it is sideways, press Rotate.';
      } catch (e) {
        slot.showError('This photo could not be opened. Take a photo, or choose another one.');
      } finally {
        working.delete(job);
        find('.busy').hidden = true;
        input.value = '';                        // so the same photo can be chosen again
      }
    };
    gallery.addEventListener('change', pick);
    phoneCamera.addEventListener('change', pick);
    box.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-act]'), act = button && button.dataset.act;
      if (act === 'camera') Camera.open([slot]);
      if (act === 'upload') slot.upload();
      if (act === 'rotate') slot.set(await rotate(slot.value));
      if (act === 'remove') { slot.set(''); find('[data-act="camera"]').focus(); }
    });
    return slot;
  }

  /* ---------- the camera inside the page ---------- */

  const Camera = (() => {
    const dialog = document.getElementById('camera');
    const find = (s) => dialog.querySelector(s);
    const video = find('video'), frame = find('.cam-frame'), still = find('.cam-frame img'), flip = find('[data-cam="flip"]');
    let list = [], at = 0, slot, stream, shot, facing = 'environment', closedByBack = false, ticket = 0;

    const state = (name) => { dialog.dataset.state = name; };

    function stop() {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      stream = null;
      video.srcObject = null;
    }

    async function start() {
      const mine = ++ticket;                     // ignore an older request that finishes late
      stop();
      state('starting');
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1440 } }
        });
        if (mine !== ticket || !dialog.open) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        const track = s.getVideoTracks()[0];
        track.addEventListener('ended', () => { if (stream === s && dialog.dataset.state === 'live') start(); });
        const can = track.getCapabilities ? track.getCapabilities() : {};
        if (can.focusMode && can.focusMode.includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        video.classList.toggle('mirror', facing === 'user');
        video.srcObject = s;
        await video.play();
        if (mine !== ticket) return;
        const cameras = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
        flip.style.visibility = cameras.length > 1 ? '' : 'hidden';
        state('live');
        size();
      } catch (e) {
        if (mine !== ticket || !dialog.open) return;
        stop();
        const why = {
          NotAllowedError: 'The camera is blocked for this site. Allow it in the browser settings, or use one of these.',
          NotReadableError: 'Another app is using the camera. Close that app and try again, or use one of these.',
          NotFoundError: 'No camera was found on this device.'
        };
        find('#cam-error').textContent = why[e.name] || 'The camera did not open. Use one of these.';
        state('error');
      }
    }

    // the frame has the shape of the photo and always fits on the screen
    function size() {
      if (!dialog.open || !slot) return;
      const stage = find('.cam-stage'), r = slot.shape.ratio;
      const w = Math.min(stage.clientWidth - 32, (stage.clientHeight - 150) * r, 760);
      frame.style.width = w + 'px';
      frame.style.height = w / r + 'px';
    }
    window.addEventListener('resize', size);

    function shoot() {
      if (!video.videoWidth) return;
      // cut out exactly the part of the picture that is inside the frame
      const v = video.getBoundingClientRect(), f = frame.getBoundingClientRect();
      const k = Math.max(v.width / video.videoWidth, v.height / video.videoHeight);
      const x = (f.left - v.left - (v.width - video.videoWidth * k) / 2) / k, y = (f.top - v.top - (v.height - video.videoHeight * k) / 2) / k;
      const sx = facing === 'user' ? video.videoWidth - x - f.width / k : x;
      shot = draw(video, sx, y, f.width / k, f.height / k, slot.shape.max);
      still.src = shot;
      state('shot');
      find('[data-cam="use"]').focus();
    }

    // shows the camera for the photo number i of the list
    function turnTo(i) {
      at = i;
      slot = list[i];
      find('#cam-title').textContent = slot.label;
      find('#cam-count').textContent = list.length > 1 ? `Photo ${i + 1} of ${list.length}${slot.optional ? ', optional' : ''}` : '';
      find('#cam-hint').textContent = slot.shape.hint;
      find('[data-cam="skip"]').hidden = list.length < 2;
      size();
    }
    function next() {
      if (at + 1 < list.length) { turnTo(at + 1); if (stream) state('live'); else start(); size(); } else dialog.close();
    }

    const goBack = () => { closedByBack = true; dialog.close(); };

    function open(slots) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !dialog.showModal) { slots[0].openPhoneCamera(); return; }
      list = slots;
      dialog.showModal();
      history.pushState({ camera: true }, '');   // the phone's Back button closes the camera, not the form
      window.addEventListener('popstate', goBack);
      turnTo(0);
      start();
    }

    dialog.addEventListener('close', () => {
      ticket++;
      stop();
      still.removeAttribute('src');
      window.removeEventListener('popstate', goBack);
      if (!closedByBack) history.back();
      closedByBack = false;
    });

    dialog.addEventListener('click', (event) => {
      const button = event.target.closest('[data-cam]');
      if (!button) return;
      const act = button.dataset.cam;
      if (act === 'close') dialog.close();
      if (act === 'shoot') shoot();
      if (act === 'retake') { if (stream) state('live'); else start(); }
      if (act === 'retry') start();
      if (act === 'flip') { facing = facing === 'user' ? 'environment' : 'user'; start(); }
      if (act === 'use') { slot.set(shot); next(); }
      if (act === 'skip') next();
      if (act === 'phone') { slot.openPhoneCamera(); dialog.close(); }
      if (act === 'gallery') { slot.upload(); dialog.close(); }
    });

    // phones switch the camera off when you leave the browser, so start it again on return
    document.addEventListener('visibilitychange', () => {
      if (dialog.open && !document.hidden && dialog.dataset.state === 'live') start();
    });

    return { open, close: () => dialog.open && dialog.close() };
  })();

  // "Take all photos": one after another, only the boxes that are still empty
  function takeAll(slots) {
    const empty = slots.filter((s) => !s.value);
    Camera.open(empty.length ? empty : slots);
  }

  return { setup, takeAll, close: () => Camera.close(), ready: () => Promise.allSettled([...working]) };
})();
