import * as fs from 'fs';
import * as path from 'path';
import { createPlatformError } from '../policies/PlatformError';
import { AgentDefinition } from './AgentConfig';

export class AgentConfigLoader {
  /**
   * Loads an AgentDefinition from a YAML or JSON configuration file.
   */
  public static loadFromFile(filePath: string): AgentDefinition {
    const absolutePath = path.isAbsolute(filePath)
      ? filePath
      : path.join(process.cwd(), filePath);

    if (!fs.existsSync(absolutePath)) {
      throw createPlatformError(
        'CONFIG_NOT_FOUND',
        'CONFIGURATION',
        `Agent configuration file not found at path: ${absolutePath}`,
        { retryable: false }
      );
    }

    const fileContent = fs.readFileSync(absolutePath, 'utf8');

    if (absolutePath.endsWith('.json')) {
      try {
        const parsed = JSON.parse(fileContent) as AgentDefinition;
        this.validateAgentDefinition(parsed, absolutePath);
        return parsed;
      } catch (err: unknown) {
        if (err && typeof err === 'object' && 'code' in err && 'kind' in err) throw err;
        throw createPlatformError(
          'INVALID_CONFIG_JSON',
          'CONFIGURATION',
          `Failed to parse JSON agent configuration at ${absolutePath}: ${err instanceof Error ? err.message : String(err)}`,
          { retryable: false }
        );
      }
    }

    // Basic zero-dependency YAML parser for agent definitions
    const definition = this.parseSimpleYaml(fileContent);
    this.validateAgentDefinition(definition, absolutePath);
    return definition;
  }

  private static parseSimpleYaml(content: string): AgentDefinition {
    const lines = content.split('\n');
    let agentId = '';
    let name = '';
    let model = 'gpt-4o-mini';
    let temperature = 0.1;
    const tools: string[] = [];
    const instructionsLines: string[] = [];

    let inInstructions = false;
    let inTools = false;

    let toolsSpecified = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      if (inInstructions) {
        if (line.match(/^[\w-]+:/)) {
          inInstructions = false;
        } else {
          instructionsLines.push(line);
          continue;
        }
      }

      if (inTools) {
        if (line.trim().startsWith('-')) {
          const tool = line.trim().substring(1).trim().replace(/^['"]|['"]$/g, '');
          if (tool) tools.push(tool);
          continue;
        } else if (line.match(/^[\w-]+:/)) {
          inTools = false;
        }
      }

      const matchKey = line.match(/^([\w-]+):\s*(.*)$/);
      if (matchKey) {
        const key = matchKey[1].trim();
        const value = matchKey[2].trim().replace(/^['"]|['"]$/g, '');

        if (key === 'agentId') agentId = value;
        else if (key === 'name') name = value;
        else if (key === 'model') model = value;
        else if (key === 'temperature') temperature = parseFloat(value) || 0.1;
        else if (key === 'tools') {
          toolsSpecified = true;
          if (value.startsWith('[') && value.endsWith(']')) {
            const inner = value.substring(1, value.length - 1).trim();
            if (inner.length > 0) {
              const items = inner.split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, ''));
              tools.push(...items);
            }
          } else {
            inTools = true;
          }
        } else if (key === 'instructions') {
          if (value === '|' || value === '>') {
            inInstructions = true;
          } else {
            instructionsLines.push(value);
          }
        }
      }
    }

    return {
      agentId: agentId || 'jira-extractor-agent',
      name: name || 'Jira Requirement Extractor Agent',
      model,
      temperature,
      tools: toolsSpecified ? tools : ['jira_get_issue'],
      instructions: instructionsLines.join('\n').trim(),
    };
  }

  private static validateAgentDefinition(def: AgentDefinition, filePath: string): void {
    if (!def.agentId || typeof def.agentId !== 'string') {
      throw createPlatformError('INVALID_CONFIG', 'CONFIGURATION', `Invalid agentId in ${filePath}`, { retryable: false });
    }
    if (!def.instructions || typeof def.instructions !== 'string') {
      throw createPlatformError('INVALID_CONFIG', 'CONFIGURATION', `Invalid instructions in ${filePath}`, { retryable: false });
    }
  }
}
