/** @file Camera permission request page — auto-requests and reports result. */
const status = document.getElementById('status');

(async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    // Stop all tracks immediately — this page only requests permission
    stream.getTracks().forEach(t => t.stop());
    status.textContent = 'Camera access granted! This tab will close...';
    status.className = 'status ok';
    chrome.runtime.sendMessage({ type: 'CAMERA_GRANTED' });
    setTimeout(() => window.close(), 1000);
  } catch (err) {
    status.textContent = 'Camera denied: ' + (err.message || 'Unknown error');
    status.className = 'status fail';
    chrome.runtime.sendMessage({ type: 'CAMERA_DENIED', error: err.message || 'Unknown error' });
  }
})();
