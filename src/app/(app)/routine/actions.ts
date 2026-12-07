"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const toggleSchema = z.object({
  period: z.enum(["morning", "evening"]),
  stepKey: z.string().min(1).max(40),
  completed: z.boolean(),
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function toggleRoutineStep(input: unknown) {
  const parsed = toggleSchema.safeParse(input);
  if (!parsed.success) throw new Error("Hindi wasto ang hakbang sa rutin.");

  const { period, stepKey, completed, logDate } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Unauthorized");

  if (completed) {
    const { error } = await supabase.from("routine_logs").upsert(
      {
        user_id: user.id,
        log_date: logDate,
        period,
        step_key: stepKey,
      },
      { onConflict: "user_id,log_date,step_key", ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase
      .from("routine_logs")
      .delete()
      .eq("log_date", logDate)
      .eq("step_key", stepKey);
    if (error) throw new Error(error.message);
  }

  revalidatePath("/routine");
  revalidatePath("/dashboard");
}
