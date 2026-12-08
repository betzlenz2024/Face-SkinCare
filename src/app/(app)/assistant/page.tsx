import { AssistantChat } from "./assistant-chat";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function AssistantPage({
  searchParams,
}: {
  searchParams: Promise<{ report?: string; q?: string }>;
}) {
  const { report, q } = await searchParams;

  return (
    <AssistantChat
      reportId={report && UUID.test(report) ? report : null}
      initialQuestion={q?.trim() ? q.trim().slice(0, 500) : null}
    />
  );
}
