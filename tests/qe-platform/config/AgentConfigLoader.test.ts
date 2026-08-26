import { expect, test } from '@playwright/test';
import { AgentConfigLoader } from '../../../src/qe-platform';

test.describe('AgentConfigLoader Unit Tests', () => {
  test('should parse config/agents/jira_extractor.yaml accurately', () => {
    const config = AgentConfigLoader.loadFromFile('config/agents/jira_extractor.yaml');

    expect(config).toBeDefined();
    expect(config.agentId).toBe('jira-extractor-agent');
    expect(config.model).toBe('gpt-4o-mini');
    expect(config.tools).toContain('jira_get_issue');
  });

  test('should preserve explicit tools: [] empty array in requirement_analysis.yaml configuration', () => {
    const config = AgentConfigLoader.loadFromFile('config/agents/requirement_analysis.yaml');

    expect(config).toBeDefined();
    expect(config.agentId).toBe('requirement-analysis-agent');
    expect(config.tools).toEqual([]);
  });
});
