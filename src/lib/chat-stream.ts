/** Piraso ng `tool_calls` sa isang stream chunk; pinagsasama-sama habang dumarating. */
export type ToolCallDelta = {
  index: number;
  id?: string;
  name?: string;
  arguments: string;
};

type StreamChunk = {
  id?: string | null;
  choices?: {
    delta?: {
      content?: string | null;
      tool_calls?: {
        index?: number;
        id?: string;
        function?: { name?: string; arguments?: string };
      }[];
    } | null;
    finish_reason?: string | null;
  }[];
  usage?: unknown;
};

/**
 * Pinagsasama ang mga chunk ng isang streaming completion. Ang
 * `function.arguments` ay pira-piraso (JSON na nahati sa ilang chunk), kaya
 * kailangang idugtong — hindi palitan.
 */
export class ReplyAccumulator {
  text = "";
  finish: string | null = null;
  usage: unknown = null;
  lastId: string | null = null;
  private calls = new Map<number, ToolCallDelta>();

  /** Ibinabalik ang bagong text, kung mayroon, para maipadala agad. */
  push(chunk: StreamChunk): string | null {
    if (chunk.id) this.lastId = chunk.id;
    if (chunk.usage) this.usage = chunk.usage;

    const choice = chunk.choices?.[0];
    if (choice?.finish_reason) this.finish = choice.finish_reason;

    const delta = choice?.delta;
    for (const call of delta?.tool_calls ?? []) {
      const index = call.index ?? 0;
      const current = this.calls.get(index) ?? { index, arguments: "" };
      if (call.id) current.id = call.id;
      if (call.function?.name) current.name = call.function.name;
      if (call.function?.arguments) current.arguments += call.function.arguments;
      this.calls.set(index, current);
    }

    const text = delta?.content;
    if (!text) return null;
    this.text += text;
    return text;
  }

  get toolCalls(): ToolCallDelta[] {
    return [...this.calls.values()].sort((a, b) => a.index - b.index);
  }

  get hasToolCalls(): boolean {
    return this.calls.size > 0;
  }
}
