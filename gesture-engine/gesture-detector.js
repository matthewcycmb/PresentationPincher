/**
 * @file Pinch gesture detector — fires NEXT_SLIDE on thumb+index pinch.
 * Uses a state machine: IDLE → PINCHING (on close) → IDLE (on release).
 * All processing is local; no data is stored or transmitted.
 */
import { distance, LANDMARKS } from '../lib/gesture-engine.js';
import { DEFAULT_CONFIG } from './gesture-config.js';

const IDLE = 0;
const PINCHING = 1;

/** Detects pinch gestures from hand landmark data. */
export class GestureDetector {
  /** @param {Partial<typeof DEFAULT_CONFIG>} config */
  constructor(config = {}) {
    this._config = { ...DEFAULT_CONFIG, ...config };
    this._listeners = new Map();
    this._state = IDLE;
    this._lastGestureTime = 0;
  }

  /** @param {Partial<typeof DEFAULT_CONFIG>} partial */
  updateConfig(partial) {
    Object.assign(this._config, partial);
  }

  /**
   * Register an event listener.
   * @param {string} event
   * @param {Function} fn
   */
  on(event, fn) {
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event).add(fn);
  }

  _emit(event, data) {
    const s = this._listeners.get(event);
    if (s) for (const fn of s) fn(data);
  }

  /**
   * Process a single frame of hand landmarks.
   * @param {Array|null} landmarks - 21-point hand landmark array
   * @param {number} timestamp - frame timestamp in ms
   */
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
        if ((now - this._lastGestureTime) >= this._config.cooldownTime) {
          this._lastGestureTime = now;
          this._emit('NEXT_SLIDE', { gesture: 'NEXT_SLIDE' });
        }
      }
    } else if (this._state === PINCHING) {
      if (dist > this._config.releaseThreshold) {
        this._state = IDLE;
      }
    }
  }
}
