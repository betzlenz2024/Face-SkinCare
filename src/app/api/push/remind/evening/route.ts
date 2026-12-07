import { handleReminderRequest } from "@/lib/push-reminder";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Hiwalay na path para sa pangalawang Vercel cron (Hobby allows 2 daily jobs).
// Parehong handler — ang oras sa Asia/Manila ang pumipili ng period.
export async function GET(request: Request) {
  return handleReminderRequest(request);
}
