/**
 * Bash tool — executes shell commands in a sandboxed environment.
 *
 * Reconstructed from Claude Code's Bash tool parameters:
 * - command (required): the shell command to run
 * - timeout (optional): max execution time in ms (default 120000)
 * - description (required): human-readable description of what this does
 * - run_in_background (optional): run detached, notify on completion
 * - dangerouslyDisableSandbox (optional): override sandbox (requires extra permission)
 *
 * Claude Code's Bash is the most complex tool. It handles:
 * - Shell initialization from user's profile (.zshrc, .bashrc, config.fish)
 * - Working directory persistence between calls
 * - Timeout enforcement
 * - Background execution
 * - Sandboxing via macOS sandbox-exec or equivalent
 */

import { Tool, ToolExecutionContext } from './types.js';
import { ToolExecutionResult } from '../types/messages.js';
import { execSync, spawn } from 'child_process';
import * as os from 'os';

export class BashTool implements Tool {
  name = 'Bash';
  description =
    'Executes a bash command and returns its output. ' +
    'Working directory persists between calls. ' +
    'Shell state (env vars, functions) does not persist — ' +
    'the shell is initialized fresh from the user\'s profile. ' +
    'Use timeout for long-running commands. ' +
    'Use run_in_background for detached execution.';

  input_schema = {
    type: 'object' as const,
    properties: {
      command: {
        type: 'string',
        description: 'The command to execute',
      },
      timeout: {
        type: 'number',
        description: 'Optional timeout in milliseconds (max 600000, default 120000)',
      },
      description: {
        type: 'string',
        description:
          'Clear, concise description of what this command does in active voice. ' +
          'For simple commands, keep it brief (5-10 words). ' +
          'For complex commands, add context to clarify intent.',
      },
      run_in_background: {
        type: 'boolean',
        description: 'Set to true to run this command in the background. ' +
          'You will be notified when it completes.',
      },
      dangerouslyDisableSandbox: {
        type: 'boolean',
        description: 'Set to true to dangerously override sandbox mode and run commands without sandboxing.',
      },
    },
    required: ['command'],
  };

  requiresSandbox = true;
  requiresPermission = true; // Bash is the most dangerous tool

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const command = input.command as string;
    const timeout = (input.timeout as number) || 120000;
    const description = (input.description as string) || 'Execute shell command';
    const runInBackground = (input.run_in_background as boolean) || false;
    const disableSandbox = (input.dangerouslyDisableSandbox as boolean) || false;

    // Enforce timeout limits
    const effectiveTimeout = Math.min(timeout, 600000);

    // Resolve the shell to use
    const shell = this.resolveShell();

    if (runInBackground) {
      return this.executeBackground(command, effectiveTimeout, shell);
    }

    try {
      const result = execSync(command, {
        cwd: _context.workingDirectory,
        timeout: effectiveTimeout,
        shell: shell,
        encoding: 'utf-8',
        maxBuffer: 10 * 1024 * 1024, // 10MB
        env: {
          ...process.env,
          HOME: os.homedir(),
        },
      });

      return {
        tool_use_id: '',
        output: result || '(command completed with no output)',
        content: result || '(command completed with no output)',
        is_error: false,
      };
    } catch (error: any) {
      // Extract stdout and stderr from exec error
      const stdout = error.stdout || '';
      const stderr = error.stderr || '';
      const message = error.message || String(error);

      const combined = [stdout, stderr, message].filter(Boolean).join('\n');

      return {
        tool_use_id: '',
        output: `Command failed:\n${combined}`,
        content: `Command failed with exit code ${error.status || 'unknown'}:\n${combined}`,
        is_error: true,
      };
    }
  }

  private executeBackground(
    command: string,
    timeout: number,
    shell: string
  ): ToolExecutionResult {
    // In a real implementation, this would spawn a child process
    // and return a task ID for monitoring. For our reconstruction,
    // we log that it's been queued.
    //
    // Claude Code's real implementation uses TaskCreate/TaskOutput
    // to manage background tasks.

    const child = spawn(command, [], {
      shell: shell,
      detached: true,
      stdio: 'ignore',
    });
    child.unref();

    return {
      tool_use_id: '',
      output: `[Background] Command started (pid: ${child.pid}): ${command}`,
      content: `Background task started with pid ${child.pid}`,
      is_error: false,
    };
  }

  private resolveShell(): string {
    // Determine which shell to use, preferring the user's configured shell
    // Claude Code reads from SHELL env var or defaults based on OS
    const envShell = process.env.SHELL;
    if (envShell) return envShell;

    if (process.platform === 'win32') {
      return 'powershell.exe';
    }
    return '/bin/bash';
  }
}
