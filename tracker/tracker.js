/**
 * @file Tracker tab — runs MediaPipe hand detection and relays gestures.
 * All video processing happens locally. No frames, images, or tracking data
 * are stored, transmitted, or shared. The webcam stream is stopped on close.
 */
import { GestureEngine } from '../lib/gesture-engine.js';
import { GestureDetector } from '../gesture-engine/gesture-detector.js';

const DEBUG = false;

const camEl = document.getElementById('cam');
const overlayEl = document.getElementById('overlay');
const ctx = overlayEl.getContext('2d');
const statusEl = document.getElementById('status');
const dotEl = document.getElementById('dot');
const flashEl = document.getElementById('flash');

let engine = null;
let detector = null;
let running = false;
let flashTimer = null;
let timerWorker = null;

// Hand skeleton connections
const CONNS = [
  [0,1],[1,2],[2,3],[3,4],
  [5,6],[6,7],[7,8],
  [9,10],[10,11],[11,12],
  [13,14],[14,15],[15,16],
  [17,18],[18,19],[19,20],
  [0,5],[5,9],[9,13],[13,17],[0,17],
];

function setStatus(text, cls) {
  statusEl.textContent = text;
  dotEl.className = 'dot ' + (cls || '');
}

function flashGesture(name) {
  flashEl.textContent = name;
  flashEl.classList.add('show');
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => flashEl.classList.remove('show'), 700);
}

function reportStatus(status, error) {
  chrome.runtime.sendMessage({ type: 'ENGINE_STATUS', status, error: error || null }).catch(() => {});
}

function drawLandmarks(landmarks) {
  const w = overlayEl.width;
  const h = overlayEl.height;
  if (!w || !h) return;

  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(0,255,100,0.5)';
  ctx.lineWidth = 2;
  for (const [i, j] of CONNS) {
    ctx.beginPath();
    ctx.moveTo(landmarks[i].x * w, landmarks[i].y * h);
    ctx.lineTo(landmarks[j].x * w, landmarks[j].y * h);
    ctx.stroke();
  }

  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const x = lm.x * w;
    const y = lm.y * h;
    ctx.beginPath();
    if (i === 4 || i === 8) {
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#FF4444';
    } else {
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#00FF88';
    }
    ctx.fill();
  }
}

/** Sends landmark positions to content script for widget overlay. */
function sendLandmarks(landmarks) {
  const pts = landmarks.map(l => [l.x, l.y]);
  chrome.runtime.sendMessage({ type: 'HAND_LANDMARKS', pts }).catch(() => {});
}

/** Stops all media tracks and workers. Called on shutdown or camera loss. */
function cleanup() {
  if (timerWorker) { timerWorker.terminate(); timerWorker = null; }
  if (engine) {
    try { engine.stop(); } catch (_) {}
    const video = engine.getVideoElement();
    if (video && video.srcObject) {
      video.srcObject.getTracks().forEach(t => t.stop());
      video.srcObject = null;
    }
    engine = null;
  }
  if (camEl.srcObject) {
    camEl.srcObject.getTracks().forEach(t => t.stop());
    camEl.srcObject = null;
  }
  running = false;
}

async function start() {
  if (running) return;
  try {
    setStatus('Loading model...', 'loading');

    engine = new GestureEngine({
      wasmPath: chrome.runtime.getURL('wasm'),
      delegate: 'GPU',
      numHands: 1,
      minDetectionConfidence: 0.5,
      minPresenceConfidence: 0.4,
      minTrackingConfidence: 0.4,
    });

    detector = new GestureDetector();

    detector.on('NEXT_SLIDE', (data) => {
      flashGesture('NEXT SLIDE');
      chrome.runtime.sendMessage({ type: 'GESTURE_DETECTED', gesture: 'NEXT_SLIDE', data }).catch(() => {});
    });

    let handSeen = false;
    engine.on('frame', (ev) => {
      if (camEl.videoWidth && overlayEl.width !== camEl.videoWidth) {
        overlayEl.width = camEl.videoWidth;
        overlayEl.height = camEl.videoHeight;
      }

      if (ev.landmarks && ev.landmarks.length > 0) {
        const lm = ev.landmarks[0];
        if (!handSeen) { handSeen = true; setStatus('Hand detected', 'on'); }
        drawLandmarks(lm);
        sendLandmarks(lm);
        detector.processFrame(lm, performance.now());
      } else {
        if (handSeen) { handSeen = false; setStatus('Tracking...', 'on'); }
        ctx.clearRect(0, 0, overlayEl.width, overlayEl.height);
        chrome.runtime.sendMessage({ type: 'HAND_LANDMARKS', pts: null }).catch(() => {});
        detector.processFrame(null, performance.now());
      }
    });

    setStatus('Requesting camera...', 'loading');
    await engine.start();
    running = true;

    const video = engine.getVideoElement();
    if (video && video.srcObject) {
      camEl.srcObject = video.srcObject;
      // Handle camera permission revocation or device disconnect mid-session
      for (const track of video.srcObject.getTracks()) {
        track.addEventListener('ended', () => {
          setStatus('Camera disconnected', 'err');
          reportStatus('error', 'Camera disconnected');
          cleanup();
        });
      }
    }

    // Anti-throttle: Worker-based timer replaces engine's setTimeout.
    // Chrome throttles setTimeout to 1s+ in background tabs.
    // A Worker's setInterval is NOT throttled, so we use it to drive the frame loop.
    clearTimeout(engine._rafId);
    const origTick = engine._tick.bind(engine);
    engine._tick = function() {
      origTick();
      clearTimeout(engine._rafId);
      engine._rafId = null;
    };
    const blob = new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' });
    timerWorker = new Worker(URL.createObjectURL(blob));
    timerWorker.onmessage = () => { if (engine && engine._running) engine._tick(); };

    setStatus('Tracking...', 'on');
    reportStatus('running');
  } catch (err) {
    if (DEBUG) console.error('[PresentationPincher]', err);
    setStatus('Error: ' + (err.message || 'Unknown error').slice(0, 40), 'err');
    reportStatus('error', err.message || 'Unknown error');
  }
}

// Cleanup on tab close
window.addEventListener('beforeunload', cleanup);

start();
