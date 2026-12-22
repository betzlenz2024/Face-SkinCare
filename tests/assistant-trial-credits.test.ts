import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ChatQuota } from "@/components/assistant/use-assistant-chat";

/**
 * Ang page ay nagtatanong ng trial bago basahin ang balanse. Kung mabaliktad
 * ang pagkakasunod-sunod, 0 credits ang bubungad sa bagong account — iyon ang
 * sinusuri dito.
 */

type QueryResult = { data?: unknown; count?: number | null; error?: null };

const state = vi.hoisted(() => ({
  calls: [] as string[],
  claimed: false,
  claim: { ok: true, credits: 30 } as Record<string, unknown>,
}));

function chain(result: QueryResult) {
  const query = {
    select: () => query,
    eq: () => query,
    gte: () => query,
    order: () => query,
    limit: () => query,
    maybeSingle: () => Promise.resolve(result),
    then: (resolve: (value: QueryResult) => unknown) => Promise.resolve(result).then(resolve),
  };
  return query;
}

function fakeClient() {
  return {
    auth: {
      getUser: async () => ({ data: { user: { id: "u1" } } }),
    },
    from(table: string) {
      if (table === "profiles") return chain({ data: { username: "maria", full_name: "Maria Santos" } });
      if (table === "search_usage") return chain({ count: 0 });
      return chain({ data: [] });
    },
    rpc(name: string) {
      state.calls.push(name);
      if (name === "claim_trial_credits") {
        if (state.claim.ok) state.claimed = true;
        return { data: state.claim };
      }
      if (name === "credit_summary") {
        return {
          data: {
            ok: true,
            available: state.claimed ? 30 : 0,
            expires_at: null,
            plan_code: "trial",
            plan_credits: 30,
            plan_ends_at: null,
            is_trial: true,
          },
        };
      }
      return { data: { ok: true, plan_code: "trial", flags: { max_chars: 2000, daily_chat_limit: 10 } } };
    },
  };
}

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => fakeClient() }));
vi.mock("@/app/(app)/assistant/assistant-chat", () => ({ AssistantChat: () => null }));

const { default: AssistantPage } = await import("@/app/(app)/assistant/page");

async function render() {
  const element = await AssistantPage({ searchParams: Promise.resolve({}) });
  return (element as ReactElement<{ initialQuota: ChatQuota | null }>).props.initialQuota;
}

beforeEach(() => {
  state.calls = [];
  state.claimed = false;
  state.claim = { ok: true, credits: 30 };
});

describe("assistant page trial credits", () => {
  it("gives a new account its credits before the balance is read", async () => {
    const quota = await render();

    expect(state.calls.indexOf("claim_trial_credits")).toBeGreaterThanOrEqual(0);
    expect(state.calls.indexOf("claim_trial_credits")).toBeLessThan(state.calls.indexOf("credit_summary"));
    expect(quota?.available).toBe(30);
  });

  it("still renders when the trial cannot be granted", async () => {
    state.claim = { ok: false, reason: "campaign_full" };

    const quota = await render();

    expect(state.calls).toContain("claim_trial_credits");
    expect(quota).not.toBeNull();
    expect(quota?.available).toBe(0);
  });
});
