import { JiraConnector } from '../connectors/JiraConnector';
import { AgentRunContext } from '../models/AgentRunContext';

export interface McpToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
}

export class JiraMcpTool {
  private readonly connector: JiraConnector;

  constructor(connector?: JiraConnector) {
    this.connector = connector || new JiraConnector();
  }

  public getToolDefinition(): McpToolDefinition {
    return {
      name: 'jira_get_issue',
      description: 'Fetch details, acceptance criteria, summary, and metadata for a Jira issue by its key (e.g. APP-3).',
      parameters: {
        type: 'object',
        properties: {
          issueKey: {
            type: 'string',
            description: 'The target Jira issue key (e.g. APP-3)',
          },
        },
        required: ['issueKey'],
      },
    };
  }

  public async execute(context: AgentRunContext, issueKey: string): Promise<unknown> {
    const artifact = await this.connector.fetchRequirement(context, issueKey);
    return {
      issueKey: artifact.payload.issueKey,
      summary: artifact.payload.summary,
      description: artifact.payload.description,
      acceptanceCriteria: artifact.payload.acceptanceCriteria,
      priority: artifact.payload.priority,
      labels: artifact.payload.labels,
      artifactId: artifact.metadata.artifactId,
    };
  }
}
