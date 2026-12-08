import type { SkinReportData } from "@/lib/types";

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

  if (data.morning_routine?.length) parts.push(`Morning: ${data.morning_routine.join(" → ")}`);
  if (data.evening_routine?.length) parts.push(`Evening: ${data.evening_routine.join(" → ")}`);

  const text = parts.join("\n");
  return text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}…` : text;
}
