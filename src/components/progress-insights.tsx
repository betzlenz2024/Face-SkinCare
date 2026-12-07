import { Card } from "@/components/ui/card";
import { SeverityBadge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import type { Severity, SkinCharacteristic, SkinReportData } from "@/lib/types";
import type { Language } from "@/lib/language";
import { localized } from "@/lib/language";
import { canonicalCharacteristic, characteristicLabel } from "@/lib/skin-terms";

type ProgressReport = {
  id: string;
  created_at: string;
  data: SkinReportData;
};

const severityRank: Record<Severity, number> = {
  none: 0,
  mild: 1,
  moderate: 2,
  noticeable: 3,
};

function severityLabel(severity: Severity, language: Language) {
  const english: Record<Severity, string> = { none: "None", mild: "Mild", moderate: "Moderate", noticeable: "Noticeable" };
  const filipino: Record<Severity, string> = { none: "Wala", mild: "Banayad", moderate: "Katamtaman", noticeable: "Kapansin-pansin" };
  return language === "en" ? english[severity] : filipino[severity];
}

const lineColors = ["#17483d", "#8a5a24", "#8b5368", "#486d8a"];

function indexCharacteristics(items: SkinCharacteristic[] = []) {
  return new Map(items.map((item) => [canonicalCharacteristic(item.name), item]));
}

function compareText(current: SkinCharacteristic | undefined, previous: SkinCharacteristic | undefined, language: Language) {
  if (current && !previous) return localized(language, "New in this comparison", "Unang nabanggit sa paghahambing");
  if (!current && previous) return localized(language, "Not in the latest report", "Hindi kasama sa pinakabagong ulat");
  if (!current || !previous) return localized(language, "Not enough data", "Walang sapat na datos");

  const difference = severityRank[current.severity] - severityRank[previous.severity];
  if (difference > 0) return localized(language, "Higher severity estimate", "Mas mataas ang pagtataya ng tindi");
  if (difference < 0) return localized(language, "Lower severity estimate", "Mas mababa ang pagtataya ng tindi");
  return localized(language, "Same estimate", "Magkapareho ang pagtataya");
}

function comparisonPairs(current: SkinReportData, previous: SkinReportData, language: Language) {
  const latest = indexCharacteristics(current.characteristics ?? []);
  const earlier = indexCharacteristics(previous.characteristics ?? []);
  const names = new Map<string, string>();

  for (const item of current.characteristics ?? []) {
    names.set(canonicalCharacteristic(item.name), item.name);
  }
  for (const item of previous.characteristics ?? []) {
    if (!names.has(canonicalCharacteristic(item.name))) {
      names.set(canonicalCharacteristic(item.name), item.name);
    }
  }

  return [...names.keys()].map((key) => ({
    key,
    name: characteristicLabel(key, language),
    current: latest.get(key),
    previous: earlier.get(key),
  }));
}

function ComparisonCard({ reports, language }: { reports: ProgressReport[]; language: Language }) {
  if (reports.length < 2) {
    return (
      <Card className="border-secondary/60 bg-secondary/10">
        <h2 className="font-display text-xl font-semibold">{localized(language, "Compare your latest reports", "Paghahambing ng pinakabagong mga ulat")}</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {localized(language, "You have one report so far. Once you have two, you can compare the latest and previous estimates here.", "May isang ulat pa lamang. Kapag may dalawa nang ulat, maihahambing dito ang mga pagtataya sa pinakabago at nauna.")}
        </p>
      </Card>
    );
  }

  const latest = reports[0];
  const previous = reports[1];
  const pairs = comparisonPairs(latest.data, previous.data, language);

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-primary">{localized(language, "Latest report vs. previous", "Pinakabagong ulat kumpara sa nauna")}</p>
          <h2 className="mt-1 font-display text-xl font-semibold">{localized(language, "Compare estimates", "Paghahambing ng mga pagtataya")}</h2>
        </div>
        <p className="text-xs text-muted-foreground">
          {formatDate(previous.created_at, language)} <span aria-hidden="true">→</span> {formatDate(latest.created_at, language)}
        </p>
      </div>

      {pairs.length ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {pairs.map(({ key, name, current, previous: earlier }) => (
            <div key={key} className="rounded-xl border border-border bg-background/80 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium capitalize">{name}</h3>
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                  {compareText(current, earlier, language)}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="mb-1 text-muted-foreground">{localized(language, "Previous report", "Naunang ulat")}</p>
                  {earlier ? <SeverityBadge severity={earlier.severity} language={language} /> : <span className="text-muted-foreground">{localized(language, "Not mentioned", "Hindi nabanggit")}</span>}
                </div>
                <div>
                  <p className="mb-1 text-muted-foreground">{localized(language, "Latest report", "Pinakabagong ulat")}</p>
                  {current ? <SeverityBadge severity={current.severity} language={language} /> : <span className="text-muted-foreground">{localized(language, "Not mentioned", "Hindi nabanggit")}</span>}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">{localized(language, "No matching characteristics were recorded in these two reports.", "Walang magkaparehong katangiang naitala sa dalawang ulat na ito.")}</p>
      )}

      <p className="mt-4 rounded-xl bg-muted/70 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
        {localized(language, "This only compares AI descriptions and estimates. If a characteristic is not mentioned, that does not mean it is gone or that the skin has improved.", "Paghahambing lamang ito ng mga paglalarawan at pagtataya ng AI. Kapag hindi nabanggit ang isang katangian, hindi ibig sabihin nito na wala na ito o bumuti na ang balat.")}
      </p>
    </Card>
  );
}

function chartSeries(reports: ProgressReport[], language: Language) {
  const counts = new Map<string, { name: string; count: number }>();
  for (const report of reports) {
    const seen = new Set<string>();
    for (const item of report.data.characteristics ?? []) {
      const key = canonicalCharacteristic(item.name);
      if (seen.has(key)) continue;
      seen.add(key);
      const current = counts.get(key);
      counts.set(key, { name: characteristicLabel(key, language), count: (current?.count ?? 0) + 1 });
    }
  }

  const tracked = [...counts.entries()]
    .filter(([, item]) => item.count >= 2)
    .sort((a, b) => b[1].count - a[1].count || a[1].name.localeCompare(b[1].name, "fil"))
    .slice(0, 4);

  return tracked.map(([key, item]) => ({
    key,
    name: item.name,
    values: reports.map((report) =>
      (report.data.characteristics ?? []).find((c) => canonicalCharacteristic(c.name) === key),
    ),
  }));
}

function SeverityTimelineChart({ reports, language }: { reports: ProgressReport[]; language: Language }) {
  const chronological = [...reports].reverse();
  const series = chartSeries(chronological, language);

  return (
    <Card className="p-5 sm:p-6">
      <div>
        <p className="text-sm font-medium text-primary">{localized(language, "Up to 30 latest reports", "Hanggang 30 pinakabagong ulat")}</p>
        <h2 className="mt-1 font-display text-xl font-semibold">{localized(language, "Estimate timeline", "Timeline ng mga pagtataya")}</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          {localized(language, "Only characteristics mentioned in at least two reports are shown. The point height represents the category used by the AI, not a medical score.", "Ipinapakita lamang ang mga katangiang nabanggit sa dalawa o higit pang ulat. Ang taas ng marka ay tumutukoy sa kategoryang ginamit ng AI, hindi sa medikal na score.")}
        </p>
      </div>

      {series.length > 0 ? (
        <>
          <div className="mt-5 overflow-x-auto rounded-xl border border-border bg-background p-2">
            <svg
              className="h-72 min-w-[680px] w-full"
              viewBox="0 0 840 288"
              role="img"
              aria-labelledby="timeline-title timeline-description"
            >
              <title id="timeline-title">{localized(language, "AI estimate timeline by scan", "Timeline ng mga pagtataya ng AI ayon sa scan")}</title>
              <desc id="timeline-description">
                {localized(language, "Graph of severity categories over time. A missing point means the characteristic was not mentioned in that report.", "Grap ng mga kategorya ng tindi sa paglipas ng mga petsa. Ang kawalan ng marka ay nangangahulugang hindi nabanggit ang katangian sa ulat.")}
              </desc>
              {(language === "en" ? ["Noticeable", "Moderate", "Mild", "None"] : ["Kapansin-pansin", "Katamtaman", "Banayad", "Wala"]).map((label, index) => {
                const y = 40 + index * 54;
                return (
                  <g key={label}>
                    <line x1="145" y1={y} x2="820" y2={y} stroke="#e4e0d3" strokeDasharray="4 5" />
                    <text x="8" y={y + 4} fill="#5c6b62" fontSize="12">{label}</text>
                  </g>
                );
              })}
              {series.map((item, seriesIndex) => {
                const color = lineColors[seriesIndex];
                const xAt = (index: number) =>
                  chronological.length <= 1
                    ? 480
                    : 155 + (index / (chronological.length - 1)) * 650;
                const yAt = (severity: Severity) => 40 + (3 - severityRank[severity]) * 54;
                let path = "";
                let hasPoint = false;
                item.values.forEach((value, index) => {
                  if (!value) {
                    hasPoint = false;
                    return;
                  }
                  path += `${hasPoint ? " L" : " M"}${xAt(index)} ${yAt(value.severity)}`;
                  hasPoint = true;
                });
                return (
                  <g key={item.key}>
                    {path && <path d={path} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
                    {item.values.map((value, index) => value && (
                      <circle key={`${item.key}-${index}`} cx={xAt(index)} cy={yAt(value.severity)} r="5" fill={color} stroke="#fff" strokeWidth="2">
                        <title>{item.name}: {severityLabel(value.severity, language)} — {formatDate(chronological[index].created_at, language)}</title>
                      </circle>
                    ))}
                  </g>
                );
              })}
              {chronological.map((report, index) => {
                const showLabel = index === 0 || index === chronological.length - 1 || index === Math.floor((chronological.length - 1) / 2);
                if (!showLabel) return null;
                const x = chronological.length <= 1 ? 480 : 155 + (index / (chronological.length - 1)) * 650;
                return <text key={report.id} x={x} y="270" fill="#5c6b62" fontSize="11" textAnchor="middle">{formatDate(report.created_at, language)}</text>;
              })}
            </svg>
          </div>

          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2" aria-label={localized(language, "Characteristics in chart", "Mga katangian sa grap")}>
            {series.map((item, index) => (
              <span key={item.key} className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: lineColors[index] }} aria-hidden="true" />
                <span className="capitalize">{item.name}</span>
              </span>
            ))}
          </div>

          <div className="sr-only">
            <table>
              <caption>{localized(language, "Estimate categories by characteristic and scan date", "Mga kategorya ng pagtataya ayon sa katangian at petsa ng scan")}</caption>
              <thead>
                <tr>
                  <th scope="col">{localized(language, "Characteristic", "Katangian")}</th>
                  {chronological.map((report) => <th scope="col" key={report.id}>{formatDate(report.created_at, language)}</th>)}
                </tr>
              </thead>
              <tbody>
                {series.map((item) => (
                  <tr key={item.key}>
                    <th scope="row">{item.name}</th>
                    {item.values.map((value, index) => <td key={`${item.key}-${index}`}>{value ? severityLabel(value.severity, language) : localized(language, "Not mentioned", "Hindi nabanggit")}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-border bg-background px-4 py-6 text-sm text-muted-foreground">
          {localized(language, "At least two reports with a matching characteristic are needed to create a timeline. Summaries of each scan are still shown below.", "Kailangan ng hindi bababa sa dalawang ulat na may magkaparehong katangian bago makabuo ng timeline. Makikita pa rin sa ibaba ang mga buod ng bawat scan.")}
        </div>
      )}
    </Card>
  );
}

export function ProgressInsights({ reports, language }: { reports: ProgressReport[]; language: Language }) {
  return (
    <div className="space-y-4">
      <ComparisonCard reports={reports} language={language} />
      <SeverityTimelineChart reports={reports} language={language} />
    </div>
  );
}
