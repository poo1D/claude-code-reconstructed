/**
 * Cron scheduler — schedule recurring or one-shot tasks.
 *
 * Claude Code uses standard 5-field cron expressions in local timezone:
 *   minute hour day-of-month month day-of-week
 *
 * Features:
 * - Recurring jobs (auto-expire after 7 days)
 * - One-shot tasks (fire once, then auto-delete)
 * - Session-only (in-memory, dies when process exits)
 */

import { Tool, ToolExecutionContext } from '../tools/types.js';
import { ToolExecutionResult } from '../types/messages.js';

/** A scheduled cron job. */
export interface CronJob {
  id: string;
  /** 5-field cron expression */
  cron: string;
  /** The prompt to enqueue at each fire time */
  prompt: string;
  /** Whether this is recurring */
  recurring: boolean;
  /** Whether to survive restarts */
  durable: boolean;
  /** When this job was created */
  createdAt: Date;
  /** Auto-expiry: 7 days for recurring */
  expiresAt?: Date;
}

export class CronScheduler {
  private jobs: Map<string, CronJob> = new Map();
  private timers: Map<string, NodeJS.Timeout> = new Map();
  private idCounter = 0;

  /**
   * Schedule a new cron job.
   */
  schedule(params: {
    cron: string;
    prompt: string;
    recurring?: boolean;
    durable?: boolean;
  }): CronJob {
    const id = `cron_${++this.idCounter}`;
    const recurring = params.recurring !== false; // default true

    const job: CronJob = {
      id,
      cron: params.cron,
      prompt: params.prompt,
      recurring,
      durable: params.durable || false,
      createdAt: new Date(),
      expiresAt: recurring
        ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) // 7 days
        : undefined,
    };

    this.jobs.set(id, job);

    // For one-shot, schedule next fire
    if (!recurring) {
      this.scheduleNextFire(job);
    } else {
      this.scheduleNextFire(job);
    }

    return job;
  }

  /**
   * Cancel a cron job.
   */
  cancel(id: string): boolean {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
    return this.jobs.delete(id);
  }

  /**
   * List all jobs.
   */
  list(): CronJob[] {
    return Array.from(this.jobs.values());
  }

  /**
   * Get a specific job.
   */
  get(id: string): CronJob | undefined {
    return this.jobs.get(id);
  }

  /**
   * Schedule the next fire time for a job.
   */
  private scheduleNextFire(job: CronJob): void {
    const nextFire = this.calculateNextFire(job.cron);
    if (!nextFire) return;

    const delay = Math.max(0, nextFire.getTime() - Date.now());

    const timer = setTimeout(() => {
      // Fire the job
      // In real Claude Code, this would enqueue the prompt to the session
      console.log(`[Cron] Job "${job.id}" fired: ${job.prompt.substring(0, 80)}`);

      this.timers.delete(job.id);

      if (job.recurring) {
        // Check expiry
        if (job.expiresAt && new Date() > job.expiresAt) {
          this.jobs.delete(job.id);
          console.log(`[Cron] Job "${job.id}" expired.`);
          return;
        }
        // Re-schedule
        this.scheduleNextFire(job);
      } else {
        // One-shot — delete after firing
        this.jobs.delete(job.id);
      }
    }, delay);

    this.timers.set(job.id, timer);
  }

  /**
   * Calculate the next fire time from a 5-field cron expression.
   * Simplified implementation — handles common patterns.
   */
  private calculateNextFire(cron: string): Date | null {
    const parts = cron.trim().split(/\s+/);
    if (parts.length !== 5) return null;

    const [minute, hour] = parts;
    const now = new Date();

    // Handle "*/N" pattern (every N minutes/hours)
    if (minute.startsWith('*/')) {
      const interval = parseInt(minute.substring(2));
      return new Date(now.getTime() + interval * 60 * 1000);
    }

    if (hour.startsWith('*/')) {
      const interval = parseInt(hour.substring(2));
      return new Date(now.getTime() + interval * 60 * 60 * 1000);
    }

    // Handle specific minute + hour
    const targetMinute = parseInt(minute);
    const targetHour = parseInt(hour);

    if (isNaN(targetMinute) || isNaN(targetHour)) return null;

    const next = new Date(now);
    next.setHours(targetHour, targetMinute, 0, 0);

    if (next <= now) {
      next.setDate(next.getDate() + 1); // tomorrow
    }

    return next;
  }

  /**
   * Clean up all timers.
   */
  destroy(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.jobs.clear();
  }
}

// ── Cron Tools ─────────────────────────────────────────────────

export class CronCreateTool implements Tool {
  name = 'CronCreate';
  description =
    'Schedule a prompt to be enqueued at a future time. Uses 5-field cron: minute hour dom month dow. ' +
    'Recurring jobs auto-expire after 7 days.';

  input_schema = {
    type: 'object' as const,
    properties: {
      cron: {
        type: 'string',
        description: '5-field cron: "M H DoM Mon DoW" (e.g. "*/5 * * * *" = every 5 min)',
      },
      prompt: {
        type: 'string',
        description: 'The prompt to enqueue at each fire time',
      },
      recurring: {
        type: 'boolean',
        description: 'true = repeat, false = fire once (default true)',
      },
    },
    required: ['cron', 'prompt'],
  };

  requiresSandbox = false;
  requiresPermission = false;

  private scheduler: CronScheduler;

  constructor(scheduler: CronScheduler) {
    this.scheduler = scheduler;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const job = this.scheduler.schedule({
      cron: input.cron as string,
      prompt: input.prompt as string,
      recurring: input.recurring as boolean | undefined,
    });

    return {
      tool_use_id: '',
      output: `Cron job "${job.id}" scheduled: ${job.cron}`,
      content: `Scheduled cron job ${job.id}: ${job.cron} — "${job.prompt.substring(0, 80)}"`,
      is_error: false,
    };
  }
}

export class CronDeleteTool implements Tool {
  name = 'CronDelete';
  description = 'Cancel a cron job previously scheduled with CronCreate.';

  input_schema = {
    type: 'object' as const,
    properties: {
      id: {
        type: 'string',
        description: 'Job ID returned by CronCreate',
      },
    },
    required: ['id'],
  };

  requiresSandbox = false;
  requiresPermission = false;

  private scheduler: CronScheduler;

  constructor(scheduler: CronScheduler) {
    this.scheduler = scheduler;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const id = input.id as string;
    const deleted = this.scheduler.cancel(id);

    return {
      tool_use_id: '',
      output: deleted ? `Cron job "${id}" cancelled.` : `Cron job "${id}" not found.`,
      content: deleted ? `Cancelled cron job ${id}` : `No cron job found with id ${id}`,
      is_error: !deleted,
    };
  }
}

export class CronListTool implements Tool {
  name = 'CronList';
  description = 'List all scheduled cron jobs.';

  input_schema = {
    type: 'object' as const,
    properties: {},
  };

  requiresSandbox = false;
  requiresPermission = false;

  private scheduler: CronScheduler;

  constructor(scheduler: CronScheduler) {
    this.scheduler = scheduler;
  }

  async execute(
    _input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const jobs = this.scheduler.list();

    if (jobs.length === 0) {
      return {
        tool_use_id: '',
        output: 'No cron jobs scheduled.',
        content: 'No scheduled cron jobs.',
        is_error: false,
      };
    }

    const lines = jobs.map(
      (j) =>
        `  ${j.id}: ${j.cron} — "${j.prompt.substring(0, 60)}" (${j.recurring ? 'recurring' : 'once'})`
    );

    return {
      tool_use_id: '',
      output: `Cron jobs (${jobs.length}):\n${lines.join('\n')}`,
      content: `Scheduled jobs:\n${lines.join('\n')}`,
      is_error: false,
    };
  }
}
