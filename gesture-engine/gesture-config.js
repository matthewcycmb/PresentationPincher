/**
 * PresentationPincher — Pinch detection configuration
 */
export const DEFAULT_CONFIG = {
  pinchThreshold: 0.08,       // Distance to enter pinching state
  releaseThreshold: 0.13,     // Distance to trigger release (fires next slide)
  cooldownTime: 400,           // ms between gesture triggers
};
