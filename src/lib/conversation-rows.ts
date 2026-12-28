export type ConversationListRow = {
  id: string;
  title: string;
  created_at?: string;
  updated_at?: string;
  pinned?: boolean | null;
};

/** Ginagawang tunay na boolean ang `pinned`, kahit null o wala ito. */
export function normalizeConversationRows(rows: ConversationListRow[]): ConversationListRow[] {
  return rows.map((row) => ({ ...row, pinned: row.pinned === true }));
}
