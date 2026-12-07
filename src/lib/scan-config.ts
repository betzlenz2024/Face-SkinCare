export interface ScanStep {
  id: string;
  label: string;
  instruction: string;
  durationMs: number;
}

/** Guided 30-second multi-angle scan (5 angles). */
export const SCAN_STEPS: ScanStep[] = [
  {
    id: "front",
    label: "Front",
    instruction: "Look directly at the camera and keep your full face in view.",
    durationMs: 10000,
  },
  {
    id: "left",
    label: "Left",
    instruction: "Slowly turn your head to the left.",
    durationMs: 5000,
  },
  {
    id: "right",
    label: "Right",
    instruction: "Slowly turn your head to the right.",
    durationMs: 5000,
  },
  {
    id: "upper",
    label: "Upper",
    instruction: "Slightly raise your chin to show the upper face.",
    durationMs: 5000,
  },
  {
    id: "lower",
    label: "Lower",
    instruction: "Slightly lower your chin to show the lower face.",
    durationMs: 5000,
  },
];

export const SCAN_TOTAL_MS = SCAN_STEPS.reduce((sum, s) => sum + s.durationMs, 0);
