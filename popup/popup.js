const toggle = document.getElementById('toggle');
const toggleLabel = document.getElementById('toggle-label');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const lastGestureEl = document.getElementById('last-gesture');

function updateUI(enabled, engineStatus, engineError) {
  toggle.checked = !!enabled;
  toggleLabel.textContent = enabled ? 'On' : 'Off';

  statusDot.className = 'status-dot';
  if (!enabled) {
    statusDot.classList.add('off');
    statusText.textContent = 'Camera off';
  } else if (engineStatus === 'running') {
    statusDot.classList.add('active');
    statusText.textContent = 'Tracking active';
  } else if (engineStatus === 'error') {
    statusDot.classList.add('error');
    statusText.textContent = 'Error: ' + (engineError || 'Unknown');
  } else {
    statusDot.classList.add('off');
    statusText.textContent = 'Starting...';
  }
}

function updateLastGesture(gesture, time) {
  if (!gesture || !time) { lastGestureEl.textContent = ''; return; }
  const ago = Math.round((Date.now() - time) / 1000);
  if (ago < 30) {
    lastGestureEl.textContent = `Last: Next Slide (${ago}s ago)`;
  } else {
    lastGestureEl.textContent = '';
  }
}

// Load initial state
chrome.storage.local.get(
  ['enabled', 'engineStatus', 'engineError', 'lastGesture', 'lastGestureTime'],
  (data) => {
    updateUI(data.enabled, data.engineStatus, data.engineError);
    updateLastGesture(data.lastGesture, data.lastGestureTime);
  }
);

// Toggle
toggle.addEventListener('change', () => {
  const enabled = toggle.checked;
  toggleLabel.textContent = enabled ? 'On' : 'Off';
  if (enabled) {
    statusDot.className = 'status-dot off';
    statusText.textContent = 'Starting...';
  }
  chrome.runtime.sendMessage({ type: 'TOGGLE', enabled });
});

// Live updates
chrome.storage.onChanged.addListener(() => {
  chrome.storage.local.get(
    ['enabled', 'engineStatus', 'engineError', 'lastGesture', 'lastGestureTime'],
    (data) => {
      updateUI(data.enabled, data.engineStatus, data.engineError);
      updateLastGesture(data.lastGesture, data.lastGestureTime);
    }
  );
});
