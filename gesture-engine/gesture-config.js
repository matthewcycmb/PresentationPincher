/** @file Pinch detection configuration thresholds. */
export const DEFAULT_CONFIG = {
  /** Landmark distance below which a pinch is detected. */
  pinchThreshold: 0.08,
  /** Landmark distance above which fingers are considered released. */
  releaseThreshold: 0.13,
  /** Minimum milliseconds between gesture triggers. */
  cooldownTime: 400,
};
