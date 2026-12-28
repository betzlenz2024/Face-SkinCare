export type DayGroupKey = "today" | "yesterday" | "week" | "older";

export type DayGroup<T> = {
  key: DayGroupKey;
  label: { en: string; fil: string };
  items: T[];
};

const LABELS: Record<DayGroupKey, { en: string; fil: string }> = {
  today: { en: "Today", fil: "Ngayon" },
  yesterday: { en: "Yesterday", fil: "Kahapon" },
  week: { en: "Previous 7 days", fil: "Nakaraang 7 araw" },
  older: { en: "Older", fil: "Mas luma" },
};

const startOfDay = (time: number) => {
  const date = new Date(time);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
};

/**
 * Pinagsasama-sama ang mga usapan ayon sa huling paggamit. Ang listahan ay
 * dumarating na pinakabago muna, kaya hindi na kailangang i-sort dito.
 */
export function groupByDay<T extends { updated_at?: string | null }>(
  conversations: T[],
  now = Date.now(),
): DayGroup<T>[] {
  const today = startOfDay(now);
  const yesterday = startOfDay(now - 86_400_000);
  const weekAgo = today - 6 * 86_400_000;

  const buckets: Record<DayGroupKey, T[]> = { today: [], yesterday: [], week: [], older: [] };

  for (const conversation of conversations) {
    const time = conversation.updated_at ? Date.parse(conversation.updated_at) : Number.NaN;
    if (Number.isNaN(time) || time < weekAgo) buckets.older.push(conversation);
    else if (time >= today) buckets.today.push(conversation);
    else if (time >= yesterday) buckets.yesterday.push(conversation);
    else buckets.week.push(conversation);
  }

  return (Object.keys(buckets) as DayGroupKey[])
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, label: LABELS[key], items: buckets[key] }));
}
