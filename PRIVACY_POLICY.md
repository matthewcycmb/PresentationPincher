# Privacy Policy — PresentationPincher

**Last updated:** March 1, 2026

## What This Extension Does

PresentationPincher uses your device's webcam to detect hand gestures (pinch) and advance presentation slides. It works with Google Slides, PowerPoint Online, Canva, and other browser-based presentation tools.

## Data Access

- **Webcam:** The extension accesses your webcam solely for real-time hand gesture detection.

## Local Processing Only

All video and hand-tracking processing happens **entirely on your device**. Specifically:

- Hand landmark detection runs locally using a bundled MediaPipe model — no cloud API calls are made.
- **No video frames, images, or hand-tracking data are stored, recorded, or transmitted** to any server or third party.
- The webcam stream is displayed only in the small on-page widget and the tracker tab. It is never captured, saved, or sent anywhere.

## Data Collection

PresentationPincher **does not collect any personal data**. We do not collect:

- Video or image data
- Hand landmark or gesture data
- Browsing history or page content
- Analytics, telemetry, or usage data
- Any personally identifiable information

## Data Storage

The only data stored is your user preferences and settings:

- Whether the extension is enabled or disabled
- Gesture sensitivity thresholds (pinch distance, cooldown time)
- Engine status (running, stopped, error)

These settings are stored locally in your browser using `chrome.storage.local` and are never transmitted.

## Third-Party Services

PresentationPincher does not communicate with any external servers, APIs, or third-party services. All functionality is self-contained within the extension.

## Permissions

- **Camera:** Used solely for local hand gesture detection. The camera stream is stopped immediately when the extension is toggled off.
- **Active Tab / Debugger:** Used to send keyboard events (ArrowRight) to the active tab to advance slides. No page content is read or modified beyond injecting the visual widget overlay.
- **Storage:** Used to persist your on/off preference and settings locally.

## Changes to This Policy

If we update this privacy policy, we will update the "Last updated" date above.

## Contact

For privacy questions, contact: presentationpincher@gmail.com
