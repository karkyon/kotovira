import type { LlmProvider, SttProvider } from "./types";
import { StubLlm, StubStt } from "./stub";
import { OpenAiLlm, OpenAiStt } from "./openai";

export function providers(): { llm: LlmProvider; stt: SttProvider } {
  if (process.env.AI_PROVIDER === "openai") return { llm: new OpenAiLlm(), stt: new OpenAiStt() };
  return { llm: new StubLlm(), stt: new StubStt() };
}
export * from "./types";
