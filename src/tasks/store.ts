/**
 * TaskStore — in-memory task CRUD with dependency tracking.
 *
 * Claude Code's task system is the backbone of:
 * - Multi-step work tracking
 * - Background task monitoring
 * - Dependency resolution between tasks
 *
 * This implements the same state machine:
 *   pending → in_progress → completed
 *                    → deleted
 */

import { Task, TaskStatus, TaskSummary, BackgroundTaskOutput } from './types.js';

export class TaskStore {
  /** All tasks indexed by ID */
  private tasks: Map<string, Task> = new Map();

  /** Background task outputs */
  private backgroundOutputs: Map<string, BackgroundTaskOutput> = new Map();

  /** Counter for generating task IDs */
  private idCounter = 0;

  /**
   * Create a new task.
   * Returns the created task.
   */
  create(params: {
    subject: string;
    description: string;
    activeForm?: string;
    metadata?: Record<string, unknown>;
  }): Task {
    const id = String(++this.idCounter);

    const task: Task = {
      id,
      subject: params.subject,
      description: params.description,
      activeForm: params.activeForm,
      status: 'pending',
      createdAt: new Date(),
      updatedAt: new Date(),
      blocks: [],
      blockedBy: [],
      metadata: params.metadata,
    };

    this.tasks.set(id, task);
    return task;
  }

  /**
   * Get a task by ID.
   */
  get(id: string): Task | undefined {
    return this.tasks.get(id);
  }

  /**
   * Update a task's fields.
   */
  update(
    id: string,
    updates: Partial<Pick<Task, 'subject' | 'description' | 'activeForm' | 'status' | 'owner' | 'metadata'>>
  ): Task | null {
    const task = this.tasks.get(id);
    if (!task) return null;

    if (updates.subject !== undefined) task.subject = updates.subject;
    if (updates.description !== undefined) task.description = updates.description;
    if (updates.activeForm !== undefined) task.activeForm = updates.activeForm;
    if (updates.status !== undefined) task.status = updates.status;
    if (updates.owner !== undefined) task.owner = updates.owner;
    if (updates.metadata !== undefined) {
      task.metadata = { ...task.metadata, ...updates.metadata };
    }
    task.updatedAt = new Date();

    // Unblock dependent tasks when this one completes
    if (updates.status === 'completed') {
      this.unblockDependents(id);
    }

    return task;
  }

  /**
   * Set dependency: task A blocks task B (B can't start until A completes).
   */
  addBlock(id: string, blockedTaskId: string): boolean {
    const task = this.tasks.get(id);
    const blocked = this.tasks.get(blockedTaskId);
    if (!task || !blocked) return false;

    if (!task.blocks.includes(blockedTaskId)) {
      task.blocks.push(blockedTaskId);
    }
    if (!blocked.blockedBy.includes(id)) {
      blocked.blockedBy.push(id);
    }
    return true;
  }

  /**
   * Get all tasks.
   */
  getAll(): Task[] {
    return Array.from(this.tasks.values());
  }

  /**
   * Get tasks filtered by status.
   */
  getByStatus(status: TaskStatus): Task[] {
    return this.getAll().filter((t) => t.status === status);
  }

  /**
   * Get available tasks (pending, no owner, not blocked).
   */
  getAvailable(): Task[] {
    return this.getAll().filter(
      (t) =>
        t.status === 'pending' &&
        !t.owner &&
        t.blockedBy.length === 0
    );
  }

  /**
   * Get task summaries for TaskList.
   */
  getSummaries(): TaskSummary[] {
    return this.getAll().map((t) => ({
      id: t.id,
      subject: t.subject,
      status: t.status,
      owner: t.owner,
      blockedBy: t.blockedBy,
    }));
  }

  /**
   * Delete a task (marks as deleted).
   */
  delete(id: string): boolean {
    const task = this.tasks.get(id);
    if (!task) return false;
    task.status = 'deleted';
    task.updatedAt = new Date();
    return true;
  }

  /**
   * Store background task output.
   */
  setBackgroundOutput(taskId: string, output: BackgroundTaskOutput): void {
    this.backgroundOutputs.set(taskId, output);
  }

  /**
   * Get background task output.
   */
  getBackgroundOutput(taskId: string): BackgroundTaskOutput | undefined {
    return this.backgroundOutputs.get(taskId);
  }

  /**
   * Unblock all tasks that were waiting on the given task.
   */
  private unblockDependents(completedTaskId: string): void {
    const completed = this.tasks.get(completedTaskId);
    if (!completed) return;

    for (const blockedId of completed.blocks) {
      const blocked = this.tasks.get(blockedId);
      if (blocked) {
        blocked.blockedBy = blocked.blockedBy.filter((id) => id !== completedTaskId);
      }
    }
  }
}
