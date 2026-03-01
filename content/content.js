/**
 * @file Content script — webcam widget overlay with hand skeleton visualization.
 * All video processing is local. No frames, images, or landmark data are stored or transmitted.
 * The webcam stream is only used for display in the widget and is stopped on disable.
 */
(() => {
  if (window.__pp_listener) {
    try { chrome.runtime.onMessage.removeListener(window.__pp_listener); } catch (_) {}
  }
  const old = document.getElementById('pp-widget-host');
  if (old) old.remove();

  let host = null;
  let shadow = null;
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

    // Shadow DOM host — isolates widget CSS/JS from the page
    host = document.createElement('div');
    host.id = 'pp-widget-host';
    host.style.cssText = 'all:initial; position:fixed; bottom:20px; right:20px; z-index:2147483647;';
    shadow = host.attachShadow({ mode: 'closed' });

    // Widget size presets (width, video height)
    const SIZES = [
      { w: 220, h: 140, label: 'S' },
      { w: 320, h: 200, label: 'M' },
      { w: 440, h: 280, label: 'L' },
    ];
    let sizeIdx = 0;

    // Scoped styles inside shadow root
    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      .pp-widget {
        width:220px; border-radius:12px; overflow:hidden;
        box-shadow:0 4px 24px rgba(0,0,0,0.6);
        border:2px solid rgba(108,99,255,0.4); background:#111;
        font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
        transition: width 0.2s ease, height 0.2s ease;
      }
      .pp-header {
        display:flex; align-items:center; justify-content:space-between;
        padding:6px 10px; background:rgba(26,26,46,0.95);
        cursor:move; user-select:none;
      }
      .pp-title { font-size:11px; color:#ccc; font-weight:500; }
      .pp-header-btns { display:flex; align-items:center; gap:6px; }
      .pp-btn { cursor:pointer; color:#888; font-size:11px; padding:1px 5px; background:none; border:1px solid #555; border-radius:4px; font-family:inherit; }
      .pp-btn:hover { color:#fff; border-color:#888; }
      .pp-close { cursor:pointer; color:#888; font-size:12px; padding:0 2px; background:none; border:none; font-family:inherit; }
      .pp-close:hover { color:#fff; }
      .pp-vidwrap { position:relative; width:100%; height:140px; transition: height 0.2s ease; }
      .pp-video {
        width:100%; height:100%; object-fit:cover;
        transform:scaleX(-1); display:block; background:#222;
      }
      .pp-canvas {
        position:absolute; top:0; left:0; width:100%; height:100%;
        pointer-events:none; transform:scaleX(-1);
      }
      .pp-footer {
        padding:5px 10px; background:rgba(26,26,46,0.95);
        font-size:10px; color:#888;
      }
    `;
    shadow.appendChild(style);

    widget = document.createElement('div');
    widget.className = 'pp-widget';

    // Header
    const header = document.createElement('div');
    header.className = 'pp-header';
    const title = document.createElement('span');
    title.className = 'pp-title';
    title.textContent = '\u{1F90C} PresentationPincher';
    const headerBtns = document.createElement('div');
    headerBtns.className = 'pp-header-btns';

    const resizeBtn = document.createElement('button');
    resizeBtn.className = 'pp-btn';
    resizeBtn.textContent = SIZES[sizeIdx].label;
    resizeBtn.setAttribute('aria-label', 'Resize widget');
    resizeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      sizeIdx = (sizeIdx + 1) % SIZES.length;
      const s = SIZES[sizeIdx];
      widget.style.width = s.w + 'px';
      vidWrap.style.height = s.h + 'px';
      resizeBtn.textContent = s.label;
    });

    const closeBtn = document.createElement('button');
    closeBtn.className = 'pp-close';
    closeBtn.textContent = '\u2715';
    closeBtn.setAttribute('aria-label', 'Close widget');
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeWidget();
      chrome.runtime.sendMessage({ type: 'TOGGLE', enabled: false });
    });

    headerBtns.appendChild(resizeBtn);
    headerBtns.appendChild(closeBtn);
    header.appendChild(title);
    header.appendChild(headerBtns);

    // Video container
    const vidWrap = document.createElement('div');
    vidWrap.className = 'pp-vidwrap';

    videoEl = document.createElement('video');
    videoEl.autoplay = true;
    videoEl.playsInline = true;
    videoEl.muted = true;
    videoEl.className = 'pp-video';

    canvasEl = document.createElement('canvas');
    canvasEl.className = 'pp-canvas';
    ctxEl = canvasEl.getContext('2d');

    vidWrap.appendChild(videoEl);
    vidWrap.appendChild(canvasEl);

    // Footer
    const footer = document.createElement('div');
    footer.className = 'pp-footer';
    statusEl = document.createElement('span');
    statusEl.textContent = 'Tracking active \u2014 pinch to advance';
    footer.appendChild(statusEl);

    widget.appendChild(header);
    widget.appendChild(vidWrap);
    widget.appendChild(footer);
    shadow.appendChild(widget);
    document.body.appendChild(host);

    // Drag (operates on the host element positioning)
    let dragging = false, ox = 0, oy = 0;
    header.addEventListener('mousedown', (e) => {
      if (e.target === closeBtn) return;
      dragging = true;
      const r = host.getBoundingClientRect();
      ox = e.clientX - r.left; oy = e.clientY - r.top;
      e.preventDefault();
    });
    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      host.style.right = 'auto'; host.style.bottom = 'auto';
      host.style.left = (e.clientX - ox) + 'px';
      host.style.top = (e.clientY - oy) + 'px';
    });
    document.addEventListener('mouseup', () => { dragging = false; });

    // Camera — all processing is local, stream never leaves the device
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } })
      .then((s) => {
        stream = s;
        videoEl.srcObject = s;
        // Handle camera permission revocation or track ending mid-session
        for (const track of s.getTracks()) {
          track.addEventListener('ended', () => {
            if (statusEl) statusEl.textContent = 'Camera disconnected';
            stopStream();
          });
        }
      })
      .catch(() => { if (statusEl) statusEl.textContent = 'Camera unavailable'; });
  }

  function stopStream() {
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    if (videoEl) videoEl.srcObject = null;
  }

  function removeWidget() {
    stopStream();
    if (host) { host.remove(); host = null; shadow = null; widget = null; videoEl = null; canvasEl = null; ctxEl = null; statusEl = null; }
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

  function listener(msg, sender) {
    // Only accept messages from our own extension
    if (sender.id !== chrome.runtime.id) return;
    if (!msg || typeof msg.type !== 'string') return;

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
