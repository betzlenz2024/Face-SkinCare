import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { SESSION_IDLE_COOKIE } from "@/lib/session-idle";

export async function POST(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();

  const response = NextResponse.redirect(new URL("/login", request.url), {
    status: 303,
  });
  // Sariling logout — walang dapat ipakitang "nag-expire" na mensahe.
  response.cookies.delete(SESSION_IDLE_COOKIE);
  return response;
}
