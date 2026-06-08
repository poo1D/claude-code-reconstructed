/**
 * Task types — modelled on Claude Code's task tracking system.
 *
 * Claude Code uses structured tasks for:
 * - Tracking complex multi-step work
 * - Managing background task execution
 * - Dependency management (blocks/blockedBy)
 *
 * Task lifecycle:
 *   pending → in_progress → completed
 *                    → deleted (cancelled)
 */

/** Task status following Claude Code's state machine. */
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'deleted';

/** A single task in the task list. */
export interface Task {
  /** Unique task identifier */
  id: string;
  /** Brief, actionable title in imperative form */
  subject: string;
  /** What needs to be done */
  description: string;
  /** Present continuous form for progress display */
  activeForm?: string;
  /** Current status */
  status: TaskStatus;
  /** When the task was created */
  createdAt: Date;
  /** When the task was last updated */
  updatedAt: Date;
  /** Agent ID that owns this task */
  owner?: string;
  /** Tasks that this task blocks (can't start until this completes) */
  blocks: string[];
  /** Tasks that must complete before this can start */
  blockedBy: string[];
  /** Arbitrary metadata */
  metadata?: Record<string, unknown>;
}

/** Summary view of a task (for TaskList). */
export interface TaskSummary {
  id: string;
  subject: string;
  status: TaskStatus;
  owner?: string;
  blockedBy: string[];
}

/** Output from a background task. */
export interface BackgroundTaskOutput {
  taskId: string;
  status: 'running' | 'completed' | 'failed';
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  error?: string;
}
