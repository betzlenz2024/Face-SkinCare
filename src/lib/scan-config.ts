import type { PoseTarget } from "@/lib/face-pose";

export interface ScanStep {
  id: string;
  label: string;
  instruction: string;
  /** Para sa timer mode lang — kapag hindi available ang face detection. */
  durationMs: number;
  /** Hinihinging pose. Delta sa baseline ng "front" step. */
  target: PoseTarget;
}

/**
 * May gabay na pagkuha ng limang anggulo.
 *
 * Ang `target` ay nasa degrees, delta mula sa baseline na nakuha sa front step:
 *   yaw   positibo = pakaliwa ng gumagamit
 *   pitch positibo = nakataas ang baba
 */
export const SCAN_STEPS: ScanStep[] = [
  {
    id: "front",
    label: "Harap",
    instruction: "Tumingin nang diretso sa kamera at tiyaking kita ang buong mukha.",
    durationMs: 10000,
    target: { yaw: [-10, 10], pitch: [-12, 12] },
  },
  {
    id: "left",
    label: "Kaliwa",
    instruction: "Dahan-dahang ipihit ang ulo pakaliwa.",
    durationMs: 5000,
    target: { yaw: [18, 45], pitch: [-15, 15] },
  },
  {
    id: "right",
    label: "Kanan",
    instruction: "Dahan-dahang ipihit ang ulo pakanan.",
    durationMs: 5000,
    target: { yaw: [-45, -18], pitch: [-15, 15] },
  },
  {
    id: "upper",
    label: "Itaas",
    instruction: "Bahagyang itaas ang baba para makita ang itaas na bahagi ng mukha.",
    durationMs: 5000,
    target: { yaw: [-15, 15], pitch: [12, 32] },
  },
  {
    id: "lower",
    label: "Ibaba",
    instruction: "Bahagyang ibaba ang baba para makita ang ibabang bahagi ng mukha.",
    durationMs: 5000,
    target: { yaw: [-15, 15], pitch: [-32, -12] },
  },
];

export const SCAN_TOTAL_MS = SCAN_STEPS.reduce((sum, s) => sum + s.durationMs, 0);
