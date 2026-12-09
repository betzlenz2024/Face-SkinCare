import type { NormalizedFaceBounds } from "@/lib/scan-quality";

/**
 * Pagkuha ng anggulo ng ulo mula sa MediaPipe face landmarks.
 *
 * Layunin: hindi tanggapin ang larawan kung hindi sinunod ang instruksyon.
 * Kung "pakaliwa" ang sinabi, kailangang nakapihit talaga pakaliwa.
 *
 * Convention:
 *   yaw   positibo = pakaliwa ng gumagamit
 *   pitch positibo = nakataas ang baba
 */

/** Dapat tugma sa index ng MediaPipe face mesh. */
const NOSE_TIP = 1;
const FOREHEAD = 10;
const CHIN = 152;
const CHEEK_A = 234;
const CHEEK_B = 454;

/** Karaniwang posisyon ng ilong sa pagitan ng noo at baba kapag nakaharap. */
const PITCH_REFERENCE = 0.58;

export interface PoseSample {
  /** Degrees. Positibo = pakaliwa ng gumagamit. */
  yaw: number;
  /** Degrees. Positibo = nakataas ang baba. */
  pitch: number;
  /** Lapad ng mukha bilang bahagi ng lapad ng frame (0..1). */
  faceWidth: number;
  /** Bounding box ng detected face, normalized mula 0 hanggang 1. */
  faceBounds: NormalizedFaceBounds;
}

export interface PoseTarget {
  yaw: [number, number];
  pitch: [number, number];
}

export type PoseHint =
  | "ok"
  | "no_face"
  | "too_far"
  | "turn_left"
  | "turn_right"
  | "chin_up"
  | "chin_down"
  | "face_small"
  | "face_blurry"
  | "face_lighting"
  | "face_low_contrast";

/** Sapat na laki ng mukha para may saysay ang pagsukat. */
export const MIN_FACE_WIDTH = 0.12;

type Point = { x: number; y: number };

/**
 * @param aspect height / width ng video, para pantay ang sukat ng x at y.
 */
export function poseFromLandmarks(landmarks: Point[], aspect: number): PoseSample | null {
  const nose = landmarks[NOSE_TIP];
  const cheekA = landmarks[CHEEK_A];
  const cheekB = landmarks[CHEEK_B];
  const forehead = landmarks[FOREHEAD];
  const chin = landmarks[CHIN];
  if (!nose || !cheekA || !cheekB || !forehead || !chin) return null;

  const faceWidth = Math.abs(cheekB.x - cheekA.x);
  if (faceWidth < 1e-6) return null;

  const midX = (cheekA.x + cheekB.x) / 2;
  const yaw = ((nose.x - midX) / faceWidth) * 100;

  const topY = forehead.y * aspect;
  const bottomY = chin.y * aspect;
  const noseY = nose.y * aspect;
  const span = bottomY - topY;
  if (Math.abs(span) < 1e-6) return null;

  const pitch = (PITCH_REFERENCE - (noseY - topY) / span) * 180;
  const validLandmarks = landmarks.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  const faceBounds = validLandmarks.reduce<NormalizedFaceBounds>(
    (bounds, point) => ({
      left: Math.min(bounds.left, point.x),
      top: Math.min(bounds.top, point.y),
      right: Math.max(bounds.right, point.x),
      bottom: Math.max(bounds.bottom, point.y),
    }),
    { left: 1, top: 1, right: 0, bottom: 0 },
  );
  if (faceBounds.right <= faceBounds.left || faceBounds.bottom <= faceBounds.top) return null;

  return { yaw, pitch, faceWidth, faceBounds };
}

/**
 * Bawas sa baseline. Kailangan ito dahil iba-iba ang hugis ng mukha at baka
 * nakatilt ang phone — ang absolute na anggulo ay hindi patas.
 */
export function relativePose(sample: PoseSample, baseline: PoseSample): PoseSample {
  return {
    yaw: sample.yaw - baseline.yaw,
    pitch: sample.pitch - baseline.pitch,
    faceWidth: sample.faceWidth,
    faceBounds: sample.faceBounds,
  };
}

export function poseVerdict(
  pose: PoseSample,
  target: PoseTarget,
): { ok: boolean; hint: PoseHint } {
  if (pose.faceWidth < MIN_FACE_WIDTH) return { ok: false, hint: "too_far" };

  const yawOk = pose.yaw >= target.yaw[0] && pose.yaw <= target.yaw[1];
  const pitchOk = pose.pitch >= target.pitch[0] && pose.pitch <= target.pitch[1];
  if (yawOk && pitchOk) return { ok: true, hint: "ok" };

  if (!yawOk) {
    return pose.yaw < target.yaw[0]
      ? { ok: false, hint: "turn_left" }
      : { ok: false, hint: "turn_right" };
  }

  return pose.pitch < target.pitch[0]
    ? { ok: false, hint: "chin_up" }
    : { ok: false, hint: "chin_down" };
}
