export interface ModelMomentum {
  yaw: number;
  pitch: number;
  yawVelocity: number;
  pitchVelocity: number;
}

/** Integrates angular velocity in degrees/second toward idle yaw, independently of frame timing. */
export function advanceModelMomentum(momentum: ModelMomentum, seconds: number): ModelMomentum {
  const duration = Math.max(0, seconds);
  const decay = Math.exp(-duration / 0.6);
  const distance = 0.6 * (1 - decay);
  const rawPitch = momentum.pitch + momentum.pitchVelocity * distance;
  const pitch = Math.max(-45, Math.min(45, rawPitch));
  return {
    yaw: momentum.yaw + modelIdleSpeed * duration + (momentum.yawVelocity - modelIdleSpeed) * distance,
    pitch,
    yawVelocity: modelIdleSpeed + (momentum.yawVelocity - modelIdleSpeed) * decay,
    pitchVelocity: rawPitch !== pitch ? 0 : momentum.pitchVelocity * decay,
  };
}

/** Ends the gesture's ownership once its remaining velocity is indistinguishable from idle. */
export function momentumHasSettled(momentum: ModelMomentum): boolean {
  return Math.abs(momentum.yawVelocity - modelIdleSpeed) < 1 && Math.abs(momentum.pitchVelocity) < 1;
}
import { modelIdleSpeed } from "./model-pose";

