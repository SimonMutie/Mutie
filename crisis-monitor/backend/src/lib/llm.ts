import type { Env } from "../bindings";
import { dailyNeuronBudget, estimateNeurons, neuronsFor, reserveNeurons, settleNeurons } from "./aiBudget";
import { aiSettingsNow, anthropicKey, claudeEnabled, cloudflareEnabled, DEFAULT_CLAUDE_MODEL, FALLBACK_CLAUDE_MODEL, loadAiSettings, recordClaudeFailure, recordClaudeTokens, reserveClaudeCall } from "./aiSettings";

/**
 * One structured-output model call, with a provider fallback chain. Which providers are used is set by an admin
 * in Settings (lib/aiSettings.ts): automatic (Claude, then Cloudflare), Claude only, or Cloudflare only.
 *
 *   1. Anthropic Messages API, when a key is set (ANTHROPIC_API_KEY or the one saved in Settings) and today's Claude
 *      call limit is not reached. The response
 *      is forced through a tool call whose input_schema is the JSON schema
 *      the caller wants, so the result is always a parsed object, never
 *      free text to be scraped.
 *   2. Workers AI (this Worker's own AI binding — no key needed) with JSON
 *      mode, when the key is unset or the Anthropic call failed.
 *
 * Cost: the Anthropic route is paid for per call and is only ever used if
 * someone sets ANTHROPIC_API_KEY. The Workers AI route is held inside
 * Cloudflare's free daily allowance by lib/aiBudget.ts — each call reserves
 * its worst-case cost first and is not made if the day's budget would be
 * exceeded, so with no key set this file cannot produce a bill.
 *
 * Returns null only when every provider failed; the caller decides what a
 * failure means (the escalation pipeline leaves the article queued for a
 * retry rather than guessing).
 */

export const DEFAULT_ANTHROPIC_MODEL = DEFAULT_CLAUDE_MODEL;
export const WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const ANTHROPIC_TIMEOUT_MS = 45_000;
const WORKERS_AI_TIMEOUT_MS = 45_000;

export interface StructuredCall {
  system: string;
  user: string;
  /** JSON Schema (draft-07 subset) for the object to return. */
  schema: Record<string, unknown>;
  toolName: string;
  toolDescription: string;
  maxTokens: number;
  /** "coder" reads one article; "analyst" writes an incident assessment.
   *  Each can be pointed at a different model with the
   *  ESCALATION_CODER_MODEL / ESCALATION_ANALYST_MODEL vars. */
  role: "coder" | "analyst";
  /** What the call is for, so Claude's use can be told apart in Settings ("articles", "assessments", …). */
  feature?: string;
  /** How long to wait for the answer. Defaults to 45 s, enough for an article or an assessment; a long piece of
   *  writing (a scenario study, a report) asks for more with longWriteTimeout(), or it is cut off mid-answer. */
  timeoutMs?: number;
}

export { longWriteTimeout } from "./aiTimeouts";

export interface StructuredResult<T> {
  data: T;
  provider: "anthropic" | "workers-ai";
  model: string;
}

function anthropicModelsFor(env: Env, role: "coder" | "analyst"): string[] {
  const s = aiSettingsNow();
  const coder = env.ESCALATION_CODER_MODEL || s.coderModel || DEFAULT_ANTHROPIC_MODEL;
  const analyst = env.ESCALATION_ANALYST_MODEL || s.analystModel || coder;
  // If a configured model is refused (wrong ID, no access on this key), the next is tried — the coder model, then
  // Haiku 5.5, then the previous Haiku — before leaving Anthropic altogether. Only a refused model moves down the
  // list (see ModelRefused); any other error goes straight to the fallback provider.
  return [...new Set([...(role === "analyst" ? [analyst] : []), coder, DEFAULT_ANTHROPIC_MODEL, FALLBACK_CLAUDE_MODEL])];
}

/** Anthropic refused the model itself (unknown id, or not available to this key): worth trying the next model. */
class ModelRefused extends Error {}

/** Anthropic's own error message, from its JSON error body when there is one. */
function anthropicErrorText(status: number, body: string): string {
  try {
    const j = JSON.parse(body) as { error?: { type?: string; message?: string } };
    if (j.error?.message) return `HTTP ${status} ${j.error.type ?? ""}: ${j.error.message}`.replace(/ :/, ":");
  } catch {
    /* not JSON */
  }
  return `HTTP ${status}: ${body.slice(0, 240)}`;
}

async function callAnthropic<T>(env: Env, model: string, call: StructuredCall): Promise<T | null> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: AbortSignal.timeout(call.timeoutMs ?? ANTHROPIC_TIMEOUT_MS),
    headers: {
      "content-type": "application/json",
      "x-api-key": anthropicKey(env)!,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: call.maxTokens,
      // The system prompt (codebook + rules) is identical on every call, so it
      // is marked cacheable; where the model supports it, repeat calls within
      // the cache window are billed at the reduced cached-input rate.
      system: [{ type: "text", text: call.system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: call.user }],
      tools: [{ name: call.toolName, description: call.toolDescription, input_schema: call.schema }],
      tool_choice: { type: "tool", name: call.toolName },
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const text = anthropicErrorText(res.status, body);
    noteModelError(`anthropic ${model}`, text);
    // An error answer is not billed: it is taken off today's count and kept, with its reason, for Settings.
    await recordClaudeFailure(env, `${model}: ${text}`, true);
    if (res.status === 404 || (res.status === 400 && /model/i.test(body))) throw new ModelRefused(text);
    return null;
  }
  const data = (await res.json()) as { content?: Array<{ type?: string; name?: string; input?: unknown }>; stop_reason?: string; usage?: Parameters<typeof recordClaudeTokens>[1] };
  await recordClaudeTokens(env, data.usage, call.feature ?? call.role);
  const block = data.content?.find((b) => b.type === "tool_use" && b.name === call.toolName);
  if (!block?.input || typeof block.input !== "object") {
    console.error(`[llm] Anthropic ${model} returned no tool_use block (stop_reason=${data.stop_reason})`);
    return null;
  }
  return block.input as T;
}

/** Pulls the first balanced JSON object out of a text response — Workers AI
 *  models sometimes wrap JSON in prose or code fences even in JSON mode. */
export function extractJsonObject(text: string): unknown | null {
  const start = text.indexOf("{");
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** The most recent provider failure, kept so the pipeline can record WHY no
 *  coding was produced (see escalationIncidents.ts's last_run state) —
 *  otherwise a failing model is only visible in the Worker's logs. */
let lastModelError: { at: string; provider: string; message: string } | null = null;
function noteModelError(provider: string, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  lastModelError = { at: new Date().toISOString(), provider, message: message.slice(0, 300) };
  console.error(`[llm] ${provider} failed: ${message.slice(0, 300)}`);
}
export function getLastModelError(): { at: string; provider: string; message: string } | null {
  return lastModelError;
}

interface WorkersAiResult {
  response?: unknown;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

async function runWorkersAi(env: Env, input: Record<string, unknown>, timeoutMs = WORKERS_AI_TIMEOUT_MS): Promise<WorkersAiResult> {
  const run = env.AI.run as unknown as (model: string, input: unknown) => Promise<unknown>;
  const result = await Promise.race([
    run(WORKERS_AI_MODEL, input),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(WORKERS_AI_TIMEOUT_MESSAGE)), timeoutMs)),
  ]);
  return (result ?? {}) as WorkersAiResult;
}
const WORKERS_AI_TIMEOUT_MESSAGE = "workers-ai timeout";

function parseWorkersAiResponse<T>(response: unknown): T | null {
  if (response && typeof response === "object") return response as T;
  if (typeof response === "string") return extractJsonObject(response) as T | null;
  return null;
}

/** The coder (one call per article, many a day) may use at most this share
 *  of the day's budget; the rest is kept for the analyst, which writes the
 *  assessment of each flagged incident and runs far less often. Without
 *  the split, article reading would spend everything and incidents would
 *  be left with only their fallback summary. */
export const CODER_BUDGET_SHARE = 0.85;

export const CLAUDE_LIMIT_REACHED = "today's Claude call limit is reached; it resets at 00:00 UTC";

export const AI_BUDGET_REACHED = "today's free AI allowance is used up; reading resumes when it resets at 00:00 UTC";

/** One budgeted Workers AI call. Returns the parsed object, or null with
 *  the reason noted. `outOfBudget` is set when the call was not made
 *  because the day's allowance would have been exceeded. */
async function budgetedWorkersAiCall<T>(env: Env, call: StructuredCall, label: string, input: Record<string, unknown>, inputChars: number): Promise<{ data: T | null; outOfBudget: boolean }> {
  const limit = dailyNeuronBudget(env) * (call.role === "coder" ? CODER_BUDGET_SHARE : 1);
  const reserved = estimateNeurons(WORKERS_AI_MODEL, inputChars, call.maxTokens);
  if (!(await reserveNeurons(env, reserved, limit))) {
    noteModelError("workers-ai", AI_BUDGET_REACHED);
    return { data: null, outOfBudget: true };
  }
  try {
    const result = await runWorkersAi(env, input, call.timeoutMs);
    // Charge what was really used: the model's own token counts when it
    // reports them, otherwise an estimate from the length of the reply.
    const replyChars = typeof result.response === "string" ? result.response.length : JSON.stringify(result.response ?? "").length;
    const used =
      result.usage?.prompt_tokens != null && result.usage?.completion_tokens != null
        ? neuronsFor(WORKERS_AI_MODEL, result.usage.prompt_tokens, result.usage.completion_tokens)
        : estimateNeurons(WORKERS_AI_MODEL, inputChars, Math.min(call.maxTokens, Math.ceil(replyChars / 3)));
    await settleNeurons(env, reserved, used);
    const data = parseWorkersAiResponse<T>(result.response);
    if (!data) noteModelError(label, "response was empty or not valid JSON");
    return { data, outOfBudget: false };
  } catch (err) {
    // A call that was refused never ran, so its reservation is handed back.
    // One that timed out may still have run (and been counted by
    // Cloudflare), so its reservation is kept.
    const timedOut = err instanceof Error && err.message === WORKERS_AI_TIMEOUT_MESSAGE;
    if (!timedOut) await settleNeurons(env, reserved, 0);
    noteModelError(label, err);
    return { data: null, outOfBudget: false };
  }
}

/** Two attempts. The first asks for schema-constrained JSON; if the model or
 *  the platform rejects that (not every schema feature is supported in JSON
 *  mode) or returns something unparsable, the second asks in plain text with
 *  the schema spelled out in the prompt, and the JSON is extracted from the
 *  reply. Either way the result still goes through the caller's own
 *  verification, so a loosely-shaped reply cannot introduce anything
 *  unchecked. Both attempts are budgeted (see budgetedWorkersAiCall). */
async function callWorkersAi<T>(env: Env, call: StructuredCall): Promise<T | null> {
  const messages = [
    { role: "system", content: `${call.system}\n\nRespond with a single JSON object that matches this JSON Schema exactly, and nothing else — no prose, no code fences:\n${JSON.stringify(call.schema)}` },
    { role: "user", content: call.user },
  ];
  const inputChars = messages[0].content.length + messages[1].content.length;
  const first = await budgetedWorkersAiCall<T>(env, call, "workers-ai (json mode)", { messages, response_format: { type: "json_schema", json_schema: call.schema }, max_tokens: call.maxTokens, temperature: 0.1 }, inputChars);
  if (first.data || first.outOfBudget) return first.data;
  const second = await budgetedWorkersAiCall<T>(env, call, "workers-ai (plain)", { messages, max_tokens: call.maxTokens, temperature: 0.1 }, inputChars);
  return second.data;
}

export async function callStructured<T>(env: Env, call: StructuredCall): Promise<StructuredResult<T> | null> {
  await loadAiSettings(env);
  if (claudeEnabled(env)) {
    for (const model of anthropicModelsFor(env, call.role)) {
      // Each attempt counts against today's Claude limit; at the limit, Claude is skipped for the rest of the day.
      if (!(await reserveClaudeCall(env))) {
        noteModelError("anthropic", CLAUDE_LIMIT_REACHED);
        break;
      }
      try {
        const data = await callAnthropic<T>(env, model, call);
        if (data) return { data, provider: "anthropic", model };
        break;
      } catch (err) {
        if (err instanceof ModelRefused) continue;
        noteModelError(`anthropic ${model}`, err);
        // A timeout may have run (and been billed), so it stays counted; a connection that failed outright did not.
        const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
        await recordClaudeFailure(env, `${model}: ${err instanceof Error ? err.message : String(err)}`, !timedOut);
        break;
      }
    }
  }
  if (!cloudflareEnabled()) return null;
  const data = await callWorkersAi<T>(env, call);
  if (data) return { data, provider: "workers-ai", model: WORKERS_AI_MODEL };
  return null;
}

/** Which provider the pipeline will use right now — surfaced by the status
 *  endpoint so "why do summaries read weakly" has a visible answer. */
export function describeProvider(env: Env): { provider: "anthropic" | "workers-ai"; coderModel: string; analystModel: string } {
  if (claudeEnabled(env)) {
    return { provider: "anthropic", coderModel: anthropicModelsFor(env, "coder")[0], analystModel: anthropicModelsFor(env, "analyst")[0] };
  }
  return { provider: "workers-ai", coderModel: WORKERS_AI_MODEL, analystModel: WORKERS_AI_MODEL };
}
