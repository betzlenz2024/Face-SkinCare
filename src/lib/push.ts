import { sendNotification, setVapidDetails } from "web-push";

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

let configured = false;

export function isPushConfigured() {
  return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

function ensureConfigured() {
  if (configured) return true;
  if (!isPushConfigured()) return false;

  setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:hello@skinsight.local",
    process.env.VAPID_PUBLIC_KEY!,
    process.env.VAPID_PRIVATE_KEY!,
  );
  configured = true;
  return true;
}

/**
 * `gone` = patay na ang subscription (404/410). Dapat burahin ng caller para
 * hindi na paulit-ulit na subukan.
 */
export async function sendPush(target: PushTarget, payload: PushPayload) {
  if (!ensureConfigured()) return { ok: false as const, gone: false };

  try {
    await sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(payload),
    );
    return { ok: true as const, gone: false };
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode;
    return { ok: false as const, gone: statusCode === 404 || statusCode === 410 };
  }
}
