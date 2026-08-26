import * as https from 'https';
import * as http from 'http';
import { URL } from 'url';
import { JiraRequirementArtifact } from '../artifacts/schemas/JiraRequirementArtifact';
import { AgentRunContext } from '../models/AgentRunContext';
import { createPlatformError, PlatformError } from '../policies/PlatformError';
import { JiraRequirementMapper, RawJiraIssue } from './JiraRequirementMapper';

export interface JiraConnectorConfig {
  baseUrl?: string;
  email?: string;
  apiToken?: string;
}

export type CustomFetchHandler = (
  url: string,
  headers: Record<string, string>,
  method?: string,
  body?: string
) => Promise<{ statusCode: number; data: string }>;

/**
 * Connector client for interacting with Atlassian Jira REST API v3 to retrieve requirements
 * and post execution evidence/status updates to Product Jira issues.
 */
export class JiraConnector {
  private readonly baseUrl: string;
  private readonly email: string;
  private readonly apiToken: string;
  private readonly customFetcher?: CustomFetchHandler;

  constructor(config?: JiraConnectorConfig, customFetcher?: CustomFetchHandler) {
    this.baseUrl = (config?.baseUrl !== undefined ? config.baseUrl : (process.env.JIRA_BASE_URL || process.env.JIRA_HOST || '')).replace(/\/+$/, '');
    this.email = config?.email !== undefined ? config.email : (process.env.JIRA_EMAIL || '');
    this.apiToken = config?.apiToken !== undefined ? config.apiToken : (process.env.JIRA_API_TOKEN || '');
    this.customFetcher = customFetcher;
  }

  /**
   * Fetch a Jira issue requirement by key and convert it into an immutable JiraRequirementArtifact.
   */
  async fetchRequirement(
    context: AgentRunContext,
    issueKey: string
  ): Promise<JiraRequirementArtifact> {
    if (!issueKey || !issueKey.trim()) {
      throw createPlatformError(
        'INVALID_ISSUE_KEY',
        'VALIDATION',
        'Parameter issueKey must be a non-empty string',
        { retryable: false }
      );
    }

    this.ensureConfigured();

    const endpointUrl = `${this.baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey.trim())}`;
    const authHeader = this.getAuthHeader();

    try {
      const { statusCode, data } = this.customFetcher
        ? await this.customFetcher(endpointUrl, {
            Authorization: authHeader,
            Accept: 'application/json',
          }, 'GET')
        : await this.httpSend('GET', endpointUrl, {
            Authorization: authHeader,
            Accept: 'application/json',
          });

      this.handleHttpErrors(statusCode, issueKey);

      let rawIssue: RawJiraIssue;
      try {
        rawIssue = JSON.parse(data) as RawJiraIssue;
      } catch (err) {
        throw createPlatformError(
          'JIRA_PARSE_ERROR',
          'CONNECTOR',
          `Failed to parse JSON response from Jira API for issue ${issueKey}`,
          { retryable: false, cause: String(err) }
        );
      }

      try {
        return JiraRequirementMapper.mapJiraIssueToArtifact(context, rawIssue);
      } catch (err) {
        throw createPlatformError(
          'JIRA_MAPPING_ERROR',
          'CONNECTOR',
          `Failed to map raw Jira issue JSON into JiraRequirementArtifact: ${(err as Error).message}`,
          { retryable: false, cause: String(err) }
        );
      }
    } catch (err) {
      if ((err as PlatformError).kind) {
        throw err;
      }

      throw createPlatformError(
        'JIRA_NETWORK_ERROR',
        'CONNECTOR',
        `Network error communicating with Jira API: ${(err as Error).message}`,
        { retryable: true, cause: String(err) }
      );
    }
  }

  /**
   * Post an ADF-formatted comment to a Jira issue containing execution notes or test evidence.
   */
  async postComment(issueKey: string, commentText: string): Promise<{ commentId: string }> {
    if (!issueKey || !issueKey.trim()) {
      throw createPlatformError(
        'INVALID_ISSUE_KEY',
        'VALIDATION',
        'Parameter issueKey must be a non-empty string',
        { retryable: false }
      );
    }

    if (!commentText || !commentText.trim()) {
      throw createPlatformError(
        'INVALID_COMMENT',
        'VALIDATION',
        'Parameter commentText must be a non-empty string',
        { retryable: false }
      );
    }

    this.ensureConfigured();

    const endpointUrl = `${this.baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey.trim())}/comment`;
    const authHeader = this.getAuthHeader();
    const commentBodyDoc = this.buildADFCommentDoc(commentText);
    const postData = JSON.stringify({ body: commentBodyDoc });

    try {
      const { statusCode, data } = this.customFetcher
        ? await this.customFetcher(
            endpointUrl,
            {
              Authorization: authHeader,
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            'POST',
            postData
          )
        : await this.httpSend(
            'POST',
            endpointUrl,
            {
              Authorization: authHeader,
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            postData
          );

      this.handleHttpErrors(statusCode, issueKey);

      let resJson: { id?: string };
      try {
        resJson = JSON.parse(data);
      } catch {
        resJson = {};
      }

      return { commentId: resJson.id || '' };
    } catch (err) {
      if ((err as PlatformError).kind) {
        throw err;
      }
      throw createPlatformError(
        'JIRA_NETWORK_ERROR',
        'CONNECTOR',
        `Network error posting comment to Jira issue ${issueKey}: ${(err as Error).message}`,
        { retryable: true, cause: String(err) }
      );
    }
  }

  /**
   * Transition a Jira issue to a target workflow status by matching transition name (e.g. "In Progress", "Done").
   */
  async transitionIssue(issueKey: string, transitionName: string): Promise<void> {
    if (!issueKey || !issueKey.trim()) {
      throw createPlatformError(
        'INVALID_ISSUE_KEY',
        'VALIDATION',
        'Parameter issueKey must be a non-empty string',
        { retryable: false }
      );
    }

    if (!transitionName || !transitionName.trim()) {
      throw createPlatformError(
        'INVALID_TRANSITION_NAME',
        'VALIDATION',
        'Parameter transitionName must be a non-empty string',
        { retryable: false }
      );
    }

    this.ensureConfigured();

    const authHeader = this.getAuthHeader();

    // Step 1: GET available transitions for issue
    const getTransitionsUrl = `${this.baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey.trim())}/transitions`;

    try {
      const { statusCode, data } = this.customFetcher
        ? await this.customFetcher(
            getTransitionsUrl,
            {
              Authorization: authHeader,
              Accept: 'application/json',
            },
            'GET'
          )
        : await this.httpSend('GET', getTransitionsUrl, {
            Authorization: authHeader,
            Accept: 'application/json',
          });

      this.handleHttpErrors(statusCode, issueKey);

      let parsed: { transitions?: Array<{ id: string; name: string }> };
      try {
        parsed = JSON.parse(data);
      } catch {
        parsed = {};
      }

      const transitions = parsed.transitions || [];
      const match = transitions.find(
        (t) => t.name.toLowerCase().trim() === transitionName.toLowerCase().trim()
      );

      if (!match) {
        throw createPlatformError(
          'JIRA_TRANSITION_NOT_FOUND',
          'CONNECTOR',
          `Transition "${transitionName}" is not available for Jira issue ${issueKey}. Available: [${transitions.map((t) => t.name).join(', ')}]`,
          { retryable: false }
        );
      }

      // Step 2: POST transition execution
      const postData = JSON.stringify({ transition: { id: match.id } });

      const postRes = this.customFetcher
        ? await this.customFetcher(
            getTransitionsUrl,
            {
              Authorization: authHeader,
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            'POST',
            postData
          )
        : await this.httpSend(
            'POST',
            getTransitionsUrl,
            {
              Authorization: authHeader,
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            postData
          );

      this.handleHttpErrors(postRes.statusCode, issueKey);
    } catch (err) {
      if ((err as PlatformError).kind) {
        throw err;
      }
      throw createPlatformError(
        'JIRA_NETWORK_ERROR',
        'CONNECTOR',
        `Network error transitioning Jira issue ${issueKey}: ${(err as Error).message}`,
        { retryable: true, cause: String(err) }
      );
    }
  }

  /**
   * Post a comment and optionally transition a Jira issue status.
   */
  async updateIssueStatusAndComment(
    issueKey: string,
    commentText: string,
    transitionName?: string
  ): Promise<{ commentId?: string; transitioned: boolean }> {
    const commentResult = await this.postComment(issueKey, commentText);
    let transitioned = false;

    if (transitionName && transitionName.trim()) {
      await this.transitionIssue(issueKey, transitionName);
      transitioned = true;
    }

    return {
      commentId: commentResult.commentId,
      transitioned,
    };
  }

  /**
   * Build clean ADF document structure for Jira REST API v3 comments.
   */
  private buildADFCommentDoc(text: string): object {
    return {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: text.trim(),
            },
          ],
        },
      ],
    };
  }

  private ensureConfigured(): void {
    if (!this.baseUrl || !this.email || !this.apiToken) {
      throw createPlatformError(
        'MISSING_JIRA_CONFIG',
        'CONFIGURATION',
        'Jira configuration missing. Ensure JIRA_BASE_URL, JIRA_EMAIL, and JIRA_API_TOKEN environment variables are set.',
        { retryable: false }
      );
    }
  }

  private getAuthHeader(): string {
    return `Basic ${Buffer.from(`${this.email}:${this.apiToken}`).toString('base64')}`;
  }

  private handleHttpErrors(statusCode: number, issueKey: string): void {
    if (statusCode === 401 || statusCode === 403) {
      throw createPlatformError(
        'JIRA_AUTHENTICATION_FAILED',
        'CONNECTOR',
        `Jira API authentication failed (HTTP ${statusCode}). Verify JIRA_EMAIL and JIRA_API_TOKEN.`,
        { retryable: false }
      );
    }

    if (statusCode === 404) {
      throw createPlatformError(
        'JIRA_ISSUE_NOT_FOUND',
        'CONNECTOR',
        `Jira issue ${issueKey} was not found (HTTP 404).`,
        { retryable: false }
      );
    }

    if (statusCode >= 500) {
      throw createPlatformError(
        'JIRA_SERVER_ERROR',
        'CONNECTOR',
        `Jira API server error (HTTP ${statusCode}).`,
        { retryable: true }
      );
    }

    if (statusCode !== 200 && statusCode !== 201 && statusCode !== 204) {
      throw createPlatformError(
        'JIRA_API_ERROR',
        'CONNECTOR',
        `Jira API returned unexpected status code HTTP ${statusCode}`,
        { retryable: statusCode >= 500 }
      );
    }
  }

  /**
   * Internal HTTPS/HTTP request helper using standard Node modules.
   */
  private async httpSend(
    method: 'GET' | 'POST',
    targetUrl: string,
    headers: Record<string, string>,
    postData?: string
  ): Promise<{ statusCode: number; data: string }> {
    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(targetUrl);
      const isHttps = parsedUrl.protocol === 'https:';
      const transport = isHttps ? https : http;

      const req = transport.request(
        targetUrl,
        {
          method,
          headers,
        },
        (res) => {
          let responseBody = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            responseBody += chunk;
          });
          res.on('end', () => {
            resolve({
              statusCode: res.statusCode || 500,
              data: responseBody,
            });
          });
        }
      );

      req.on('error', (err) => {
        reject(err);
      });

      if (postData) {
        req.write(postData);
      }

      req.end();
    });
  }
}
