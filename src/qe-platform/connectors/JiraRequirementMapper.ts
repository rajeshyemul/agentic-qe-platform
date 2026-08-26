import { createArtifact } from '../artifacts/BaseArtifact';
import { JiraRequirementArtifact, JiraRequirementPayload } from '../artifacts/schemas/JiraRequirementArtifact';
import { AgentRunContext } from '../models/AgentRunContext';

/**
 * Raw structure of an ADF node from Atlassian REST v3 API responses.
 */
export interface ADFNode {
  type?: string;
  version?: number | string;
  text?: string;
  content?: ADFNode[];
  attrs?: Record<string, unknown>;
}

/**
 * Raw structure of a Jira REST API v3 issue response.
 */
export interface RawJiraIssue {
  key?: string;
  fields?: {
    summary?: string;
    description?: ADFNode | string | null;
    priority?: {
      name?: string;
    } | null;
    labels?: string[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

/**
 * Mapper responsible for translating raw Jira REST API v3 issue JSON and Atlassian Document Format (ADF)
 * nodes into clean, strongly typed JiraRequirementPayload and JiraRequirementArtifact instances.
 */
export class JiraRequirementMapper {
  /**
   * Extract plain text from an ADF document node or handle string fallback.
   */
  static parseADFToText(adfNode: ADFNode | string | null | undefined): string {
    if (!adfNode) {
      return '';
    }

    if (typeof adfNode === 'string') {
      return adfNode.trim();
    }

    const lines: string[] = [];

    function traverse(node: ADFNode): void {
      if (node.type === 'text' && node.text) {
        lines.push(node.text);
      } else if (node.content && Array.isArray(node.content)) {
        node.content.forEach(traverse);
      }
    }

    traverse(adfNode);
    return lines.join(' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * Extract acceptance criteria strings from bullet lists or paragraphs within an ADF node.
   */
  static extractAcceptanceCriteriaFromADF(adfNode: ADFNode | string | null | undefined): string[] {
    if (!adfNode) {
      return [];
    }

    if (typeof adfNode === 'string') {
      // Simple regex fallback for string descriptions containing AC patterns
      const acMatches = adfNode.match(/AC\d+:\s*.*?(?=(?:AC\d+:|$))/gi);
      return acMatches ? acMatches.map((m) => m.trim()) : [];
    }

    const criteria: string[] = [];

    function processListItem(node: ADFNode): string {
      const textParts: string[] = [];
      function collectText(n: ADFNode): void {
        if (n.type === 'text' && n.text) {
          textParts.push(n.text);
        } else if (n.content && Array.isArray(n.content)) {
          n.content.forEach(collectText);
        }
      }
      collectText(node);
      return textParts.join(' ').replace(/\s+/g, ' ').trim();
    }

    function traverse(node: ADFNode): void {
      if (node.type === 'bulletList' && node.content && Array.isArray(node.content)) {
        node.content.forEach((itemNode) => {
          if (itemNode.type === 'listItem') {
            const itemText = processListItem(itemNode);
            if (itemText) {
              criteria.push(itemText);
            }
          }
        });
      } else if (node.content && Array.isArray(node.content)) {
        node.content.forEach(traverse);
      }
    }

    traverse(adfNode);

    // If criteria items were extracted via bullet lists, return them
    if (criteria.length > 0) {
      return criteria;
    }

    // Fallback: If no bullet list found, search all text for AC1, AC2 patterns
    const fullText = JiraRequirementMapper.parseADFToText(adfNode);
    const acMatches = fullText.match(/AC\d+:\s*.*?(?=(?:AC\d+:|$))/gi);
    return acMatches ? acMatches.map((m) => m.trim()) : [];
  }

  /**
   * Translate a raw Jira issue JSON object into a strongly typed JiraRequirementPayload.
   */
  static mapJiraIssueToPayload(rawIssue: RawJiraIssue): JiraRequirementPayload {
    if (!rawIssue || typeof rawIssue !== 'object') {
      throw new Error('Invalid Jira issue response: rawIssue must be a valid object');
    }

    const issueKey = rawIssue.key || '';
    if (!issueKey) {
      throw new Error('Invalid Jira issue response: missing issue key');
    }

    const fields = rawIssue.fields || {};
    const summary = fields.summary || '';
    const description = JiraRequirementMapper.parseADFToText(fields.description);
    const acceptanceCriteria = JiraRequirementMapper.extractAcceptanceCriteriaFromADF(fields.description);
    const priority = fields.priority?.name || 'Medium';
    const labels = Array.isArray(fields.labels) ? fields.labels : [];

    return {
      issueKey,
      summary,
      description,
      acceptanceCriteria,
      priority,
      labels,
    };
  }

  /**
   * Translate a raw Jira issue JSON object into an immutable JiraRequirementArtifact bound to AgentRunContext.
   */
  static mapJiraIssueToArtifact(
    context: AgentRunContext,
    rawIssue: RawJiraIssue
  ): JiraRequirementArtifact {
    const payload = JiraRequirementMapper.mapJiraIssueToPayload(rawIssue);

    return createArtifact<JiraRequirementPayload>({
      context,
      artifactType: 'jira-requirement',
      payload,
    });
  }
}
