export interface ScanStep {
  id: string;
  label: string;
  instruction: string;
  durationMs: number;
}

/** May gabay na 30-segundong pagkuha ng larawan mula sa limang anggulo. */
export const SCAN_STEPS: ScanStep[] = [
  {
    id: "front",
    label: "Harap",
    instruction: "Tumingin nang diretso sa kamera at tiyaking kita ang buong mukha.",
    durationMs: 10000,
  },
  {
    id: "left",
    label: "Kaliwa",
    instruction: "Dahan-dahang ipihit ang ulo pakaliwa.",
    durationMs: 5000,
  },
  {
    id: "right",
    label: "Kanan",
    instruction: "Dahan-dahang ipihit ang ulo pakanan.",
    durationMs: 5000,
  },
  {
    id: "upper",
    label: "Itaas",
    instruction: "Bahagyang itaas ang baba para makita ang itaas na bahagi ng mukha.",
    durationMs: 5000,
  },
  {
    id: "lower",
    label: "Ibaba",
    instruction: "Bahagyang ibaba ang baba para makita ang ibabang bahagi ng mukha.",
    durationMs: 5000,
  },
];

export const SCAN_TOTAL_MS = SCAN_STEPS.reduce((sum, s) => sum + s.durationMs, 0);
