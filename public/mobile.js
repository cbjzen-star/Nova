/**
 * Nova phone/tablet shell (loaded only on /m/).
 *
 * The desktop app renders the same UI; this adds touch navigation:
 *  - a hamburger button that slides in the existing chats/bots pane as a drawer
 *  - the rail (bottom tab bar) opens the drawer for Chats / Groups / Routines
 *  - visualViewport sizing so the composer stays above the iOS keyboard
 */
(() => {
  const root = document.documentElement;
  const body = document.body;

  /* ---------------- keep the shell sized to the visible viewport ---------------- */
  const vv = window.visualViewport;
  let fitRaf = 0;
  function fitViewport() {
    if (vv && Math.abs((vv.scale || 1) - 1) > 0.01) return; // don't fight pinch-zoom
    const h = vv ? vv.height : window.innerHeight;
    if (h > 0) root.style.setProperty('--nova-vh', `${Math.round(h)}px`);
  }
  function scheduleFit() {
    if (fitRaf) return;
    fitRaf = requestAnimationFrame(() => {
      fitRaf = 0;
      fitViewport();
    });
  }
  window.addEventListener('resize', scheduleFit);
  window.addEventListener('orientationchange', () => setTimeout(scheduleFit, 250));
  vv?.addEventListener('resize', scheduleFit);
  vv?.addEventListener('scroll', scheduleFit);
  fitViewport();

  /* ---------------- expired pairing -> back to the pairing screen ---------------- */
  const realFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const res = await realFetch(...args);
    try {
      const u = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      if (res.status === 401 && u.includes('/api/') && !u.includes('/api/mobile/session')) {
        if (!window.__novaPairRedirect) {
          window.__novaPairRedirect = true;
          location.replace('/m/?e=expired');
        }
      }
    } catch {
      /* ignore */
    }
    return res;
  };

  /* ---------------- mobile navigation drawer ---------------- */
  const app = document.getElementById('app');
  const overlay = document.getElementById('overlay');
  const pane = document.querySelector('.pane');

  function navOpen() {
    return body.classList.contains('nav-open');
  }
  function setNav(open) {
    body.classList.toggle('nav-open', Boolean(open));
    const btn = document.getElementById('mNavBtn');
    if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  if (app && pane) {
    const navBtn = document.createElement('button');
    navBtn.id = 'mNavBtn';
    navBtn.className = 'm-nav-btn';
    navBtn.type = 'button';
    navBtn.setAttribute('aria-label', 'Chats and navigation');
    navBtn.setAttribute('aria-expanded', 'false');
    navBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';
    navBtn.addEventListener('click', () => setNav(!navOpen()));
    app.appendChild(navBtn);

    const backdrop = document.createElement('div');
    backdrop.id = 'mBackdrop';
    backdrop.className = 'm-backdrop';
    backdrop.setAttribute('aria-hidden', 'true');
    backdrop.addEventListener('click', () => setNav(false));
    app.appendChild(backdrop);

    // Rail (bottom tabs): list panes open the drawer; everything else opens an overlay.
    document.querySelectorAll('.rail-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.pane;
        if (target === 'sessions' || target === 'groups' || target === 'routines') {
          setTimeout(() => setNav(true), 30);
        } else {
          setNav(false);
        }
      });
    });

    // Choosing a chat / bot / group closes the drawer. Small buttons that open
    // editors stopPropagation, so this only fires for real selections.
    pane.addEventListener('click', (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t) return;
      if (t.closest('.item, .ws-bot, .ws-newbot, #newChatBtn')) {
        setTimeout(() => setNav(false), 40);
      }
      if (t.closest('#paneAdd')) setNav(false);
    });

    // Any overlay (settings, editors, etc.) sits above the app: make
    // sure the drawer is not left open underneath it.
    if (overlay) {
      new MutationObserver(() => {
        if (!overlay.classList.contains('hidden') && navOpen()) setNav(false);
      }).observe(overlay, { attributes: true, attributeFilter: ['class'] });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && navOpen()) setNav(false);
    });
  }

  /* ---------------- PWA service worker (secure contexts only) ---------------- */
  if (
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  ) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
})();
