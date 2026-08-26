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
 * Saves and loads PipelineRunState to/from .runs/<runId>/state.json using atomic writes,
 * path traversal sanitization guards, and in-process concurrency locking.
 */
export class FileRunStateStore implements RunStateStore {
  private readonly baseDir: string;
  private static lockMap = new Map<string, Promise<void>>();

  constructor(baseDir = process.cwd()) {
    this.baseDir = baseDir;
  }

  /**
   * Asserts runId safety against path traversal attacks.
   */
  private validateRunId(runId: string): string {
    if (!runId || !runId.trim() || /[\/\\]|\.\./.test(runId)) {
      throw createPlatformError(
        'INVALID_RUN_ID',
        'SECURITY',
        `Unsafe or malformed runId "${runId}" detected (path traversal characters forbidden)`,
        { retryable: false }
      );
    }
    return runId.trim();
  }

  /**
   * Acquires a serialized in-process mutex lock for a specific runId.
   */
  private async acquireLock<T>(runId: string, fn: () => Promise<T>): Promise<T> {
    const safeRunId = this.validateRunId(runId);
    const prevPromise = FileRunStateStore.lockMap.get(safeRunId) || Promise.resolve();

    let release: () => void;
    const nextPromise = new Promise<void>((resolve) => {
      release = resolve;
    });

    FileRunStateStore.lockMap.set(safeRunId, prevPromise.then(() => nextPromise));

    await prevPromise;
    try {
      return await fn();
    } finally {
      release!();
      if (FileRunStateStore.lockMap.get(safeRunId) === nextPromise) {
        FileRunStateStore.lockMap.delete(safeRunId);
      }
    }
  }

  /**
   * Persists PipelineRunState to disk using atomic write operations.
   */
  public async save(state: PipelineRunState): Promise<void> {
    if (!state || !state.runId) {
      throw createPlatformError(
        'INVALID_RUN_STATE',
        'VALIDATION',
        'Cannot persist state with empty runId',
        { retryable: false }
      );
    }

    const safeRunId = this.validateRunId(state.runId);

    return this.acquireLock(safeRunId, async () => {
      const runDir = path.join(this.baseDir, '.runs', safeRunId);
      await fs.promises.mkdir(runDir, { recursive: true });

      const stateFilePath = path.join(runDir, 'state.json');
      const tmpFilePath = path.join(runDir, `state.json.tmp.${Date.now()}`);
      const serialized = JSON.stringify(state, null, 2);

      // Atomic write: Write to temporary file first, then perform atomic rename
      await fs.promises.writeFile(tmpFilePath, serialized, 'utf8');
      await fs.promises.rename(tmpFilePath, stateFilePath);
    });
  }

  /**
   * Loads persisted PipelineRunState from disk.
   */
  public async load(runId: string): Promise<PipelineRunState | undefined> {
    if (!runId || !runId.trim()) {
      return undefined;
    }

    const safeRunId = this.validateRunId(runId);

    return this.acquireLock(safeRunId, async () => {
      const stateFilePath = path.join(this.baseDir, '.runs', safeRunId, 'state.json');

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
          `Failed to parse persisted run state for runId "${safeRunId}": ${err instanceof Error ? err.message : String(err)}`,
          { retryable: false }
        );
      }
    });
  }
}
