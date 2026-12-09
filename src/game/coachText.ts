import type { CheckId } from '../form/types';

export const PRIORITY: Record<CheckId, 1 | 2 | 3> = {
  guard: 1, chin: 1, 'slip-hands': 1,
  'hip-turnover': 2, pivot: 2, 'cross-rotation': 2, 'teep-hip': 2, 'lean-back': 2, 'hook-elbow': 2, 'uppercut-dip': 2, recovery: 2,
  'kick-height': 3, 'punch-extension': 3, 'slip-depth': 3,
};
export const WEIGHT: Record<1 | 2 | 3, number> = { 1: 3, 2: 2, 3: 1 };

type Text = { fault: string; fault_short: string; fix: string; alt_fix: string; praise: string };
export const COACH_TEXT: Record<CheckId, Text> = {
  guard: { fault: 'guard drops', fault_short: 'dropping the guard', fix: 'Bring the rear hand back to your cheek.', alt_fix: 'Touch your cheek with the glove after every strike.', praise: 'hand stays home.' },
  chin: { fault: 'chin comes up', fault_short: 'lifting the chin', fix: 'Tuck it behind your lead shoulder.', alt_fix: 'Look at me through your eyebrows.', praise: 'chin stays tucked.' },
  'slip-hands': { fault: 'hands drop when you slip', fault_short: 'dropping the hands on the slip', fix: 'Move the head, keep the gloves glued to your face.', alt_fix: 'Slip like you are holding a towel between your arms.', praise: 'hands stay up.' },
  recovery: { fault: 'strike hangs out there', fault_short: 'leaving the strike out', fix: 'Snap it back to stance as fast as it went out.', alt_fix: 'Think "out-back" — the return is half the strike.', praise: 'quick return.' },
  'punch-extension': { fault: 'punch falls short', fault_short: 'short-arming it', fix: 'Reach through the target, full extension.', alt_fix: 'Turn the fist over at the end and let the shoulder roll in.', praise: 'full reach.' },
  'cross-rotation': { fault: 'cross is all arm', fault_short: 'arm-punching the cross', fix: 'Turn the rear hip and lift the back heel.', alt_fix: 'Squash the bug under your back foot as you throw.', praise: 'hip is turning.' },
  'hook-elbow': { fault: 'hook opens up', fault_short: 'opening the hook', fix: 'Elbow up at shoulder height, ninety degrees.', alt_fix: 'Lock the arm like a hook on a hanger and turn the body.', praise: 'elbow is right.' },
  'uppercut-dip': { fault: 'uppercut has no legs', fault_short: 'throwing the uppercut flat', fix: 'Dip the knees first, then drive up.', alt_fix: 'Sit down a few centimetres, then stand up through the punch.', praise: 'driving from the legs.' },
  'hip-turnover': { fault: 'hip stays square', fault_short: 'kicking with a square hip', fix: 'Turn the hip over through the kick.', alt_fix: 'Point your kicking knee past the target and roll the hip.', praise: 'hip is turning over.' },
  pivot: { fault: 'standing foot stays planted', fault_short: 'not pivoting', fix: 'Pivot on the ball of the standing foot.', alt_fix: 'Turn your heel toward the target as you kick.', praise: 'good pivot.' },
  'kick-height': { fault: 'kick is low', fault_short: 'kicking low', fix: 'Aim for the ribs, lift the knee higher first.', alt_fix: 'Chamber higher, then swing through.', praise: 'good height.' },
  'lean-back': { fault: 'you lean back too far', fault_short: 'leaning back', fix: 'Keep your head over your standing foot.', alt_fix: 'Lean a little to the side, not backwards, and keep the guard up.', praise: 'staying balanced.' },
  'teep-hip': { fault: 'teep is just a lift', fault_short: 'lifting instead of pushing', fix: 'Push the hip forward into it.', alt_fix: 'Kick the door shut with your hips, not your foot.', praise: 'pushing with the hip.' },
  'slip-depth': { fault: 'slip is too small', fault_short: 'slipping too small', fix: 'Move the head fully off the centre line.', alt_fix: 'Get your head outside your lead knee.', praise: 'clean off the line.' },
};

/** Torso ≈ 50 cm, so torso units × 50 ≈ cm. Values are what each check measured (median of recent fails). */
const cm = (torsoUnits: number) => `${Math.round(torsoUnits * 50)} cm`;
export const COACH_DETAIL: Partial<Record<CheckId, (v: number) => string>> = {
  guard: (v) => `Your other hand drifts about ${cm(v)} from your face.`,
  'slip-hands': (v) => `Your hands drift about ${cm(v)} from your face.`,
  recovery: (v) => `It takes ${(v / 1000).toFixed(1)} s to come back — aim for under 0.8.`,
  'punch-extension': (v) => `Your elbow only opens to about ${Math.round(v)}° — aim for nearly straight.`,
  'cross-rotation': (v) => `Your hips turn about ${Math.round(v)}° — aim for at least 30.`,
  'hook-elbow': (v) => `Your elbow is at about ${Math.round(v)}° — aim for 90.`,
  'hip-turnover': (v) => `Your hip turns about ${Math.round(v)}° — aim for 60 or more.`,
  pivot: (v) => `Your standing foot turns about ${Math.round(v)}° — aim for 45 or more.`,
  'lean-back': (v) => `You're leaning back about ${Math.round(v)}°.`,
  'slip-depth': (v) => `Your head moves about ${cm(v)} — aim for ${cm(0.35)} or more.`,
};

export const DRILLS: Record<CheckId, string> = {
  guard: '3 × 20 slow jab-cross, touch your cheek after each punch',
  chin: '3 × 1 min shadowboxing holding a tennis ball under the chin',
  'slip-hands': '3 × 15 slips each side with gloves pressed to the face',
  recovery: '3 × 20 jabs, "out-back" — count the return out loud',
  'punch-extension': '3 × 15 slow straights to full reach against a wall target',
  'cross-rotation': '3 × 15 crosses, pause at the end to check rear heel up and hip turned',
  'hook-elbow': '3 × 12 hooks in slow motion, elbow at shoulder height',
  'uppercut-dip': '3 × 12 uppercuts starting from a small knee dip',
  'hip-turnover': '3 × 10 slow roundhouses per side holding a wall for balance',
  pivot: '3 × 10 pivot drills: lift knee, pivot standing foot, return',
  'kick-height': '2 × 10 controlled leg raises per side, then 2 × 10 kicks to rib height',
  'lean-back': '3 × 10 roundhouses keeping the guard up and head over the standing foot',
  'teep-hip': '3 × 10 teeps into a wall or bag, drive the hips through',
  'slip-depth': '3 × 15 slips under a string line at head height',
};
