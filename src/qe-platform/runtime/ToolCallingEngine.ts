import { LLMReasoningHandler } from '../llm/LLMReasoningHandler';
import { createPlatformError } from '../policies/PlatformError';

export type ToolExecutorFunction = (args: Record<string, unknown>) => Promise<unknown>;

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
   * Executes structured LLM output generation with tool execution capability support.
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

    return llmHandler.generateStructuredOutput<T>(instructions, input, filteredToolDefs);
  }
}

