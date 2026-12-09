import type { LlmProvider, SttProvider } from "./types";
import { StubLlm, StubStt } from "./stub";
import { OpenAiLlm, OpenAiStt } from "./openai";
import { BedrockLlm, TranscribeStt } from "./bedrock";

/** AI_PROVIDER: stub（開発・テスト）| openai | bedrock（Amazon Nova + Amazon Transcribe、IAMロール認証） */
export function providers(): { llm: LlmProvider; stt: SttProvider } {
  switch (process.env.AI_PROVIDER) {
    case "openai": return { llm: new OpenAiLlm(), stt: new OpenAiStt() };
    case "bedrock": return { llm: new BedrockLlm(), stt: new TranscribeStt() };
    default: return { llm: new StubLlm(), stt: new StubStt() };
  }
}
export * from "./types";
