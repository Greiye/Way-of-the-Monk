export type Vec3 = { x: number; y: number; z: number };
export type ViewId = 'front' | 'side' | '45';
export type Stance = 'orthodox' | 'southpaw';

/** One camera frame of 33 MediaPipe landmarks (y grows downward). */
export type PoseFrame = { t: number; view: ViewId; lm: Vec3[]; vis: number[] };

export type Calibration = { torso: number; stance: Stance; view: ViewId; neutral: PoseFrame };

/** MediaPipe Pose landmark indices. */
export const L = {
  nose: 0, lEye: 2, rEye: 5, lEar: 7, rEar: 8,
  lShoulder: 11, rShoulder: 12, lElbow: 13, rElbow: 14, lWrist: 15, rWrist: 16,
  lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnkle: 27, rAnkle: 28,
  lHeel: 29, rHeel: 30, lFoot: 31, rFoot: 32,
} as const;
