/**
 * PresentationPincher — Pinch detection only
 *
 * Fires NEXT_SLIDE immediately when pinch detected (thumb+index close).
 * Waits for release before allowing another trigger.
 */
import { distance, LANDMARKS } from '../lib/gesture-engine.js';
import { DEFAULT_CONFIG } from './gesture-config.js';

const IDLE = 0;
const PINCHING = 1;

export class GestureDetector {
  constructor(config = {}) {
    this._config = { ...DEFAULT_CONFIG, ...config };
    this._listeners = new Map();
    this._state = IDLE;
    this._lastGestureTime = 0;
  }

  updateConfig(partial) {
    Object.assign(this._config, partial);
  }

  on(event, fn) {
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event).add(fn);
  }

  _emit(event, data) {
    const s = this._listeners.get(event);
    if (s) for (const fn of s) fn(data);
  }

  processFrame(landmarks, timestamp) {
    if (!landmarks || landmarks.length < 21) {
      this._state = IDLE;
      return;
    }

    const now = timestamp || Date.now();
    const dist = distance(landmarks[LANDMARKS.THUMB_TIP], landmarks[LANDMARKS.INDEX_TIP]);

    if (this._state === IDLE) {
      if (dist < this._config.pinchThreshold) {
        this._state = PINCHING;
        // Fire immediately on pinch
        if ((now - this._lastGestureTime) >= this._config.cooldownTime) {
          this._lastGestureTime = now;
          this._emit('NEXT_SLIDE', { gesture: 'NEXT_SLIDE' });
        }
      }
    } else if (this._state === PINCHING) {
      // Wait for release before next pinch can trigger
      if (dist > this._config.releaseThreshold) {
        this._state = IDLE;
      }
    }
  }
}
