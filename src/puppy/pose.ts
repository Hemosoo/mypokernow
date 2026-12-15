import type { Leg, PuppyRig } from './model';

/**
 * Everything the puppy's body can express, as numbers. The brain blends poses;
 * `applyPose` turns one into joint rotations. Angles are radians.
 */
export interface PuppyPose {
  /** Vertical offset of the whole puppy (jumps), in model units. */
  lift: number;
  /** Extra yaw on top of the travel heading (spins, glances). */
  spin: number;
  bob: number;
  /** Squash (<1) and stretch (>1) along y, volume preserved. */
  stretch: number;
  /** Body pitch: positive leans forward (nose down). */
  lean: number;
  /** Body roll, for playful wiggles. */
  roll: number;
  /** 0 standing … 1 sitting. */
  sit: number;
  /** 0 … 1 play bow: chest down, rear up. */
  bow: number;
  /** 0 … 1 lying down: belly on the felt, front paws out, head resting on them. */
  lie: number;
  /** 0 … 1 curled up asleep, the way a cat sleeps: a round bun, head tucked to its tail, tail wrapped round. Cat only. */
  curl: number;
  headYaw: number; headPitch: number; headTilt: number;
  /** Ear flop, each side (positive swings out). */
  earL: number; earR: number;
  mouth: number;
  tongue: number;
  /** 0 open … 1 closed. */
  blink: number;
  tailWag: number; tailLift: number;
  /** Gait phase in radians and its weight (0 still … 1 full stride). */
  gait: number; stride: number;
  /** Front paw raises: 0 down … 1 raised forward. Strike adds a forward reach. */
  pawL: number; pawR: number; reachL: number; reachR: number;
  /** Hind leg scratching behind the ear (right side), 0–1 and phase. */
  scratch: number; scratchPhase: number;
}

export const neutralPose = (): PuppyPose => ({
  lift: 0, spin: 0, bob: 0, stretch: 1, lean: 0, roll: 0, sit: 0, bow: 0, lie: 0, curl: 0, headYaw: 0, headPitch: 0, headTilt: 0, earL: 0, earR: 0,
  mouth: 0, tongue: 0, blink: 0, tailWag: 0, tailLift: 0, gait: 0, stride: 0, pawL: 0, pawR: 0, reachL: 0, reachR: 0, scratch: 0, scratchPhase: 0,
});


function setLeg(leg: Leg, hip: number, knee: number, paw = 0): void {
  leg.hip.rotation.x = hip;
  leg.knee.rotation.x = knee;
  leg.paw.rotation.x = paw;
}

/** Which side a curled-up cat tucks its head and tail to (1 or -1). */
const CURL_SIDE = 1;

export function applyPose(rig: PuppyRig, pose: PuppyPose): void {
  const { body, neck, head, jaw, tongue, eyes, ears, tail, legs } = rig;
  const sit = pose.sit, bow = pose.bow, cat = rig.kind === 'cat', BODY_Y = rig.bodyY;

  // Body: sitting pitches the chest up and drops the rump; a bow does the reverse.
  const bob = pose.bob * (1 - sit * 0.6);
  body.position.y = BODY_Y + bob - sit * 0.1 - bow * 0.06 + pose.lift;
  body.position.z = -sit * 0.07;
  body.rotation.x = pose.lean - sit * 0.55 + bow * 0.38;
  body.rotation.z = pose.roll;
  body.rotation.y = 0;
  head.rotation.x = 0;
  const s = Math.max(0.6, Math.min(1.4, pose.stretch));
  body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));

  // Head stays level while the body pitches, then adds its own look.
  neck.rotation.x = -body.rotation.x * 0.75 + pose.headPitch;
  neck.rotation.y = pose.headYaw * 0.45;
  head.rotation.y = pose.headYaw * 0.55;
  head.rotation.z = pose.headTilt;
  jaw.rotation.x = pose.mouth * (cat ? 0.38 : 0.5);
  tongue.visible = pose.mouth > 0.08 || pose.tongue > 0.05;
  tongue.scale.z = 0.08 * (1 + pose.tongue * 0.8);
  tongue.position.z = 0.12 + pose.tongue * 0.05;
  const lid = 1 - Math.max(0, Math.min(1, pose.blink)) * 0.88;
  for (const eye of eyes) eye.scale.y = lid;
  // Fully shut, a cat's eyes become two soft curves.
  const shut = Boolean(rig.lids) && pose.blink > 0.82;
  if (rig.lids) { for (const curve of rig.lids) curve.visible = shut; for (const eye of eyes) eye.visible = !shut; }
  if (cat) {
    // Upright ears that swivel and flatten a little; they never flop.
    ears[0]!.rotation.z = pose.earL * 0.45;
    ears[1]!.rotation.z = -pose.earR * 0.45;
    ears[0]!.rotation.x = ears[1]!.rotation.x = -Math.max(0, -(pose.earL + pose.earR) / 2) * 0.4;
  } else {
    ears[0]!.rotation.z = -0.2 - pose.earL;
    ears[1]!.rotation.z = 0.2 + pose.earR;
    ears[0]!.rotation.x = pose.earL * -0.35;
    ears[1]!.rotation.x = pose.earR * -0.35;
  }

  // Tail: a wave travelling to the tip, lifting with happiness. A cat's tail stands up
  // in a long curve with a hooked tip and swishes slowly from side to side.
  if (cat) tail.forEach((segment, index) => {
    const t = index / (tail.length - 1);
    segment.rotation.y = pose.tailWag * (0.12 + t * 0.32) * Math.cos(index * 0.7 - pose.tailWag);
    segment.rotation.z = 0;
    segment.rotation.x = index === 0 ? -(0.45 + pose.tailLift * 0.75) + sit * 1.2 : (t > 0.7 ? -0.28 * pose.tailLift : 0.05 - pose.tailLift * 0.06) + sit * 0.06;
  });
  else tail.forEach((segment, index) => {
    const t = index / (tail.length - 1);
    segment.rotation.y = pose.tailWag * (0.55 + t * 0.6) * Math.cos(index * 0.5);
    segment.rotation.x = -(0.55 + pose.tailLift * 0.35) * (index === 0 ? 1 : 0.32) + sit * (index === 0 ? 0.8 : 0);
  });

  // Legs: a trot moves diagonal pairs together.
  const swing = (phase: number) => Math.sin(phase) * 0.55 * pose.stride;
  const fold = (phase: number) => Math.max(0, Math.cos(phase)) * 0.75 * pose.stride;
  const g = pose.gait;
  const upright = -body.rotation.x; // keep standing legs vertical despite body pitch
  // Front legs, with paw raises and reaches.
  const front = (leg: Leg, phase: number, raise: number, reach: number): void => {
    const hip = upright * (1 - sit * 0.4) + swing(phase) - raise * (1.15 + reach * 0.45);
    const knee = fold(phase) * 0.6 + raise * (1.25 - reach * 1.1);
    setLeg(leg, hip, knee, -raise * 0.6 + reach * 0.4);
  };
  front(legs.fl, g, pose.pawL, pose.reachL);
  front(legs.fr, g + Math.PI, pose.pawR, pose.reachR);
  // Hind legs fold under when sitting; one can scratch.
  const hind = (leg: Leg, phase: number, scratching: number): void => {
    const sitHip = -1.15 * sit, sitKnee = 1.75 * sit;
    const scratchHip = scratching * (-1.6 + Math.sin(pose.scratchPhase) * 0.25), scratchKnee = scratching * (1.2 + Math.cos(pose.scratchPhase) * 0.2);
    const hip = (upright + swing(phase)) * (1 - sit) + sitHip * (1 - scratching) + scratchHip - bow * 0.35;
    const knee = -fold(phase) * 0.9 * (1 - sit) + sitKnee * (1 - scratching) + scratchKnee;
    setLeg(leg, hip, knee, -knee * 0.5);
  };
  hind(legs.bl, g + Math.PI, 0);
  hind(legs.br, g, pose.scratch);

  // Lying down blends over everything else: belly low and level, front paws out
  // in front, hind legs tucked, head lowered onto the paws, tail curled round.
  const lie = Math.max(0, Math.min(1, pose.lie));
  if (lie > 0) {
    const k = lie * lie * (3 - 2 * lie);
    const mixTo = (from: number, to: number): number => from + (to - from) * k;
    body.position.y = mixTo(body.position.y, 0.2 + pose.bob * 0.4);
    body.position.z = mixTo(body.position.z, 0);
    body.rotation.x = mixTo(body.rotation.x, 0.04);
    body.rotation.z = mixTo(body.rotation.z, 0.08);
    neck.rotation.x = mixTo(neck.rotation.x, 0.16);
    neck.rotation.y = mixTo(neck.rotation.y, 0.28);
    head.rotation.z = mixTo(head.rotation.z, 0.42);
    head.rotation.y = mixTo(head.rotation.y, 0.2);
    for (const leg of [legs.fl, legs.fr]) {
      leg.hip.rotation.x = mixTo(leg.hip.rotation.x, -1.42);
      leg.knee.rotation.x = mixTo(leg.knee.rotation.x, 0.12);
      leg.paw.rotation.x = mixTo(leg.paw.rotation.x, 1.2);
    }
    for (const leg of [legs.bl, legs.br]) {
      leg.hip.rotation.x = mixTo(leg.hip.rotation.x, -1.25);
      leg.knee.rotation.x = mixTo(leg.knee.rotation.x, 2.3);
      leg.paw.rotation.x = mixTo(leg.paw.rotation.x, -1.0);
    }
    tail.forEach((segment, index) => {
      segment.rotation.y = mixTo(segment.rotation.y, 0.5 + index * 0.18);
      segment.rotation.x = mixTo(segment.rotation.x, index === 0 ? 0.35 : 0.05);
    });
  }

  // A cat curls up to sleep: belly down and leaning onto one side, the head swung
  // round and down to rest by the tail, the tail flat on the felt and wrapped round
  // the front, every paw tucked out of sight. Seen from above, a round bun.
  const curl = cat ? Math.max(0, Math.min(1, pose.curl)) : 0;
  if (curl > 0) {
    const k = curl * curl * (3 - 2 * curl);
    const to = (from: number, target: number): number => from + (target - from) * k;
    body.position.y = to(body.position.y, 0.16 + pose.bob * 0.3);
    body.position.z = to(body.position.z, 0);
    body.rotation.x = to(body.rotation.x, 0);
    body.rotation.z = to(body.rotation.z, 0.12);
    body.scale.z = to(body.scale.z, 0.88 * body.scale.x);
    // The head turns to one side and rests down on its cheek, nose towards the tail.
    neck.rotation.x = to(neck.rotation.x, 0.95);
    neck.rotation.y = to(neck.rotation.y, CURL_SIDE * 0.28);
    head.rotation.x = to(head.rotation.x, -0.62);
    head.rotation.y = to(head.rotation.y, CURL_SIDE * 0.12);
    head.rotation.z = to(head.rotation.z, CURL_SIDE * -0.3);
    // Every leg folds flat inside the bun: the front ones back under the chest, the hind ones forward under the belly.
    for (const leg of [legs.fl, legs.fr]) {
      leg.hip.rotation.x = to(leg.hip.rotation.x, 1.35);
      leg.knee.rotation.x = to(leg.knee.rotation.x, -0.3);
      leg.paw.rotation.x = to(leg.paw.rotation.x, 0);
    }
    for (const leg of [legs.bl, legs.br]) {
      leg.hip.rotation.x = to(leg.hip.rotation.x, -1.4);
      leg.knee.rotation.x = to(leg.knee.rotation.x, 0.3);
      leg.paw.rotation.x = to(leg.paw.rotation.x, 0);
    }
    ears[0]!.rotation.z = to(ears[0]!.rotation.z, -0.2); ears[1]!.rotation.z = to(ears[1]!.rotation.z, 0.2);
    tail.forEach((segment, index) => {
      // The base lays the tail flat on the felt; each joint then bends it round the same
      // side as the head, so it wraps the front and the nose rests by its tip.
      segment.rotation.x = to(segment.rotation.x, index === 0 ? -1.5 : 0);
      segment.rotation.y = to(segment.rotation.y, 0);
      segment.rotation.z = to(segment.rotation.z, CURL_SIDE * -(index === 0 ? 1.2 : 0.36) + Math.sin(pose.tailWag) * 0.03);
    });
  }

  // Drawn faces change shape with the pose (a smile opens), after the joints have moved.
  rig.face?.(pose);

  // Shadow tightens and darkens as the puppy nears the felt.
  const height = Math.max(0, pose.lift);
  rig.shadow.scale.setScalar(1 - Math.min(0.45, height * 0.8));
  (rig.shadow.material as { opacity: number }).opacity = 1 - Math.min(0.6, height * 1.4);
}
