// Shared OpenAI Responses API settings (no route: this module has no onRequest exports).
// gpt-4.1-mini shuts down on 14 Jan 2027; the default is now gpt-6-luna, a reasoning model.
export const DEFAULT_MODEL = "gpt-6-luna";
const EFFORTS = ["none", "low", "medium", "high"];

export const isReasoningModel = model => /^(gpt-5|gpt-6|o\d)/i.test(String(model || ""));

// Builds model-dependent fields. Reasoning models count reasoning tokens inside max_output_tokens,
// so the budget is raised and the effort kept low to stay fast and cheap.
//   role: "chat" (Sophie, latency matters) or "writer" (quotes, manager plans)
export function modelFields(env, { model, role = "chat", maxOutput = 400, cacheKey } = {}) {
  const m = model || DEFAULT_MODEL;
  const fields = { model: m, store: false, max_output_tokens: maxOutput };
  if (isReasoningModel(m)) {
    const wanted = String(env.AI_REASONING_EFFORT || "").toLowerCase();
    const effort = EFFORTS.includes(wanted) ? wanted : role === "chat" ? "none" : "low";
    fields.reasoning = { effort };
    fields.max_output_tokens = maxOutput + (effort === "none" ? 0 : 1500);
  }
  // Same key for requests that share the long fixed instructions, so they hit the prompt cache.
  if (cacheKey) fields.prompt_cache_key = cacheKey;
  return fields;
}

// Text of a Responses API result; null when the model stopped early (e.g. out of tokens).
export function outputText(data) {
  if (!data || (data.status && data.status !== "completed")) return null;
  return (data.output || []).flatMap(x => x.content || []).filter(x => x.type === "output_text").map(x => x.text).join("\n").trim();
}
