// Single source of tunable thresholds. Lengths in torso units, angles in degrees.
export const GUARD_MAX_WRIST_TO_NOSE = 0.6;
export const PUNCH_MIN_ELBOW_ANGLE = 160;
export const HOOK_ELBOW_MIN = 70;
export const HOOK_ELBOW_MAX = 110;
export const RECOVERY_MAX_MS = 800;
export const ROUNDHOUSE_MIN_HIP_ROTATION = 60;
export const PIVOT_MIN_FOOT_ROTATION = 45;
export const LEAN_BACK_MAX_TORSO_ANGLE = 35;
export const TEEP_MIN_HIP_FORWARD = 0.25;
export const SLIP_MIN_HEAD_OFFSET = 0.35;
export const STEP_MIN_KNEE_LIFT = 0.08;
/** Upper-body mode: wrist height difference (torso units) that counts as one arm pump. */
export const ARM_PUMP_MIN_LIFT = 0.3;
export const JOG_MIN_CADENCE_SPM = 120;
export const POINT_MIN_LATERAL = 0.8;
export const POINT_HOLD_MS = 500;
export const STILLNESS_MAX_JITTER = 0.02;
export const MIN_LANDMARK_VISIBILITY = 0.5;
export const EXAM_REPS = 5;
export const EXAM_MIN_FORM = 0.7;
export const WARN_BAND = 0.1;
export const formMultiplier = (passRatio: number) => 0.25 + 0.75 * passRatio;
export const CROSS_MIN_HIP_ROTATION = 30;
export const UPPERCUT_MIN_DIP = 0.08;
export const CHIN_MIN_NOSE_BELOW_EARS = -0.05;
export const KICK_BODY_MIN_HEIGHT = 0; // kicking ankle at/above hip (torso units above hip)
