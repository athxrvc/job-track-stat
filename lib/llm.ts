import { z } from "zod";

/** Temporary or configuration problem: retry later. */
export class LlmUnavailable extends Error {}
/** The model answered with something unusable. */
export class LlmBadOutput extends Error {}

export async function askJson<T extends z.ZodType>(schema: T, name: string, system: string, user: string): Promise<z.infer<T>> {
  const base = process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1";
  if (!process.env.LLM_API_KEY) throw new LlmUnavailable("LLM_API_KEY is not set");
  const { $schema: _, ...jsonSchema } = z.toJSONSchema(schema) as Record<string, unknown>;

  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.LLM_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: process.env.LLM_MODEL || "openai/gpt-oss-120b",
          reasoning_effort: "low",
          max_completion_tokens: 1500,
          messages: [{ role: "system", content: system }, { role: "user", content: user }],
          response_format: { type: "json_schema", json_schema: { name, strict: true, schema: jsonSchema } },
        }),
        signal: AbortSignal.timeout(25_000),
      });
    } catch (e) {
      throw new LlmUnavailable(`LLM request failed: ${e}`);
    }
    if (!res.ok) {
      const text = await res.text();
      // Groq reports a generation that missed the schema as a 400.
      if (res.status === 400 && text.includes("json_validate_failed")) continue;
      throw new LlmUnavailable(`LLM returned ${res.status}: ${text.slice(0, 200)}`);
    }
    try {
      const body = await res.json();
      return schema.parse(JSON.parse(body.choices[0].message.content));
    } catch {
      continue;
    }
  }
  throw new LlmBadOutput("LLM output did not match the schema");
}
