export type Severity = "none" | "mild" | "moderate" | "noticeable";

export interface SkinAreaObservation {
  area: string;
  observations: string[];
}

export interface SkinCharacteristic {
  name: string;
  severity: Severity;
  confidence: number;
  visual_observation?: string;
  evidence_angles?: string[];
  not_confirmable_from_images?: string;
}

export interface IngredientRecommendation {
  ingredient: string;
  why: string;
  /** Canonical characteristic key na tinutugunan. Wala sa mga lumang ulat. */
  for?: string;
  usage?: string;
  safety?: string;
}

export interface RoutineStep {
  /** Aksyon: cleanse, treat, moisturize, protect. Wala ito sa lumang ulat. */
  step: string;
  /** Uri ng produkto — o ang buong hakbang, para sa lumang string[] na ulat. */
  product: string;
  ingredient?: string | null;
  /** Gaano kadalas. Mahalaga ito sa actives — "2x per week", hindi "araw-araw". */
  frequency?: string | null;
}

/** Lumang ulat ay string[]; bago ay RoutineStep[]. Parehong tinatanggap. */
export type RoutineItem = string | RoutineStep;

export interface SkinMetric {
  type: string;
  ui_score: number;
  raw_score: number;
  mask_urls: string[];
}

export interface SkinScoringResult {
  provider: "perfectcorp" | "openai";
  metrics: SkinMetric[];
  /** Private Storage object path; present only for OpenAI scans that saved the front photo. */
  reference_image_path?: string;
}

export interface SkinReportData {
  overall_summary: string;
  skin_type_guess: string;
  areas: SkinAreaObservation[];
  characteristics: SkinCharacteristic[];
  recommendations: IngredientRecommendation[];
  morning_routine: RoutineItem[];
  evening_routine: RoutineItem[];
  disclaimer: string;
  skin_scoring?: SkinScoringResult;
  perfectcorp?: {
    metrics: SkinMetric[];
  };
  scan_quality?: {
    overall_score: number;
    retry_required: boolean;
    angle_coverage: Array<{ angle: string; usable: boolean; reason: string }>;
  };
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
