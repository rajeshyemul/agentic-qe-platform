import { BaseArtifact } from '../artifacts/BaseArtifact';
import { AgentRunContext } from '../models/AgentRunContext';
import { AgentExecutionResult } from './AgentExecutionResult';

/**
 * Standard interface contract enforcing execution lifecycle across all Agentic QE agents.
 *
 * @template TInputArtifact Optional input artifact shape consumed by this agent (or undefined if un-triggered)
 * @template TOutputArtifact Strongly typed output artifact shape produced by this agent
 */
export interface BaseAgent<
  TInputArtifact extends BaseArtifact | undefined = BaseArtifact | undefined,
  TOutputArtifact extends BaseArtifact = BaseArtifact
> {
  /** Unique agent identifier (e.g., test-case-agent, code-gen-agent, execution-agent) */
  readonly agentId: string;

  /**
   * Executes the agent's core responsibility asynchronously.
   *
   * @param context Execution run identity & environment anchors (AgentRunContext)
   * @param inputArtifact Optional artifact produced by a preceding stage
   * @returns Promise resolving to standardized AgentExecutionResult containing the output artifact or error details
   */
  run(
    context: AgentRunContext,
    inputArtifact?: TInputArtifact
  ): Promise<AgentExecutionResult<TOutputArtifact>>;
}
