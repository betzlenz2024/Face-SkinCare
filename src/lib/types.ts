export type Severity = "none" | "mild" | "moderate" | "noticeable";

export interface SkinAreaObservation {
  area: string;
  observations: string[];
}

export interface SkinCharacteristic {
  name: string;
  severity: Severity;
  confidence: number;
}

export interface IngredientRecommendation {
  ingredient: string;
  why: string;
  /** Canonical characteristic key na tinutugunan. Wala sa mga lumang ulat. */
  for?: string;
}

export interface SkinReportData {
  overall_summary: string;
  skin_type_guess: string;
  areas: SkinAreaObservation[];
  characteristics: SkinCharacteristic[];
  recommendations: IngredientRecommendation[];
  morning_routine: string[];
  evening_routine: string[];
  disclaimer: string;
}

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  age_confirmed: boolean;
  skin_type: string | null;
  concerns: string[] | null;
  allergies: string | null;
  created_at: string;
}

export interface ScanRow {
  id: string;
  user_id: string;
  status: string;
  image_count: number;
  created_at: string;
}

export interface ReportRow {
  id: string;
  scan_id: string;
  user_id: string;
  summary: string | null;
  data: SkinReportData;
  model: string | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  created_at: string;
}
