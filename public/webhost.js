/* Nova — top-level host for the live browser <webview> elements.

   Electron only registers the <webview> tag in the main frame, and the bot's
   computer viewer runs inside an iframe (computer.html). So the real Chromium
   webviews live here in the app window, in a layer on top of the viewer
   screen-box, positioned over the viewer's Browser window page area.

   computer.html talks to this host through window.parent.NovaWebHost (direct,
   same-origin calls) and receives guest events back via __novaWebEvent(). */

export function createTopWebHost({ getFrame, getLayer }) {
  const live = (() => {
    try {
      return typeof document.createElement('webview').loadURL === 'function';
    } catch {
      return false;
    }
  })();

  const entries = new Map(); // winId -> { winId, el }
  let lastLayout = null; // { awake, interactive, visible, windows: [{ id, left, top, width, height, z }] }

  function frameEl() {
    try {
      return getFrame();
    } catch {
      return null;
    }
  }

  function layerEl() {
    try {
      return getLayer();
    } catch {
      return null;
    }
  }

  function frameWindow() {
    try {
      return frameEl()?.contentWindow || null;
    } catch {
      return null;
    }
  }

  function emit(winId, type, data) {
    const w = frameWindow();
    try {
      w?.__novaWebEvent?.({ winId, type, ...(data || {}) });
    } catch {
      /* iframe navigated away or is not ready */
    }
  }

  function forward(winId, type) {
    return (evt) => {
      if (!entries.has(winId)) return;
      if (type === 'did-navigate' || type === 'did-navigate-in-page') {
        emit(winId, type, { url: evt?.url || '', isMainFrame: evt?.isMainFrame });
      } else if (type === 'page-title-updated') {
        emit(winId, type, { title: evt?.title || '' });
      } else if (type === 'did-fail-load') {
        emit(winId, type, {
          errorCode: evt?.errorCode,
          isMainFrame: evt?.isMainFrame,
          validatedURL: evt?.validatedURL || '',
        });
      } else {
        emit(winId, type);
      }
    };
  }

  const EVENTS = [
    'dom-ready',
    'did-start-loading',
    'did-stop-loading',
    'did-navigate',
    'did-navigate-in-page',
    'page-title-updated',
    'did-fail-load',
  ];

  function applyRect(entry, layout) {
    const el = entry.el;
    const win = layout?.windows?.find((w) => w.id === entry.winId);
    const show = !!(
      layout &&
      layout.visible &&
      layout.awake &&
      win &&
      win.width >= 2 &&
      win.height >= 2
    );
    if (!show) {
      el.style.display = 'none';
      el.style.pointerEvents = 'none';
      return;
    }
    el.style.display = 'flex';
    el.style.left = `${Math.round(win.left * 100) / 100}px`;
    el.style.top = `${Math.round(win.top * 100) / 100}px`;
    el.style.width = `${Math.round(win.width * 100) / 100}px`;
    el.style.height = `${Math.round(win.height * 100) / 100}px`;
    el.style.zIndex = String(win.z || 1);
    el.style.pointerEvents = layout.interactive ? 'auto' : 'none';
  }

  function applyAll() {
    for (const entry of entries.values()) applyRect(entry, lastLayout);
  }

  const host = {
    live,

    ensure(winId, src) {
      if (!live || !winId || entries.has(winId)) return;
      const layer = layerEl();
      if (!layer || !/^https?:\/\//i.test(String(src || ''))) return;
      const el = document.createElement('webview');
      el.className = 'nova-web-global';
      el.setAttribute('partition', 'persist:nova-web');
      el.setAttribute('webpreferences', 'contextIsolation=yes,sandbox=yes,nodeIntegration=no');
      el.setAttribute('src', src);
      el.style.display = 'none';
      const entry = { winId, el };
      entries.set(winId, entry);
      for (const type of EVENTS) el.addEventListener(type, forward(winId, type));
      layer.appendChild(el);
      applyRect(entry, lastLayout);
    },

    nav(winId, action, arg) {
      const entry = entries.get(winId);
      if (!entry) return;
      const el = entry.el;
      try {
        let p;
        if (action === 'load') p = el.loadURL(String(arg || ''));
        else if (action === 'back') p = el.goBack();
        else if (action === 'forward') p = el.goForward();
        else if (action === 'reload') p = el.reload();
        // aborted navigations (fast typing, redirects) reject the promise; ignore them
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch {
        /* guest not attached yet */
      }
    },

    navState(winId) {
      const entry = entries.get(winId);
      if (!entry) return { back: false, fwd: false };
      try {
        return { back: !!entry.el.canGoBack(), fwd: !!entry.el.canGoForward() };
      } catch {
        return { back: false, fwd: false };
      }
    },

    /* payload from computer.js: { awake, interactive, windows: [{ id, left, top,
       width, height, z }] } — rects are in the viewer iframe's viewport px. */
    layout(payload) {
      if (!live) return;
      const frame = frameEl();
      const layer = layerEl();
      if (!payload || !frame || !layer || frame.classList.contains('hidden')) {
        lastLayout = null;
        applyAll();
        return;
      }
      const fr = frame.getBoundingClientRect();
      const lr = layer.getBoundingClientRect();
      const sx = frame.clientWidth ? fr.width / frame.clientWidth : 1;
      const sy = frame.clientHeight ? fr.height / frame.clientHeight : 1;
      const ox = fr.left - lr.left;
      const oy = fr.top - lr.top;
      const wins = Array.isArray(payload.windows) ? payload.windows : [];
      lastLayout = {
        awake: !!payload.awake,
        interactive: !!payload.interactive,
        visible: !fr.width || !fr.height ? false : true,
        windows: wins.map((w) => ({
          id: w.id,
          left: ox + Number(w.left || 0) * sx,
          top: oy + Number(w.top || 0) * sy,
          width: Number(w.width || 0) * sx,
          height: Number(w.height || 0) * sy,
          z: w.z || 1,
        })),
      };
      applyAll();
    },

    remove(winId) {
      const entry = entries.get(winId);
      if (!entry) return;
      entries.delete(winId);
      try {
        entry.el.remove();
      } catch {
        /* ignore */
      }
    },

    clear() {
      for (const winId of [...entries.keys()]) host.remove(winId);
      lastLayout = null;
    },

    size() {
      return entries.size;
    },
  };

  return host;
}
