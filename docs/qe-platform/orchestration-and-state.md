# Orchestration & State Management Specification

## ⚙️ `QEPlatformOrchestrator` Overview

The `QEPlatformOrchestrator` is a **deterministic workflow engine**, not an AI agent. It coordinates stage execution order, manages artifact dependencies, enforces state machine rules, and handles process pause/resume boundaries.

---

## 🚦 Deterministic Lifecycle State Machine

```text
INITIALIZED
     │
     ▼
PLANNING_IN_PROGRESS (Stages 1-3: Ingestion -> Analysis -> Planning)
     │
     ▼
AWAITING_HUMAN_APPROVAL (Stage 4: Governance Gate — PAUSE)
     │
     ├───────────────────────────────┐
     ▼                               ▼
GENERATING_CODE (APPROVED)      STOPPED_REJECTED (REJECTED)
     │
     ▼
EXECUTING_TESTS (Stage 6)
     │
     ▼
EXECUTION_COMPLETED
     │
     ├───────────────────────────────┐
     ▼                               ▼
COMPLETED_SUCCESS (PASSED)      DIAGNOSING_FAILURE (FAILED)
                                     │
                                     ▼
                                COMPLETED_FAILURE (Stage 7)
```

Legal state transitions are validated at runtime via `validateStateTransition(currentStatus, targetStatus)`. Attempting an illegal transition throws `INVALID_STATE_TRANSITION`.

---

## 💾 `FileRunStateStore` Persistence Architecture

`PipelineRunState` is persisted to disk at `.runs/<runId>/state.json`.

```typescript
export interface PipelineRunState {
  runId: string;
  targetIssueKey: string;
  status: RunLifecycleStatus;
  currentStage: PipelineStage;
  startedAt: string;
  completedAt?: string;
  artifacts: {
    jiraRequirement?: string;
    requirementAnalysis?: string;
    testPlan?: string;
    approval?: string;
    codeGeneration?: string;
    execution?: string;
    failureDiagnosis?: string;
  };
  stages: Record<PipelineStage, StageExecutionRecord>;
}
```

### Safety Features Implemented:

1. **Atomic Write Operations**: Writes serialized JSON to `.runs/<runId>/state.json.tmp.<timestamp>`, then executes `fs.promises.rename()` atomically. Prevents corrupt files if the process is interrupted.
2. **Path Traversal Sanitization**: Asserts `runId` contains no unsafe path traversal characters (`..`, `/`, `\`). Throws `INVALID_RUN_ID` (`SECURITY`).
3. **In-Process Concurrency Mutex Locking**: Maintained via `FileRunStateStore.lockMap`. Serializes concurrent `save()` and `load()` calls for the same `runId` to eliminate TOCTOU race conditions.
4. **Idempotency Guard**: `submitHumanApproval()` validates that `state.status === 'AWAITING_HUMAN_APPROVAL'`. Rejects duplicate approval submissions on active, completed, or rejected runs.
5. **Stage Error Boundary Protection**: Error catch blocks inspect `state.stages[state.currentStage]` and assert `status !== 'COMPLETED'` before updating error details, preserving completed stage records on downstream retries.

