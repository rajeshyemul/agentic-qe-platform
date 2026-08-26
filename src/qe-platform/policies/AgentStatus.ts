/**
 * Granular workflow state indicators representing the lifecycle state of an agent or run.
 *
 * - PENDING: Queued and awaiting execution dispatch.
 * - RUNNING: Active execution in progress.
 * - WAITING_FOR_APPROVAL: Paused at a human review gate (e.g., test plan review).
 * - COMPLETED: Work successfully finished.
 * - FAILED: Technical or validation error occurred.
 * - BLOCKED: Blocked by upstream dependencies or unfulfilled requirements.
 * - CANCELLED: Aborted prior to completion.
 */
export type AgentStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'WAITING_FOR_APPROVAL'
  | 'COMPLETED'
  | 'FAILED'
  | 'BLOCKED'
  | 'CANCELLED';
