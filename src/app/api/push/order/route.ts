import { handleOrderAlert } from "@/lib/order-alert";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  return handleOrderAlert(request);
}
