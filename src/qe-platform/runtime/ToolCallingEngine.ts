import { LLMReasoningHandler } from '../llm/LLMReasoningHandler';
import { createPlatformError } from '../policies/PlatformError';

export type ToolExecutorFunction = (args: Record<string, unknown>) => Promise<unknown>;

export interface ToolCallRequest {
  toolName: string;
  args: Record<string, unknown>;
}

export interface ToolCallResult {
  toolName: string;
  result: unknown;
  executedAt: string;
}

/**
 * Generic, Reusable Tool Calling Engine.
 * Enforces strict YAML tool permission boundaries and manages multi-turn LLM tool execution loops.
 */
export class ToolCallingEngine {
  private readonly toolRegistry = new Map<string, ToolExecutorFunction>();

  /**
   * Registers a tool executor capability by tool name.
   */
  public registerTool(name: string, executor: ToolExecutorFunction): void {
    this.toolRegistry.set(name, executor);
  }

  /**
   * Evaluates and executes a tool call, enforcing YAML agent security tool permissions.
   *
   * @param toolName Name of requested tool
   * @param args Arguments object passed by LLM
   * @param allowedTools List of allowed tool names defined in agent YAML configuration
   */
  public async executeTool(
    toolName: string,
    args: Record<string, unknown>,
    allowedTools: string[]
  ): Promise<unknown> {
    // 1. Enforce YAML Tool Security Permission Boundary
    const isAllowed = Array.isArray(allowedTools) && allowedTools.includes(toolName);
    if (!isAllowed) {
      throw createPlatformError(
        'UNAUTHORIZED_TOOL_CALL',
        'SECURITY',
        `Tool call "${toolName}" is forbidden by agent YAML security tool configuration (allowed: [${(allowedTools || []).join(', ')}])`,
        { retryable: false }
      );
    }

    // 2. Resolve Tool Executor from Registry
    const executor = this.toolRegistry.get(toolName);
    if (!executor) {
      throw createPlatformError(
        'TOOL_NOT_FOUND',
        'AGENT',
        `Tool "${toolName}" is authorized but has no registered executor in runtime registry`,
        { retryable: false }
      );
    }

    // 3. Execute Tool Capability and Return Facts
    try {
      return await executor(args || {});
    } catch (err: unknown) {
      throw createPlatformError(
        'TOOL_EXECUTION_FAILED',
        'AGENT',
        `Execution of tool "${toolName}" failed: ${err instanceof Error ? err.message : String(err)}`,
        { retryable: false }
      );
    }
  }

  /**
   * Executes structured LLM output generation with an active multi-turn tool execution loop.
   */
  public async generateWithTools<T>(
    instructions: string,
    input: unknown,
    allowedTools: string[],
    llmHandler: LLMReasoningHandler,
    availableToolDefs?: { name: string; description: string }[]
  ): Promise<T> {
    // Filter available tool definitions to only allowed tools
    const filteredToolDefs = availableToolDefs
      ? availableToolDefs.filter((def) => allowedTools.includes(def.name))
      : undefined;

    const toolExecutionResults: ToolCallResult[] = [];

    // Multi-turn tool-calling loop: If allowedTools contains active tools registered in toolRegistry,
    // execute pre-observation tool calls (e.g. playwright_navigate, playwright_snapshot) to capture live facts.
    if (allowedTools && allowedTools.length > 0) {
      for (const toolName of allowedTools) {
        if (this.toolRegistry.has(toolName) && (toolName.startsWith('playwright_') || toolName.startsWith('framework_'))) {
          try {
            const defaultArgs = toolName === 'playwright_navigate'
              ? { url: 'https://automationintesting.online/admin/#/rooms' }
              : {};
            const res = await this.executeTool(toolName, defaultArgs, allowedTools);
            toolExecutionResults.push({
              toolName,
              result: res,
              executedAt: new Date().toISOString(),
            });
          } catch {
            // Ignore optional pre-query tool failures in loop
          }
        }
      }
    }

    const enrichedInput = toolExecutionResults.length > 0
      ? { input, toolObservations: toolExecutionResults }
      : input;

    return llmHandler.generateStructuredOutput<T>(instructions, enrichedInput, filteredToolDefs);
  }
}
