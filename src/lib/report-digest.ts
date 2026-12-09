import type { SkinReportData } from "@/lib/types";
import { normalizeRoutine, routineStepLabel } from "@/lib/routine";

/** Bawal lumaki nang todo ang prompt kapag mahaba ang report. */
const MAX_CHARS = 1400;

/**
 * Compact na buod ng structured report para sa system prompt.
 *
 * Ang `summary` lang ay masyadong maikli — kapag tinanong ng user kung bakit
 * "moderate" ang isang katangian, kailangan ng modelo ang aktwal na findings.
 */
export function reportDigest(data: SkinReportData | null | undefined): string {
  if (!data) return "";

  const parts: string[] = [];

  if (data.skin_type_guess) parts.push(`Skin type: ${data.skin_type_guess}`);
  if (data.overall_summary) parts.push(`Summary: ${data.overall_summary}`);

  const findings = (data.characteristics ?? []).filter((c) => c.severity !== "none");
  if (findings.length) {
    parts.push(
      `Findings: ${findings
        .map((c) => `${c.name} (${c.severity}, ${Math.round((c.confidence ?? 0) * 100)}%)`)
        .join("; ")}`,
    );
    const tentative = findings.filter((c) => (c.confidence ?? 0) < 0.7);
    if (tentative.length) {
      parts.push(
        `Confidence guidance: Treat ${tentative.map((c) => c.name).join(", ")} as tentative visual estimates. Do not recommend a strong active based only on these findings; explain the uncertainty and suggest a clearer rescan if relevant.`,
      );
    }
  } else {
    parts.push("Confidence guidance: No clear visible concern was recorded. Do not invent a concern or recommend a targeted active.");
  }

  const areas = (data.areas ?? []).filter((a) => a.observations?.length);
  if (areas.length) {
    parts.push(`Areas: ${areas.map((a) => `${a.area} — ${a.observations.join(", ")}`).join(" | ")}`);
  }

  const recommendations = data.recommendations ?? [];
  if (recommendations.length) {
    parts.push(
      `Suggested ingredients: ${recommendations
        .map((r) => (r.for ? `${r.ingredient} (for ${r.for})` : r.ingredient))
        .join("; ")}`,
    );
  }

  const morning = normalizeRoutine(data.morning_routine);
  if (morning.length) parts.push(`Morning: ${morning.map(routineStepLabel).join(" → ")}`);

  const evening = normalizeRoutine(data.evening_routine);
  if (evening.length) parts.push(`Evening: ${evening.map(routineStepLabel).join(" → ")}`);

  const text = parts.join("\n");
  return text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}…` : text;
}
