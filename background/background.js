/** @file Service worker — manages tracker tab, debugger, and gesture relay. */

const VALID_MSG_TYPES = new Set([
  'TOGGLE', 'GESTURE_DETECTED', 'HAND_LANDMARKS',
  'ENGINE_STATUS', 'GET_STATE', 'CAMERA_GRANTED', 'CAMERA_DENIED',
]);

let trackerTabId = null;
let debugTabId = null;

// --- Tracker tab (pinned, runs MediaPipe) ---

async function openTracker() {
  if (trackerTabId != null) {
    try { await chrome.tabs.get(trackerTabId); return; } catch (_) { trackerTabId = null; }
  }
  const tab = await chrome.tabs.create({
    url: chrome.runtime.getURL('tracker/tracker.html'),
    pinned: true,
    active: true,
  });
  trackerTabId = tab.id;
}

async function closeTracker() {
  if (trackerTabId != null) {
    try { await chrome.tabs.remove(trackerTabId); } catch (_) {}
    trackerTabId = null;
  }
}

// --- Debugger (sends trusted key events) ---

async function attachDebugger(tabId) {
  if (tabId === debugTabId) return;
  await detachDebugger();
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
    debugTabId = tabId;
  } catch (_) {
    debugTabId = null;
  }
}

async function detachDebugger() {
  if (debugTabId != null) {
    try { await chrome.debugger.detach({ tabId: debugTabId }); } catch (_) {}
    debugTabId = null;
  }
}

async function sendArrowRight() {
  if (debugTabId == null) return;
  try {
    await chrome.debugger.sendCommand({ tabId: debugTabId }, 'Input.dispatchKeyEvent', {
      type: 'keyDown', windowsVirtualKeyCode: 39, code: 'ArrowRight', key: 'ArrowRight',
    });
    await chrome.debugger.sendCommand({ tabId: debugTabId }, 'Input.dispatchKeyEvent', {
      type: 'keyUp', windowsVirtualKeyCode: 39, code: 'ArrowRight', key: 'ArrowRight',
    });
  } catch (_) {}
}

// Re-attach debugger when user switches tabs
chrome.tabs.onActivated.addListener(async (info) => {
  const data = await chrome.storage.local.get(['enabled']);
  if (data.enabled && info.tabId !== trackerTabId) {
    await attachDebugger(info.tabId);
  }
});

chrome.debugger.onDetach.addListener((source) => {
  if (source.tabId === debugTabId) debugTabId = null;
});

// --- Gesture relay ---

function relayGesture(gesture, data) {
  sendArrowRight();
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (tab.id === trackerTabId) continue;
      chrome.tabs.sendMessage(tab.id, { type: 'GESTURE_DETECTED', gesture, data }).catch(() => {});
    }
  });
  chrome.storage.local.set({ lastGesture: gesture, lastGestureTime: Date.now() });
}

// --- Message handler (validates all incoming messages) ---

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Validate: must be from our own extension
  if (sender.id !== chrome.runtime.id) return false;

  // Validate: msg must be an object with a known type
  if (!msg || typeof msg !== 'object' || !VALID_MSG_TYPES.has(msg.type)) return false;

  if (msg.type === 'TOGGLE') {
    if (typeof msg.enabled !== 'boolean') return false;
    if (msg.enabled) {
      chrome.storage.local.set({ enabled: true, engineStatus: 'starting', engineError: null });
      chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(async (tabs) => {
        const userTabId = tabs[0]?.id;
        if (userTabId) {
          // Inject content script into active tab (covers non-listed sites via activeTab)
          try {
            await chrome.scripting.executeScript({
              target: { tabId: userTabId },
              files: ['content/content.js'],
            });
          } catch (_) { /* already injected or restricted page */ }
        }
        await openTracker();
        if (userTabId) await attachDebugger(userTabId);
        sendResponse({ ok: true });
      }).catch(e => sendResponse({ ok: false, error: e.message }));
    } else {
      closeTracker();
      detachDebugger();
      chrome.storage.local.set({ enabled: false, engineStatus: 'stopped', engineError: null });
      chrome.tabs.query({}, (tabs) => {
        for (const tab of tabs) chrome.tabs.sendMessage(tab.id, { type: 'TRACKING_STOPPED' }).catch(() => {});
      });
      sendResponse({ ok: true });
    }
    return true;
  }

  if (msg.type === 'GESTURE_DETECTED') {
    if (typeof msg.gesture !== 'string') return false;
    relayGesture(msg.gesture, msg.data);
    return false;
  }

  if (msg.type === 'HAND_LANDMARKS') {
    if (debugTabId != null) {
      chrome.tabs.sendMessage(debugTabId, { type: 'HAND_LANDMARKS', pts: msg.pts ?? null }).catch(() => {});
    }
    return false;
  }

  if (msg.type === 'ENGINE_STATUS') {
    const status = typeof msg.status === 'string' ? msg.status : 'unknown';
    const error = typeof msg.error === 'string' ? msg.error : null;
    chrome.storage.local.set({ engineStatus: status, engineError: error });
    return false;
  }

  if (msg.type === 'GET_STATE') {
    chrome.storage.local.get(['enabled', 'engineStatus', 'engineError', 'lastGesture', 'lastGestureTime'], (data) => sendResponse(data));
    return true;
  }

  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === trackerTabId) {
    trackerTabId = null;
    detachDebugger();
    chrome.storage.local.set({ enabled: false, engineStatus: 'stopped', engineError: null });
  }
  if (tabId === debugTabId) debugTabId = null;
});

chrome.runtime.onStartup.addListener(async () => {
  const data = await chrome.storage.local.get(['enabled']);
  if (data.enabled) {
    chrome.storage.local.set({ engineStatus: 'starting' });
    await openTracker();
  }
});
