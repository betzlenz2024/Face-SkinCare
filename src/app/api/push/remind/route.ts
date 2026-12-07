import { handleReminderRequest } from "@/lib/push-reminder";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return handleReminderRequest(request);
}
