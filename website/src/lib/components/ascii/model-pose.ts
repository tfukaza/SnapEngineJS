export const initialModelPose = { yaw: -15, pitch: 0 };
export const modelFramesPerSecond = 24;
export const modelFrameInterval = 1000 / modelFramesPerSecond;
export const modelIdleSpeed = 30;
export const modelAngleStep = modelIdleSpeed / modelFramesPerSecond;

/** Snaps to the playback angle grid, keeping pitch away from an inverted view. */
export function snapModelPose(yaw: number, pitch: number) {
  return { yaw: ((Math.round(yaw / modelAngleStep) * modelAngleStep) % 360 + 360) % 360, pitch: Math.max(-45, Math.min(45, Math.round(pitch / modelAngleStep) * modelAngleStep)) };
}
