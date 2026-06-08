/**
 * Monitor — watches long-running commands and streams events.
 *
 * Claude Code's Monitor tool:
 * - Runs a shell command
 * - Each stdout line becomes a notification event
 * - Supports persistent mode (session-lifetime watches)
 * - Auto-stops on excessive output
 */

import { Tool, ToolExecutionContext } from '../tools/types.js';
import { ToolExecutionResult } from '../types/messages.js';
import { spawn, ChildProcess } from 'child_process';

/** A running monitor instance. */
interface MonitorInstance {
  id: string;
  description: string;
  process: ChildProcess;
  persistent: boolean;
  createdAt: Date;
}

export class MonitorManager {
  private monitors: Map<string, MonitorInstance> = new Map();
  private idCounter = 0;

  /**
   * Start monitoring a command.
   */
  start(params: {
    description: string;
    command: string;
    timeout?: number;
    persistent?: boolean;
  }): { monitorId: string; output: string } {
    const id = `mon_${++this.idCounter}`;

    const child = spawn(params.command, [], {
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const monitor: MonitorInstance = {
      id,
      description: params.description,
      process: child,
      persistent: params.persistent || false,
      createdAt: new Date(),
    };

    this.monitors.set(id, monitor);

    // Stream output
    let lineCount = 0;
    const maxLines = params.persistent ? Infinity : 100;

    child.stdout?.on('data', (data: Buffer) => {
      const lines = data.toString().split('\n').filter(Boolean);
      for (const line of lines) {
        if (lineCount >= maxLines) {
          this.stop(id);
          return;
        }
        lineCount++;
        // In real Claude Code, this would push a notification
        console.log(`[Monitor ${id}] ${line}`);
      }
    });

    child.stderr?.on('data', (data: Buffer) => {
      console.error(`[Monitor ${id} ERR] ${data.toString().trim()}`);
    });

    child.on('exit', (code) => {
      console.log(`[Monitor ${id}] Exited with code ${code}`);
      this.monitors.delete(id);
    });

    // Timeout
    if (params.timeout && !params.persistent) {
      setTimeout(() => {
        if (this.monitors.has(id)) {
          this.stop(id);
        }
      }, params.timeout);
    }

    return {
      monitorId: id,
      output: `Monitor "${params.description}" started (id: ${id}, pid: ${child.pid})`,
    };
  }

  /**
   * Stop a monitor.
   */
  stop(id: string): boolean {
    const monitor = this.monitors.get(id);
    if (!monitor) return false;

    monitor.process.kill();
    this.monitors.delete(id);
    return true;
  }

  /**
   * List active monitors.
   */
  list(): MonitorInstance[] {
    return Array.from(this.monitors.values());
  }

  /**
   * Clean up all monitors.
   */
  destroy(): void {
    for (const monitor of this.monitors.values()) {
      monitor.process.kill();
    }
    this.monitors.clear();
  }
}

// ── Monitor Tool ───────────────────────────────────────────────

export class MonitorTool implements Tool {
  name = 'Monitor';
  description =
    'Start a background monitor that streams events from a long-running script. ' +
    'Each stdout line is an event. Exit ends the watch. ' +
    'Set persistent: true for session-lifetime watches.';

  input_schema = {
    type: 'object' as const,
    properties: {
      description: {
        type: 'string',
        description: 'Short human-readable description of what you are monitoring',
      },
      timeout_ms: {
        type: 'number',
        description: 'Kill the monitor after this deadline (ms, default 300000)',
      },
      persistent: {
        type: 'boolean',
        description: 'Run for the lifetime of the session — no timeout (default false)',
      },
      command: {
        type: 'string',
        description: 'Shell command or script. Each stdout line is an event; exit ends the watch.',
      },
    },
    required: ['description', 'timeout_ms', 'persistent', 'command'],
  };

  requiresSandbox = false;
  requiresPermission = true; // Running background processes

  private manager: MonitorManager;

  constructor(manager: MonitorManager) {
    this.manager = manager;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const result = this.manager.start({
      description: input.description as string,
      command: input.command as string,
      timeout: input.timeout_ms as number | undefined,
      persistent: input.persistent as boolean | undefined,
    });

    return {
      tool_use_id: '',
      output: result.output,
      content: result.output,
      is_error: false,
    };
  }
}
