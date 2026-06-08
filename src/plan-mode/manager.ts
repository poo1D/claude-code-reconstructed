/**
 * Plan Mode — read-only exploration mode for designing implementation plans.
 *
 * Claude Code's plan mode workflow:
 * 1. User enters plan mode → tools restricted to read-only
 * 2. User explores codebase, asks questions
 * 3. Plan is written to .claude/plans/<name>.md
 * 4. User exits plan mode → plan is presented for approval
 * 5. If approved → implementation begins with full tool access
 */

import { Tool, ToolExecutionContext } from '../tools/types.js';
import { ToolExecutionResult } from '../types/messages.js';
import { Session } from '../harness/session.js';
import * as fs from 'fs';
import * as path from 'path';

/**
 * EnterPlanMode tool — restricts session to read-only.
 */
export class EnterPlanModeTool implements Tool {
  name = 'EnterPlanMode';
  description =
    'Enter plan mode — restricts tools to read-only (Read, Glob, Grep, WebFetch, WebSearch). ' +
    'Use before starting non-trivial implementation work to design an approach first.';

  input_schema = {
    type: 'object' as const,
    properties: {},
  };

  requiresSandbox = false;
  requiresPermission = false;

  private getSession: () => Session;

  constructor(sessionGetter: () => Session) {
    this.getSession = sessionGetter;
  }

  async execute(
    _input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const session = this.getSession();
    session.enterPlanMode();

    return {
      tool_use_id: '',
      output: 'Entered plan mode. Only read-only tools available. Write your plan to .claude/plans/.',
      content: 'Plan mode activated. Read-only tools only.',
      is_error: false,
    };
  }
}

/**
 * ExitPlanMode tool — restores full tool access and requests plan approval.
 */
export class ExitPlanModeTool implements Tool {
  name = 'ExitPlanMode';
  description =
    'Exit plan mode and request user approval for the implementation plan. ' +
    'The plan should already be written to the plan file.';

  input_schema = {
    type: 'object' as const,
    properties: {
      allowedPrompts: {
        type: 'array',
        description: 'Prompt-based permissions needed to implement the plan',
        items: { type: 'object' },
      },
    },
  };

  requiresSandbox = false;
  requiresPermission = false;

  private getSession: () => Session;

  constructor(sessionGetter: () => Session) {
    this.getSession = sessionGetter;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const session = this.getSession();
    session.exitPlanMode();

    const allowedPrompts = input.allowedPrompts as unknown[] | undefined;

    return {
      tool_use_id: '',
      output:
        'Exited plan mode. Full tool access restored.' +
        (allowedPrompts ? ` ${allowedPrompts.length} permission prompts pre-approved.` : ''),
      content: 'Plan mode deactivated. Awaiting user approval of plan.',
      is_error: false,
    };
  }
}
