import type { createClient } from "@/lib/supabase/client";
import type { Language } from "@/lib/language";

type Client = ReturnType<typeof createClient>;

export function urlBase64ToUint8Array(base64String: string) {
  const padded = base64String.padEnd(base64String.length + ((4 - (base64String.length % 4)) % 4), "=");
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

export async function saveSubscriptionRow(
  client: Client,
  subscription: PushSubscription,
  language: Language,
  extra: { orderAlerts?: boolean } = {},
) {
  const { data: { user } } = await client.auth.getUser();
  if (!user) throw new Error("no session");

  const json = subscription.toJSON();
  const { error } = await client.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: json.endpoint,
      p256dh: json.keys?.p256dh,
      auth: json.keys?.auth,
      language,
      ...(extra.orderAlerts === undefined ? {} : { order_alerts: extra.orderAlerts }),
    },
    { onConflict: "endpoint" },
  );
  if (error) throw error;
}
