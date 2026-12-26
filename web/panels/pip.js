// The office in a small window that stays above other apps. It mirrors the room's own canvas,
// and keeps the office's clock running while its tab is in the background.
const width = 480,
  strip = 34;

export function createPip({ canvas, tick, summary }) {
  const support = globalThis.documentPictureInPicture;
  let win = null,
    mirror,
    g,
    status;

  function loop() {
    if (!win) return;
    win.requestAnimationFrame(loop);
    // A background tab gets no animation frames of its own.
    if (document.hidden) tick(performance.now());
    const w = Math.round(mirror.clientWidth * win.devicePixelRatio),
      h = Math.round(mirror.clientHeight * win.devicePixelRatio);
    if (!w || !h) return;
    if (mirror.width !== w || mirror.height !== h) {
      mirror.width = w;
      mirror.height = h;
    }
    const k = Math.min(w / canvas.width, h / canvas.height),
      across = Math.round(canvas.width * k),
      down = Math.round(canvas.height * k);
    g.fillStyle = '#15112a';
    g.fillRect(0, 0, w, h);
    g.imageSmoothingEnabled = k < 1;
    g.drawImage(canvas, (w - across) >> 1, (h - down) >> 1, across, down);
  }
  function build() {
    const doc = win.document;
    doc.title = 'After Hours';
    doc.documentElement.lang = 'en';
    const style = doc.createElement('style');
    style.textContent = `
      body { margin: 0; height: 100vh; display: grid; grid-template-rows: minmax(0, 1fr) ${strip}px; background: #201c37;
        color: #f6e3bb; font: 13px ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace; }
      canvas { width: 100%; height: 100%; display: block; }
      footer { display: flex; align-items: center; gap: 10px; padding: 0 4px 0 10px; border-top: 3px solid #a8663f; }
      p { flex: 1; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      button { min-height: 26px; padding: 2px 10px; border: 0; background: #48416d; color: #ffe0a6; font: inherit; cursor: pointer; }
      button:focus-visible { outline: 2px solid #ffc071; }`;
    mirror = doc.createElement('canvas');
    mirror.setAttribute('role', 'img');
    mirror.setAttribute('aria-label', 'The office');
    g = mirror.getContext('2d', { alpha: false });
    status = doc.createElement('p');
    const back = doc.createElement('button');
    back.textContent = 'Back to the office';
    back.onclick = () => {
      window.focus();
      win?.close();
    };
    const footer = doc.createElement('footer');
    footer.append(status, back);
    doc.head.append(style);
    doc.body.append(mirror, footer);
  }
  return {
    supported: !!support,
    get open() {
      return !!win;
    },
    // Needs a click or a key press. Answers in words what happened.
    async toggle() {
      if (win) {
        win.close();
        return 'Closed the small window.';
      }
      if (!support) return 'This browser cannot keep a page above other windows. Chrome and Edge on a computer can.';
      try {
        win = await support.requestWindow({ width, height: Math.round((width * canvas.height) / canvas.width) + strip });
      } catch {
        return 'The browser did not allow the small window. Try the button again.';
      }
      win.addEventListener('pagehide', () => (win = null), { once: true });
      build();
      status.textContent = summary();
      loop();
      return 'The office stays above other windows until you close it.';
    },
    update() {
      if (win) status.textContent = summary();
    },
    close: () => win?.close(),
  };
}
