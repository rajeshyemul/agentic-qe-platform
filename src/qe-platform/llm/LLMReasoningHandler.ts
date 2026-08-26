export interface LLMReasoningHandler {
  generateStructuredOutput<T>(
    instructions: string,
    input: unknown,
    tools?: unknown[]
  ): Promise<T>;
}
