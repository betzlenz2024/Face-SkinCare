import { describe, expect, it } from "vitest";
import { reportJsonSchema, routineStepJsonSchema } from "@/app/api/analyze/route";

/**
 * Hinihingi ng OpenAI strict mode: lahat ng property ay nasa `required`, at
 * `additionalProperties: false` sa bawat object. Kapag nasira ito, 400 ang
 * buong scan — kaya sinusuri natin bago pa umabot sa API.
 */
type Node = Record<string, unknown>;

function walk(node: Node, path: string, problems: string[]) {
  if (node.type === "object" || node.properties) {
    const properties = (node.properties ?? {}) as Record<string, Node>;
    const keys = Object.keys(properties);

    if (node.additionalProperties !== false) problems.push(`${path}: additionalProperties !== false`);

    const required = (node.required ?? []) as string[];
    for (const key of keys) {
      if (!required.includes(key)) problems.push(`${path}.${key}: wala sa required`);
    }
    for (const key of required) {
      if (!keys.includes(key)) problems.push(`${path}: required "${key}" ay wala sa properties`);
    }

    for (const [key, child] of Object.entries(properties)) walk(child, `${path}.${key}`, problems);
  }

  if (node.items) walk(node.items as Node, `${path}[]`, problems);
}

describe("OpenAI strict schema", () => {
  it("walang problema ang buong report schema", () => {
    const problems: string[] = [];
    walk(reportJsonSchema as unknown as Node, "report", problems);
    expect(problems).toEqual([]);
  });

  it("walang problema ang routine step", () => {
    const problems: string[] = [];
    walk(routineStepJsonSchema as unknown as Node, "step", problems);
    expect(problems).toEqual([]);
  });

  it("may frequency ang routine — hindi basta 'mag-adapalene'", () => {
    const props = (routineStepJsonSchema as unknown as Node).properties as Record<string, Node>;
    expect(Object.keys(props)).toContain("frequency");
    expect(Object.keys(props)).toContain("product");
  });

  it("required lahat ng routine field", () => {
    const required = (routineStepJsonSchema as unknown as Node).required as string[];
    expect(required.sort()).toEqual(["frequency", "ingredient", "product", "step"]);
  });
});
