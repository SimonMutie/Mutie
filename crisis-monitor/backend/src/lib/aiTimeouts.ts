/** The wait for a long piece of writing (a scenario study, a report): about 25 ms per token it may write, from 90 s up
 *  to 280 s. The browser and the Worker both wait; a study of 16,000 tokens can take three to four minutes to write,
 *  far past the 45 s an article or an assessment gets (lib/llm.ts). Kept apart from llm.ts so tests that stand in for
 *  the model still have it. */
export const longWriteTimeout = (maxTokens: number) => Math.max(90_000, Math.min(280_000, maxTokens * 25));
