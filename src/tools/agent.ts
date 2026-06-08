/**
 * Agent tool — spawns sub-agents for parallel/isolated work.
 *
 * Reconstructed from Claude Code's Agent tool:
 * - description: 3-5 word task description
 * - prompt: the agent's task
 * - subagent_type: claude|Explore|Plan|general-purpose|claude-code-guide
 * - model: sonnet|opus|haiku (model override)
 * - run_in_background: execute asynchronously
 *
 * This is Claude Code's most powerful tool — it enables
 * multi-agent orchestration, parallel execution, and
 * structured output collection.
 */

import { Tool, ToolExecutionContext } from './types.js';
import { ToolExecutionResult } from '../types/messages.js';
import { spawnAgent } from '../agents/spawn.js';
import { AgentType, ModelTier } from '../agents/types.js';
import { Session } from '../harness/session.js';

export class AgentTool implements Tool {
  name = 'Agent';
  description =
    'Launch a new agent to handle complex, multi-step tasks. Each agent type ' +
    'has specific capabilities and tools available to it. ' +
    'Available agent types: claude (full access), Explore (read-only search), ' +
    'Plan (architecture design), general-purpose (complex tasks). ' +
    'Use run_in_background for parallel execution. ' +
    'Use schema parameter for structured output.';

  input_schema = {
    type: 'object' as const,
    properties: {
      description: {
        type: 'string',
        description: 'A short (3-5 word) description of the task',
      },
      prompt: {
        type: 'string',
        description: 'The task for the agent to perform',
      },
      subagent_type: {
        type: 'string',
        description: 'The type of specialized agent to use',
        enum: ['claude', 'Explore', 'Plan', 'general-purpose', 'claude-code-guide'],
      },
      model: {
        type: 'string',
        description: 'Optional model override for this agent',
        enum: ['sonnet', 'opus', 'haiku'],
      },
      run_in_background: {
        type: 'boolean',
        description: 'Set to true to run this agent in the background',
      },
    },
    required: ['description', 'prompt'],
  };

  requiresSandbox = false;
  requiresPermission = true; // Agents can do anything — require permission

  private getSession: () => Session;

  constructor(sessionGetter: () => Session) {
    this.getSession = sessionGetter;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const description = input.description as string;
    const prompt = input.prompt as string;
    const agentType = (input.subagent_type as AgentType) || 'claude';
    const model = input.model as ModelTier | undefined;
    const runInBackground = (input.run_in_background as boolean) || false;

    const session = this.getSession();

    if (runInBackground) {
      // Spawn in background — return immediately with a task ID
      // (In the real implementation, this integrates with the Task system)
      const taskId = `agent_bg_${Date.now()}`;

      // Fire and forget
      spawnAgent(
        { description, prompt, agentType, model, runInBackground: false },
        session
      ).catch((err) => {
        console.error(`Background agent "${description}" failed:`, err);
      });

      return {
        tool_use_id: '',
        output: `[Background] Agent "${description}" started (task: ${taskId})`,
        content: `Background agent launched: type=${agentType}, taskId=${taskId}`,
        is_error: false,
      };
    }

    // Run synchronously — wait for completion
    const result = await spawnAgent(
      { description, prompt, agentType, model, runInBackground: false },
      session
    );

    if (!result.completed) {
      return {
        tool_use_id: '',
        output: `Agent "${description}" failed: ${result.error || 'Unknown error'}`,
        content: `Agent execution incomplete: ${result.error || 'unknown'}. Tool calls made: ${result.toolCallsMade}`,
        is_error: true,
      };
    }

    const summary =
      `Agent "${description}" completed (${result.toolCallsMade} tool calls).\n\n` +
      result.text;

    return {
      tool_use_id: '',
      output: summary,
      content: result.structuredOutput || result.text,
      is_error: false,
    };
  }
}
