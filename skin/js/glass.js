(function () {
  'use strict';
  if (window.__lgGlassInit) return;
  window.__lgGlassInit = 1;

  var doc = document;
  var docEl = doc.documentElement;
  if (!docEl) return;

  var TOUCH_SEL = '.footer-unified-row button:enabled:not(.btn-stop),.step-btn:enabled,.qp-tab,.subbar-chip:enabled,.cup-profile';
  var mqMotion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var mqTrans = window.matchMedia ? window.matchMedia('(prefers-reduced-transparency: reduce)') : null;

  var active = false;
  var domObs = null;
  var resObs = null;
  var rafId = 0;
  var measureRaf = 0;
  var lastTs = 0;
  var flightStart = 0;

  var curRow = null;
  var curActiveBtn = null;
  var lastRowW = -1;
  var lastRowH = -1;

  var trackEl = null;
  var lensEl = null;

  var hasPos = false;
  var inFlight = false;
  var x = 0, y = 0, w = 0, h = 0;
  var vx = 0, vw = 0;
  var tx = 0, ty = 0, tw = 0, th = 0;
  var trackL = 0, trackR = 0;
  var hoverLens = false;

  var touchEl = null;
  var touchId = null;

  var panelOpen = false;
  var curPanel = null;
  var panelAnim = null;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function isOn() {
    return docEl.dataset ? docEl.dataset.lg === 'on' : docEl.getAttribute('data-lg') === 'on';
  }

  function isReduced() {
    return !!(mqMotion && mqMotion.matches);
  }

  function isLite() {
    var v = docEl.getAttribute('data-lg-lite');
    return (v !== null && v !== 'off' && v !== 'false' && v !== '0') || !!(mqTrans && mqTrans.matches);
  }

  function isOwnNode(n) {
    if (!n || n.nodeType !== 1) return false;
    if (n === trackEl || n === lensEl) return true;
    var cl = n.classList;
    return !!(cl && (cl.contains('lg-track') || cl.contains('lg-lens')));
  }

  function relBox(el, root) {
    var l = 0, t = 0, n = el;
    while (n && n !== root) {
      l += n.offsetLeft;
      t += n.offsetTop;
      n = n.offsetParent;
    }
    if (n !== root) {
      l = el.offsetLeft - root.offsetLeft;
      t = el.offsetTop - root.offsetTop;
    }
    return { l: l, t: t, w: el.offsetWidth, h: el.offsetHeight };
  }

  function setBox(el, l, t, bw, bh) {
    var s = el.style;
    s.left = l.toFixed(2) + 'px';
    s.top = t.toFixed(2) + 'px';
    s.width = Math.max(0, bw).toFixed(2) + 'px';
    s.height = Math.max(0, bh).toFixed(2) + 'px';
  }

  function setShine(px, py, ang, v) {
    if (!lensEl) return;
    var s = lensEl.style;
    s.setProperty('--lg-x', px.toFixed(1) + '%');
    s.setProperty('--lg-y', py.toFixed(1) + '%');
    s.setProperty('--lg-angle', ang.toFixed(1) + 'deg');
    s.setProperty('--lg-shine', v.toFixed(3));
  }

  function resetShine() {
    setShine(50, 50, 135, 0);
  }

  function ensureEls() {
    if (!trackEl) {
      trackEl = doc.createElement('i');
      trackEl.className = 'lg-track';
      trackEl.setAttribute('aria-hidden', 'true');
      trackEl.style.position = 'absolute';
      trackEl.style.pointerEvents = 'none';
    }
    if (!lensEl) {
      lensEl = doc.createElement('i');
      lensEl.className = 'lg-lens';
      lensEl.setAttribute('aria-hidden', 'true');
      lensEl.style.position = 'absolute';
      lensEl.style.pointerEvents = 'none';
      resetShine();
    }
  }

  function renderLens() {
    if (!lensEl) return;
    var lite = isLite() || isReduced();
    var dl = x, dt = y, dw = w, dh = h;
    if (inFlight && !lite) {
      var av = Math.abs(vx);
      var s = av / (av + 900);
      var stretch = s * Math.min(28, w * 0.28);
      if (stretch > 0.05) {
        dl = vx >= 0 ? x - stretch * 0.28 : x - stretch * 0.72;
        dw = w + stretch;
        if (trackR > trackL) {
          var minL = trackL - 4, maxR = trackR + 4;
          if (dl < minL) {
            dw = Math.max(w * 0.85, dw - (minL - dl));
            dl = minL;
          }
          if (dl + dw > maxR) {
            dw = Math.max(w * 0.85, maxR - dl);
          }
        }
        var squash = s * 0.085;
        dh = h * (1 - squash);
        dt = y + (h - dh) * 0.5;
      }
      var nv = clamp(vx / 900, -1, 1);
      setShine(50 + nv * 42, 50 - Math.abs(nv) * 18, 135 - nv * 65, Math.abs(nv));
    }
    setBox(lensEl, dl, dt, dw, dh);
  }

  function snapToTarget() {
    x = tx; y = ty; w = tw; h = th;
    vx = 0; vw = 0;
    inFlight = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (lensEl) {
      lensEl.classList.remove('lg-inflight');
      setBox(lensEl, x, y, w, h);
      if (!hoverLens) resetShine();
    }
  }

  function step(now) {
    rafId = 0;
    if (!active || !inFlight || !lensEl || !curRow || !curRow.isConnected) {
      inFlight = false;
      if (lensEl) lensEl.classList.remove('lg-inflight');
      return;
    }
    if (isReduced()) {
      snapToTarget();
      return;
    }
    var dt = lastTs ? (now - lastTs) / 1000 : 0.016;
    lastTs = now;
    dt = clamp(dt, 0.001, 0.05);

    var lite = isLite();
    var k = lite ? 500 : 420;
    var c = lite ? 45 : 34.5;
    var steps = Math.max(1, Math.ceil(dt / 0.008));
    var hs = dt / steps;
    for (var i = 0; i < steps; i++) {
      vx += (k * (tx - x) - c * vx) * hs;
      x += vx * hs;
      vw += (k * (tw - w) - c * vw) * hs;
      w += vw * hs;
    }
    var a = Math.min(1, dt * 24);
    y += (ty - y) * a;
    h += (th - h) * a;

    var settled = (
      Math.abs(tx - x) < 0.4 &&
      Math.abs(vx) < 4 &&
      Math.abs(tw - w) < 0.4 &&
      Math.abs(vw) < 4 &&
      Math.abs(ty - y) < 0.4 &&
      Math.abs(th - h) < 0.4
    ) || (now - flightStart > 560 && Math.abs(tx - x) < 2.5);

    if (settled) {
      snapToTarget();
      return;
    }
    renderLens();
    rafId = requestAnimationFrame(step);
  }

  function startFlight() {
    if (isReduced()) {
      snapToTarget();
      return;
    }
    inFlight = true;
    flightStart = window.performance ? performance.now() : Date.now();
    if (lensEl) lensEl.classList.add('lg-inflight');
    renderLens();
    if (!rafId) {
      lastTs = 0;
      rafId = requestAnimationFrame(step);
    }
  }

  function syncRow(forceMeasure) {
    if (!active) return;
    var row = doc.querySelector('.footer-unified-row');
    if (!row) {
      if (curRow && resObs) resObs.unobserve(curRow);
      curRow = null;
      curActiveBtn = null;
      lastRowW = -1;
      lastRowH = -1;
      inFlight = false;
      vx = 0;
      vw = 0;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }

    var rowChanged = row !== curRow;
    if (rowChanged) {
      if (curRow && resObs) resObs.unobserve(curRow);
      curRow = row;
      if (resObs) resObs.observe(row);
    }

    ensureEls();
    var stale = row.querySelectorAll('i.lg-track,i.lg-lens');
    for (var s = 0; s < stale.length; s++) {
      if (stale[s] !== trackEl && stale[s] !== lensEl && stale[s].parentNode === row) {
        row.removeChild(stale[s]);
      }
    }
    var remounted = trackEl.parentNode !== row || lensEl.parentNode !== row;
    if (trackEl.parentNode !== row) row.appendChild(trackEl);
    if (lensEl.parentNode !== row) row.appendChild(lensEl);

    var rawBtns = row.querySelectorAll('button[data-mode]');
    var count = Math.min(3, rawBtns.length);
    if (!count) {
      trackEl.style.display = 'none';
      lensEl.style.display = 'none';
      curActiveBtn = null;
      return;
    }

    var curBtn = null;
    for (var i = 0; i < count; i++) {
      if (rawBtns[i].classList.contains('is-cur')) {
        curBtn = rawBtns[i];
        break;
      }
    }

    var prevBtn = curActiveBtn;
    if (!forceMeasure && !rowChanged && !remounted && curBtn === prevBtn && hasPos) {
      return;
    }

    curActiveBtn = curBtn;
    trackEl.style.display = '';

    var minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
    var curBox = null;
    for (var j = 0; j < count; j++) {
      var b = relBox(rawBtns[j], row);
      if (b.l < minL) minL = b.l;
      if (b.t < minT) minT = b.t;
      if (b.l + b.w > maxR) maxR = b.l + b.w;
      if (b.t + b.h > maxB) maxB = b.t + b.h;
      if (rawBtns[j] === curBtn) curBox = b;
    }

    var twAll = maxR - minL;
    var thAll = maxB - minT;
    if (twAll <= 0 || thAll <= 0) {
      trackEl.style.display = 'none';
      lensEl.style.display = 'none';
      return;
    }

    lastRowW = row.offsetWidth;
    lastRowH = row.offsetHeight;
    trackL = minL;
    trackR = maxR;
    setBox(trackEl, minL, minT, twAll, thAll);

    if (!curBox) {
      if (!hasPos) lensEl.style.display = 'none';
      return;
    }
    lensEl.style.display = '';

    tx = curBox.l;
    ty = curBox.t;
    tw = curBox.w;
    th = curBox.h;

    if (!hasPos || (forceMeasure && !inFlight && !rowChanged && curBtn === prevBtn)) {
      hasPos = true;
      snapToTarget();
      return;
    }

    var dist = Math.abs(tx - x) + Math.abs(tw - w) + Math.abs(ty - y) + Math.abs(th - h);
    if (dist > 0.5 || Math.abs(vx) > 2 || Math.abs(vw) > 2) {
      startFlight();
    } else {
      snapToTarget();
    }
  }

  function scheduleMeasure() {
    if (!active || measureRaf) return;
    measureRaf = requestAnimationFrame(function () {
      measureRaf = 0;
      if (active) syncRow(true);
    });
  }

  function onResizeEntry() {
    if (!active || !curRow) return;
    if (curRow.offsetWidth !== lastRowW || curRow.offsetHeight !== lastRowH) {
      scheduleMeasure();
    }
  }

  function isPanelVisible(el) {
    if (!el || !el.isConnected || el.hidden) return false;
    if (el.offsetWidth <= 0 && el.offsetHeight <= 0) return false;
    var cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
    return !cs || (cs.display !== 'none' && cs.visibility !== 'hidden');
  }

  function stopPanelAnim() {
    if (panelAnim) {
      try { panelAnim.cancel(); } catch (e) {}
      panelAnim = null;
    }
    if (curPanel && curPanel.classList) curPanel.classList.remove('lg-enter');
  }

  function checkPanel(isInitial) {
    if (!active) return;
    var panels = doc.querySelectorAll('.quick-panel');
    var vis = null;
    for (var i = 0; i < panels.length; i++) {
      if (isPanelVisible(panels[i])) {
        vis = panels[i];
        break;
      }
    }
    if (!vis) {
      if (panelOpen) {
        panelOpen = false;
        stopPanelAnim();
        curPanel = null;
      }
      return;
    }
    if (!panelOpen) {
      panelOpen = true;
      curPanel = vis;
      if (!isInitial && !isReduced()) {
        stopPanelAnim();
        vis.classList.add('lg-enter');
        if (typeof vis.animate === 'function') {
          var cs = window.getComputedStyle ? window.getComputedStyle(vis) : null;
          var base = cs && cs.transform && cs.transform !== 'none' ? cs.transform : '';
          var lite = isLite();
          var delta = lite ? 'translate3d(0,4px,0)' : 'translate3d(0,8px,0) scale(.985)';
          var fromT = base ? base + ' ' + delta : delta;
          var toT = base || 'translate3d(0,0,0) scale(1)';
          try {
            var anim = vis.animate(
              [{ opacity: lite ? 0.25 : 0, transform: fromT }, { opacity: 1, transform: toT }],
              { duration: lite ? 140 : 200, easing: 'cubic-bezier(.22,1,.36,1)' }
            );
            panelAnim = anim;
            var pRef = vis;
            var done = function () {
              if (panelAnim === anim) panelAnim = null;
              if (pRef && pRef.classList) pRef.classList.remove('lg-enter');
            };
            anim.onfinish = done;
            anim.oncancel = done;
          } catch (e) {
            vis.classList.remove('lg-enter');
          }
        } else {
          vis.classList.remove('lg-enter');
        }
      }
    } else {
      curPanel = vis;
    }
  }

  function setTouchCoords(el, e, insideOnly) {
    var r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    if (insideOnly && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) {
      return;
    }
    var px = clamp(((e.clientX - r.left) / r.width) * 100, 0, 100);
    var py = clamp(((e.clientY - r.top) / r.height) * 100, 0, 100);
    el.style.setProperty('--lg-x', px.toFixed(1) + '%');
    el.style.setProperty('--lg-y', py.toFixed(1) + '%');
  }

  function updateLensShine(e) {
    if (!lensEl || !curRow || inFlight || isLite() || isReduced()) return;
    if (!curRow.contains(e.target)) {
      if (hoverLens) {
        hoverLens = false;
        resetShine();
      }
      return;
    }
    var r = lensEl.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    hoverLens = true;
    var px = clamp(((e.clientX - r.left) / r.width) * 100, 0, 100);
    var py = clamp(((e.clientY - r.top) / r.height) * 100, 0, 100);
    var ang = (Math.atan2(e.clientY - (r.top + r.height * 0.5), e.clientX - (r.left + r.width * 0.5)) * 180) / Math.PI + 90;
    setShine(px, py, ang, 1);
  }

  function clearTouch(stripVars) {
    if (!touchEl) return;
    touchEl.classList.remove('lg-touch');
    if (stripVars) {
      touchEl.style.removeProperty('--lg-x');
      touchEl.style.removeProperty('--lg-y');
    }
    touchEl = null;
    touchId = null;
  }

  function onPointerDown(e) {
    if (!active) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var target = e.target;
    if (!target || !target.closest) return;
    var el = target.closest(TOUCH_SEL);
    if (el && !el.matches('[data-action="stop"]') && !target.closest('[data-action="stop"]')) {
      if (touchEl && touchEl !== el) clearTouch(false);
      touchEl = el;
      touchId = e.pointerId;
      setTouchCoords(el, e, false);
      el.classList.add('lg-touch');
    }
    updateLensShine(e);
  }

  function onPointerMove(e) {
    if (!active) return;
    if (touchEl && (touchId === null || e.pointerId === touchId)) {
      if (!touchEl.isConnected) {
        clearTouch(false);
      } else if (touchEl.contains(e.target)) {
        setTouchCoords(touchEl, e, true);
      }
    }
    updateLensShine(e);
  }

  function onPointerEnd(e) {
    if (touchEl && (!e || e.pointerId === undefined || touchId === null || e.pointerId === touchId)) {
      clearTouch(false);
    }
    if (hoverLens && e && e.pointerType !== 'mouse') {
      hoverLens = false;
      if (!inFlight) resetShine();
    }
  }

  function onPointerOut(e) {
    if (!hoverLens || !curRow) return;
    if (!e.relatedTarget || !curRow.contains(e.relatedTarget)) {
      hoverLens = false;
      if (!inFlight) resetShine();
    }
  }

  function onBlur() {
    clearTouch(false);
    if (hoverLens) {
      hoverLens = false;
      if (!inFlight) resetShine();
    }
  }

  function onVisChange() {
    if (doc.hidden) onBlur();
  }

  function nodeMatchesOrHas(n, sel) {
    if (!n || n.nodeType !== 1) return false;
    return (n.matches && n.matches(sel)) || !!(n.querySelector && n.querySelector(sel));
  }

  function onMutate(list) {
    if (!active) return;
    var dirtyRow = false;
    var dirtyPanel = false;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      var t = m.target;
      if (isOwnNode(t)) continue;
      if (m.type === 'attributes') {
        if (!t || t.nodeType !== 1) continue;
        if (m.attributeName === 'style') {
          if (t.classList.contains('quick-panel')) dirtyPanel = true;
          continue;
        }
        if (t.hasAttribute('data-mode') || t.classList.contains('footer-unified-row')) {
          dirtyRow = true;
        }
        if (!dirtyPanel) {
          if (t.classList.contains('quick-panel')) {
            dirtyPanel = true;
          } else {
            var qp = curPanel || doc.querySelector('.quick-panel');
            if (qp && t.contains(qp)) dirtyPanel = true;
          }
        }
      } else if (m.type === 'childList') {
        var added = m.addedNodes;
        var removed = m.removedNodes;
        var meaningful = false;
        var j;
        for (j = 0; j < added.length; j++) {
          if (!isOwnNode(added[j])) {
            meaningful = true;
            if (!dirtyRow && nodeMatchesOrHas(added[j], '.footer-unified-row,button[data-mode]')) dirtyRow = true;
            if (!dirtyPanel && nodeMatchesOrHas(added[j], '.quick-panel')) dirtyPanel = true;
          }
        }
        for (j = 0; j < removed.length; j++) {
          if (!isOwnNode(removed[j])) {
            meaningful = true;
            if (!dirtyRow && (removed[j] === curRow || nodeMatchesOrHas(removed[j], '.footer-unified-row,button[data-mode]'))) dirtyRow = true;
            if (!dirtyPanel && (removed[j] === curPanel || nodeMatchesOrHas(removed[j], '.quick-panel'))) dirtyPanel = true;
          }
        }
        if (meaningful && curRow && t === curRow) dirtyRow = true;
      }
    }
    if (dirtyRow || (curRow && !curRow.isConnected)) syncRow(false);
    if (dirtyPanel || (panelOpen && curPanel && !curPanel.isConnected)) checkPanel(false);
  }

  function onPrefChange() {
    if (!active) return;
    if (isReduced()) {
      stopPanelAnim();
      if (inFlight) snapToTarget();
      hoverLens = false;
      resetShine();
    } else if (isLite()) {
      hoverLens = false;
      resetShine();
    }
  }

  function bindMQ(mq, add) {
    if (!mq) return;
    if (mq.addEventListener) mq[add ? 'addEventListener' : 'removeEventListener']('change', onPrefChange);
    else if (mq.addListener) mq[add ? 'addListener' : 'removeListener'](onPrefChange);
  }

  function onReady() {
    if (isOn()) enable();
  }

  function enable() {
    if (active) return;
    if (!doc.body) {
      doc.addEventListener('DOMContentLoaded', onReady, { once: true });
      return;
    }
    active = true;
    domObs = new MutationObserver(onMutate);
    domObs.observe(doc.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'style']
    });
    if (typeof ResizeObserver === 'function') {
      resObs = new ResizeObserver(onResizeEntry);
    }
    doc.addEventListener('pointerdown', onPointerDown, { passive: true });
    doc.addEventListener('pointermove', onPointerMove, { passive: true });
    doc.addEventListener('pointerout', onPointerOut, { passive: true });
    doc.addEventListener('lostpointercapture', onPointerEnd, true);
    window.addEventListener('pointerup', onPointerEnd, { passive: true });
    window.addEventListener('pointercancel', onPointerEnd, { passive: true });
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    doc.addEventListener('visibilitychange', onVisChange);
    bindMQ(mqMotion, true);
    bindMQ(mqTrans, true);

    syncRow(true);
    checkPanel(true);
  }

  function disable() {
    doc.removeEventListener('DOMContentLoaded', onReady);
    if (!active) return;
    active = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (measureRaf) {
      cancelAnimationFrame(measureRaf);
      measureRaf = 0;
    }
    if (domObs) {
      domObs.disconnect();
      domObs = null;
    }
    if (resObs) {
      resObs.disconnect();
      resObs = null;
    }
    doc.removeEventListener('pointerdown', onPointerDown);
    doc.removeEventListener('pointermove', onPointerMove);
    doc.removeEventListener('pointerout', onPointerOut);
    doc.removeEventListener('lostpointercapture', onPointerEnd, true);
    window.removeEventListener('pointerup', onPointerEnd);
    window.removeEventListener('pointercancel', onPointerEnd);
    window.removeEventListener('blur', onBlur);
    window.removeEventListener('resize', scheduleMeasure);
    doc.removeEventListener('visibilitychange', onVisChange);
    bindMQ(mqMotion, false);
    bindMQ(mqTrans, false);

    clearTouch(true);
    stopPanelAnim();
    panelOpen = false;
    curPanel = null;
    hoverLens = false;
    inFlight = false;
    hasPos = false;
    vx = 0;
    vw = 0;
    curRow = null;
    curActiveBtn = null;
    lastRowW = -1;
    lastRowH = -1;
    if (lensEl) {
      lensEl.classList.remove('lg-inflight');
      resetShine();
      if (lensEl.parentNode) lensEl.parentNode.removeChild(lensEl);
    }
    if (trackEl && trackEl.parentNode) trackEl.parentNode.removeChild(trackEl);
  }

  var rootObs = new MutationObserver(function (list) {
    var modeChanged = false;
    var liteChanged = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i].attributeName === 'data-lg') modeChanged = true;
      else if (list[i].attributeName === 'data-lg-lite') liteChanged = true;
    }
    if (modeChanged) {
      if (isOn()) enable();
      else disable();
    } else if (liteChanged && active) {
      onPrefChange();
    }
  });
  rootObs.observe(docEl, { attributes: true, attributeFilter: ['data-lg', 'data-lg-lite'] });

  if (isOn()) enable();
})();
