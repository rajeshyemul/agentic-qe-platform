import * as fs from 'fs';
import * as path from 'path';
import { createPlatformError } from '../policies/PlatformError';
import { PipelineRunState } from './RunState';

export interface RunStateStore {
  save(state: PipelineRunState): Promise<void>;
  load(runId: string): Promise<PipelineRunState | undefined>;
}

/**
 * File-system backed persistence implementation of RunStateStore.
 * Saves and loads PipelineRunState to/from .runs/<runId>/state.json.
 */
export class FileRunStateStore implements RunStateStore {
  private readonly baseDir: string;

  constructor(baseDir = process.cwd()) {
    this.baseDir = baseDir;
  }

  /**
   * Persists PipelineRunState to disk.
   */
  public async save(state: PipelineRunState): Promise<void> {
    if (!state || !state.runId || !state.runId.trim()) {
      throw createPlatformError(
        'INVALID_RUN_STATE',
        'VALIDATION',
        'Cannot persist state with empty runId',
        { retryable: false }
      );
    }

    const runDir = path.join(this.baseDir, '.runs', state.runId);
    await fs.promises.mkdir(runDir, { recursive: true });

    const stateFilePath = path.join(runDir, 'state.json');
    const serialized = JSON.stringify(state, null, 2);

    await fs.promises.writeFile(stateFilePath, serialized, 'utf8');
  }

  /**
   * Loads persisted PipelineRunState from disk.
   */
  public async load(runId: string): Promise<PipelineRunState | undefined> {
    if (!runId || !runId.trim()) {
      return undefined;
    }

    const stateFilePath = path.join(this.baseDir, '.runs', runId, 'state.json');

    if (!fs.existsSync(stateFilePath)) {
      return undefined;
    }

    try {
      const content = await fs.promises.readFile(stateFilePath, 'utf8');
      return JSON.parse(content) as PipelineRunState;
    } catch (err) {
      throw createPlatformError(
        'DESERIALIZATION_FAILED',
        'EXECUTION',
        `Failed to parse persisted run state for runId "${runId}": ${err instanceof Error ? err.message : String(err)}`,
        { retryable: false }
      );
    }
  }
}
