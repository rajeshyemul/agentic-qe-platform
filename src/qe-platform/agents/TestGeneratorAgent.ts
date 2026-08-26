import { ApprovalArtifact } from '../artifacts/schemas/ApprovalArtifact';
import { CodeGenerationArtifact } from '../artifacts/schemas/CodeGenerationArtifact';
import { LLMReasoningHandler } from '../llm/LLMReasoningHandler';
import { AgentRunContext } from '../models/AgentRunContext';
import { AgentRuntime } from '../runtime/AgentRuntime';
import { AgentExecutionResult } from './AgentExecutionResult';
import { BaseAgent } from './BaseAgent';

/**
 * Framework-Aware Test Generator Agent.
 * Converts human-authorized scenarios (from an ApprovalArtifact) into structured Playwright
 * code generation proposals.
 *
 * Implements BaseAgent<ApprovalArtifact, CodeGenerationArtifact>.
 */
export class TestGeneratorAgent
  implements BaseAgent<ApprovalArtifact, CodeGenerationArtifact>
{
  public readonly agentId = 'test-generator-agent';
  private readonly runtime: AgentRuntime;

  constructor(
    runtimeOrLlm?: AgentRuntime | LLMReasoningHandler,
    configPath = 'config/agents/test_generator.yaml'
  ) {
    if (runtimeOrLlm && 'executeTestGenerator' in runtimeOrLlm) {
      this.runtime = runtimeOrLlm as AgentRuntime;
    } else {
      this.runtime = new AgentRuntime(configPath, runtimeOrLlm as LLMReasoningHandler);
    }
  }

  /**
   * Executes code generation proposal logic bound to context and human-authorized ApprovalArtifact.
   *
   * @param context Active AgentRunContext
   * @param inputArtifact Human QA ApprovalArtifact (ART-004)
   */
  async run(
    context: AgentRunContext,
    inputArtifact?: ApprovalArtifact
  ): Promise<AgentExecutionResult<CodeGenerationArtifact>> {
    return this.runtime.executeTestGenerator(context, inputArtifact);
  }
}
