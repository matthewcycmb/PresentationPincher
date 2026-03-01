const status = document.getElementById('status');

(async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    stream.getTracks().forEach(t => t.stop());
    status.textContent = 'Camera access granted! This tab will close...';
    status.className = 'status ok';
    chrome.runtime.sendMessage({ type: 'CAMERA_GRANTED' });
    setTimeout(() => window.close(), 1000);
  } catch (err) {
    status.textContent = 'Camera denied: ' + err.message;
    status.className = 'status fail';
    chrome.runtime.sendMessage({ type: 'CAMERA_DENIED', error: err.message });
  }
})();
