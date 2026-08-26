import { JiraRequirementArtifact } from '../artifacts/schemas/JiraRequirementArtifact';
import { JiraConnector } from '../connectors/JiraConnector';
import { AgentRunContext } from '../models/AgentRunContext';
import { createPlatformError, PlatformError } from '../policies/PlatformError';
import { AgentExecutionResult } from './AgentExecutionResult';
import { BaseAgent } from './BaseAgent';

/**
 * AI Agent responsible for retrieving raw Jira requirements and producing a JiraRequirementArtifact (ART-001).
 *
 * Implements BaseAgent<undefined, JiraRequirementArtifact>.
 */
export class JiraExtractorAgent implements BaseAgent<undefined, JiraRequirementArtifact> {
  readonly agentId = 'jira-extractor-agent';
  private readonly connector: JiraConnector;

  constructor(connector?: JiraConnector) {
    this.connector = connector || new JiraConnector();
  }

  /**
   * Executes requirement retrieval from Jira REST API and outputs JiraRequirementArtifact (ART-001).
   */
  async run(context: AgentRunContext): Promise<AgentExecutionResult<JiraRequirementArtifact>> {
    const startTime = Date.now();

    if (!context || !context.targetIssue || !context.targetIssue.trim()) {
      return {
        status: 'FAILED',
        error: createPlatformError(
          'INVALID_TARGET_ISSUE',
          'VALIDATION',
          'AgentRunContext targetIssue must be a non-empty string',
          { retryable: false }
        ),
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }

    try {
      const artifact = await this.connector.fetchRequirement(context, context.targetIssue);

      return {
        status: 'SUCCESS',
        outputArtifact: artifact,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    } catch (err: unknown) {
      const platformErr = (err as PlatformError).kind
        ? (err as PlatformError)
        : createPlatformError(
            'JIRA_EXTRACTION_FAILED',
            'CONNECTOR',
            `Failed to extract Jira requirement for issue "${context.targetIssue}": ${err instanceof Error ? err.message : String(err)}`,
            { retryable: false }
          );

      return {
        status: 'FAILED',
        error: platformErr,
        executedAt: new Date().toISOString(),
        executionTimeMs: Date.now() - startTime,
      };
    }
  }
}
