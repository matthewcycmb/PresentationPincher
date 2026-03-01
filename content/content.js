(() => {
  if (window.__pp_listener) {
    try { chrome.runtime.onMessage.removeListener(window.__pp_listener); } catch (_) {}
  }
  const old = document.getElementById('pp-widget');
  if (old) old.remove();

  let widget = null;
  let videoEl = null;
  let canvasEl = null;
  let ctxEl = null;
  let stream = null;
  let statusEl = null;
  let flashTimeout = null;

  const CONNS = [
    [0,1],[1,2],[2,3],[3,4],
    [5,6],[6,7],[7,8],
    [9,10],[10,11],[11,12],
    [13,14],[14,15],[15,16],
    [17,18],[18,19],[19,20],
    [0,5],[5,9],[9,13],[13,17],[0,17],
  ];

  function createWidget() {
    if (widget) return;

    widget = document.createElement('div');
    widget.id = 'pp-widget';
    widget.style.cssText = `
      position:fixed; bottom:20px; right:20px; width:220px;
      z-index:2147483647; border-radius:12px; overflow:hidden;
      box-shadow:0 4px 24px rgba(0,0,0,0.6);
      border:2px solid rgba(108,99,255,0.4); background:#111;
      font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
      transition: none;
    `;

    // Header
    const header = document.createElement('div');
    header.style.cssText = `
      display:flex; align-items:center; justify-content:space-between;
      padding:6px 10px; background:rgba(26,26,46,0.95);
      cursor:move; user-select:none;
    `;
    const title = document.createElement('span');
    title.style.cssText = 'font-size:11px; color:#ccc; font-weight:500;';
    title.textContent = '\u{1F90C} PresentationPincher';
    const closeBtn = document.createElement('span');
    closeBtn.textContent = '\u2715';
    closeBtn.style.cssText = 'cursor:pointer; color:#888; font-size:12px; padding:0 2px;';
    closeBtn.onclick = (e) => {
      e.stopPropagation();
      removeWidget();
      chrome.runtime.sendMessage({ type: 'TOGGLE', enabled: false });
    };
    header.appendChild(title);
    header.appendChild(closeBtn);

    // Video container (relative, holds video + canvas)
    const vidWrap = document.createElement('div');
    vidWrap.style.cssText = 'position:relative; width:100%; height:140px;';

    videoEl = document.createElement('video');
    videoEl.autoplay = true;
    videoEl.playsInline = true;
    videoEl.muted = true;
    videoEl.style.cssText = 'width:100%; height:100%; object-fit:cover; transform:scaleX(-1); display:block; background:#222;';

    canvasEl = document.createElement('canvas');
    canvasEl.style.cssText = 'position:absolute; top:0; left:0; width:100%; height:100%; pointer-events:none; transform:scaleX(-1);';
    ctxEl = canvasEl.getContext('2d');

    vidWrap.appendChild(videoEl);
    vidWrap.appendChild(canvasEl);

    // Footer
    const footer = document.createElement('div');
    footer.style.cssText = `
      padding:5px 10px; background:rgba(26,26,46,0.95);
      font-size:10px; color:#888;
    `;
    statusEl = document.createElement('span');
    statusEl.textContent = 'Tracking active \u2014 pinch to advance';
    footer.appendChild(statusEl);

    widget.appendChild(header);
    widget.appendChild(vidWrap);
    widget.appendChild(footer);
    document.body.appendChild(widget);

    // Drag
    let dragging = false, ox = 0, oy = 0;
    header.addEventListener('mousedown', (e) => {
      if (e.target === closeBtn) return;
      dragging = true;
      const r = widget.getBoundingClientRect();
      ox = e.clientX - r.left; oy = e.clientY - r.top;
      e.preventDefault();
    });
    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      widget.style.right = 'auto'; widget.style.bottom = 'auto';
      widget.style.left = (e.clientX - ox) + 'px';
      widget.style.top = (e.clientY - oy) + 'px';
    });
    document.addEventListener('mouseup', () => { dragging = false; });

    // Camera
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 320, height: 240 } })
      .then((s) => { stream = s; videoEl.srcObject = s; })
      .catch(() => { if (statusEl) statusEl.textContent = 'Camera unavailable'; });
  }

  function removeWidget() {
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    if (widget) { widget.remove(); widget = null; videoEl = null; canvasEl = null; ctxEl = null; statusEl = null; }
  }

  // Smooth landmark rendering at 60fps
  let targetPts = null;
  let currentPts = null;
  let animating = false;
  const LERP = 0.35;

  function onLandmarks(pts) {
    targetPts = pts;
    if (!animating && pts) { animating = true; renderLoop(); }
    if (!pts) { targetPts = null; currentPts = null; }
  }

  function renderLoop() {
    if (!canvasEl || !ctxEl || !targetPts) {
      animating = false;
      if (ctxEl && canvasEl) ctxEl.clearRect(0, 0, canvasEl.width, canvasEl.height);
      return;
    }

    const w = canvasEl.offsetWidth;
    const h = canvasEl.offsetHeight;
    if (canvasEl.width !== w || canvasEl.height !== h) {
      canvasEl.width = w;
      canvasEl.height = h;
    }

    // Lerp toward target positions
    if (!currentPts) {
      currentPts = targetPts.map(p => [...p]);
    } else {
      for (let i = 0; i < targetPts.length; i++) {
        currentPts[i][0] += (targetPts[i][0] - currentPts[i][0]) * LERP;
        currentPts[i][1] += (targetPts[i][1] - currentPts[i][1]) * LERP;
      }
    }

    ctxEl.clearRect(0, 0, w, h);

    // Draw connections
    ctxEl.strokeStyle = 'rgba(0,255,100,0.5)';
    ctxEl.lineWidth = 1.5;
    for (const [i, j] of CONNS) {
      ctxEl.beginPath();
      ctxEl.moveTo(currentPts[i][0] * w, currentPts[i][1] * h);
      ctxEl.lineTo(currentPts[j][0] * w, currentPts[j][1] * h);
      ctxEl.stroke();
    }

    // Draw points
    for (let i = 0; i < currentPts.length; i++) {
      const x = currentPts[i][0] * w;
      const y = currentPts[i][1] * h;
      ctxEl.beginPath();
      if (i === 4 || i === 8) {
        ctxEl.arc(x, y, 5, 0, Math.PI * 2);
        ctxEl.fillStyle = '#FF4444';
      } else {
        ctxEl.arc(x, y, 3, 0, Math.PI * 2);
        ctxEl.fillStyle = '#00FF88';
      }
      ctxEl.fill();
    }

    requestAnimationFrame(renderLoop);
  }

  function flashGreen() {
    if (!widget) return;
    widget.style.borderColor = '#4CAF50';
    widget.style.boxShadow = '0 0 24px rgba(76,175,80,0.7)';
    if (statusEl) statusEl.textContent = '>> Next Slide';
    if (flashTimeout) clearTimeout(flashTimeout);
    flashTimeout = setTimeout(() => {
      if (widget) {
        widget.style.borderColor = 'rgba(108,99,255,0.4)';
        widget.style.boxShadow = '0 4px 24px rgba(0,0,0,0.6)';
      }
      if (statusEl) statusEl.textContent = 'Tracking active \u2014 pinch to advance';
    }, 1500);
  }

  function listener(msg) {
    if (msg.type === 'GESTURE_DETECTED' && msg.gesture === 'NEXT_SLIDE') {
      flashGreen();
    }
    if (msg.type === 'HAND_LANDMARKS') {
      onLandmarks(msg.pts);
    }
    if (msg.type === 'TRACKING_STOPPED') {
      removeWidget();
    }
  }

  chrome.runtime.onMessage.addListener(listener);
  window.__pp_listener = listener;

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.enabled) {
      if (changes.enabled.newValue) createWidget();
      else removeWidget();
    }
  });

  chrome.storage.local.get(['enabled'], (data) => {
    if (data.enabled) createWidget();
  });
})();
