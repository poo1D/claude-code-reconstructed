/**
 * Task tools — expose the task system to the LLM.
 *
 * Claude Code task tools: TaskCreate, TaskUpdate, TaskList, TaskGet, TaskOutput, TaskStop.
 * These let the LLM track complex work, manage dependencies, and monitor background tasks.
 */

import { Tool, ToolExecutionContext } from './types.js';
import { ToolExecutionResult } from '../types/messages.js';
import { TaskStore } from '../tasks/store.js';
import { Task } from '../tasks/types.js';

// ── TaskCreate ─────────────────────────────────────────────────

export class TaskCreateTool implements Tool {
  name = 'TaskCreate';
  description =
    'Create a structured task for tracking complex multi-step work. ' +
    'Use when a task requires 3+ distinct steps or careful planning.';

  input_schema = {
    type: 'object' as const,
    properties: {
      subject: {
        type: 'string',
        description: 'A brief, actionable title in imperative form',
      },
      description: {
        type: 'string',
        description: 'What needs to be done',
      },
      activeForm: {
        type: 'string',
        description: 'Present continuous form shown in progress spinner',
      },
      metadata: {
        type: 'object',
        description: 'Arbitrary metadata to attach to the task',
      },
    },
    required: ['subject', 'description'],
  };

  requiresSandbox = false;
  requiresPermission = false;

  private store: TaskStore;

  constructor(store: TaskStore) {
    this.store = store;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const task = this.store.create({
      subject: input.subject as string,
      description: input.description as string,
      activeForm: input.activeForm as string | undefined,
      metadata: input.metadata as Record<string, unknown> | undefined,
    });

    return {
      tool_use_id: '',
      output: `Task #${task.id} created: "${task.subject}" [${task.status}]`,
      content: `Created task #${task.id}: ${task.subject}`,
      is_error: false,
    };
  }
}

// ── TaskUpdate ─────────────────────────────────────────────────

export class TaskUpdateTool implements Tool {
  name = 'TaskUpdate';
  description =
    'Update a task\'s status, subject, description, or dependencies. ' +
    'Status workflow: pending → in_progress → completed. Use "deleted" to remove.';

  input_schema = {
    type: 'object' as const,
    properties: {
      taskId: {
        type: 'string',
        description: 'The ID of the task to update',
      },
      status: {
        type: 'string',
        description: 'New status',
        enum: ['pending', 'in_progress', 'completed', 'deleted'],
      },
      subject: {
        type: 'string',
        description: 'New subject for the task',
      },
      description: {
        type: 'string',
        description: 'New description for the task',
      },
      addBlocks: {
        type: 'array',
        description: 'Task IDs that this task blocks',
        items: { type: 'string' },
      },
      addBlockedBy: {
        type: 'array',
        description: 'Task IDs that must complete before this one',
        items: { type: 'string' },
      },
    },
    required: ['taskId'],
  };

  requiresSandbox = false;
  requiresPermission = false;

  private store: TaskStore;

  constructor(store: TaskStore) {
    this.store = store;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const taskId = input.taskId as string;
    const task = this.store.get(taskId);

    if (!task) {
      return {
        tool_use_id: '',
        output: `Task #${taskId} not found`,
        content: `No task with ID ${taskId}`,
        is_error: true,
      };
    }

    // Update fields
    this.store.update(taskId, {
      subject: input.subject as string | undefined,
      description: input.description as string | undefined,
      status: input.status as Task['status'] | undefined,
    });

    // Set dependencies
    const addBlocks = input.addBlocks as string[] | undefined;
    if (addBlocks) {
      for (const blockedId of addBlocks) {
        this.store.addBlock(taskId, blockedId);
      }
    }

    const addBlockedBy = input.addBlockedBy as string[] | undefined;
    if (addBlockedBy) {
      for (const blockerId of addBlockedBy) {
        this.store.addBlock(blockerId, taskId);
      }
    }

    const updated = this.store.get(taskId)!;
    return {
      tool_use_id: '',
      output: `Task #${taskId} updated: "${updated.subject}" [${updated.status}]`,
      content: `Updated task #${taskId}: status=${updated.status}`,
      is_error: false,
    };
  }
}

// ── TaskList ───────────────────────────────────────────────────

export class TaskListTool implements Tool {
  name = 'TaskList';
  description = 'List all tasks with their status. Use to see what work is pending, in progress, or completed.';

  input_schema = {
    type: 'object' as const,
    properties: {},
  };

  requiresSandbox = false;
  requiresPermission = false;

  private store: TaskStore;

  constructor(store: TaskStore) {
    this.store = store;
  }

  async execute(
    _input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const summaries = this.store.getSummaries();
    const active = summaries.filter((s) => s.status !== 'deleted');

    if (active.length === 0) {
      return {
        tool_use_id: '',
        output: 'No active tasks.',
        content: 'Task list is empty.',
        is_error: false,
      };
    }

    const lines = active.map((s) => {
      const blocked = s.blockedBy.length > 0 ? ` (blocked by: ${s.blockedBy.join(', ')})` : '';
      return `  #${s.id} [${s.status}] ${s.subject}${blocked}`;
    });

    return {
      tool_use_id: '',
      output: `Tasks (${active.length}):\n${lines.join('\n')}`,
      content: `Tasks:\n${lines.join('\n')}`,
      is_error: false,
    };
  }
}

// ── TaskGet ────────────────────────────────────────────────────

export class TaskGetTool implements Tool {
  name = 'TaskGet';
  description = 'Get full details for a specific task by ID. Includes description, status, dependencies.';

  input_schema = {
    type: 'object' as const,
    properties: {
      taskId: {
        type: 'string',
        description: 'The ID of the task to retrieve',
      },
    },
    required: ['taskId'],
  };

  requiresSandbox = false;
  requiresPermission = false;

  private store: TaskStore;

  constructor(store: TaskStore) {
    this.store = store;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const taskId = input.taskId as string;
    const task = this.store.get(taskId);

    if (!task) {
      return {
        tool_use_id: '',
        output: `Task #${taskId} not found`,
        content: `No task with ID ${taskId}`,
        is_error: true,
      };
    }

    const details = [
      `#${task.id}: ${task.subject}`,
      `Status: ${task.status}`,
      `Description: ${task.description}`,
      `Created: ${task.createdAt.toISOString()}`,
      task.owner ? `Owner: ${task.owner}` : '',
      task.blocks.length > 0 ? `Blocks: ${task.blocks.join(', ')}` : '',
      task.blockedBy.length > 0 ? `Blocked by: ${task.blockedBy.join(', ')}` : '',
    ].filter(Boolean);

    return {
      tool_use_id: '',
      output: details.join('\n'),
      content: details.join('\n'),
      is_error: false,
    };
  }
}

// ── TaskOutput ─────────────────────────────────────────────────

export class TaskOutputTool implements Tool {
  name = 'TaskOutput';
  description =
    'Get output from a running or completed background task. ' +
    'Use block=true to wait for completion, block=false for non-blocking status check.';

  input_schema = {
    type: 'object' as const,
    properties: {
      task_id: {
        type: 'string',
        description: 'The background task ID to check',
      },
      block: {
        type: 'boolean',
        description: 'Whether to wait for completion (default true)',
      },
      timeout: {
        type: 'number',
        description: 'Max wait time in ms (default 30000)',
      },
    },
    required: ['task_id', 'block', 'timeout'],
  };

  requiresSandbox = false;
  requiresPermission = false;

  private store: TaskStore;

  constructor(store: TaskStore) {
    this.store = store;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const taskId = input.task_id as string;
    const output = this.store.getBackgroundOutput(taskId);

    if (!output) {
      return {
        tool_use_id: '',
        output: `No output available for background task ${taskId}`,
        content: `No output found for task ${taskId}. The task may still be running or doesn't exist.`,
        is_error: true,
      };
    }

    const status = output.status === 'completed'
      ? `Task ${taskId} completed.\n${output.stdout || '(no output)'}`
      : output.status === 'failed'
        ? `Task ${taskId} failed: ${output.error || 'unknown error'}`
        : `Task ${taskId} is still running...`;

    return {
      tool_use_id: '',
      output: status,
      content: JSON.stringify(output),
      is_error: output.status === 'failed',
    };
  }
}

// ── TaskStop ───────────────────────────────────────────────────

export class TaskStopTool implements Tool {
  name = 'TaskStop';
  description = 'Stop a running background task by its ID.';

  input_schema = {
    type: 'object' as const,
    properties: {
      task_id: {
        type: 'string',
        description: 'The ID of the background task to stop',
      },
    },
    required: ['task_id'],
  };

  requiresSandbox = false;
  requiresPermission = true; // Killing tasks needs permission

  private store: TaskStore;

  constructor(store: TaskStore) {
    this.store = store;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const taskId = input.task_id as string;

    this.store.setBackgroundOutput(taskId, {
      taskId,
      status: 'failed',
      error: 'Task was stopped by user',
    });

    this.store.update(taskId, { status: 'deleted' });

    return {
      tool_use_id: '',
      output: `Task ${taskId} stopped.`,
      content: `Background task ${taskId} was terminated.`,
      is_error: false,
    };
  }
}
