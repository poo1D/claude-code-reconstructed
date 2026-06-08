/**
 * AgentSpawner — creates and runs sub-agents with isolated context.
 *
 * Claude Code's agent spawning:
 * 1. Creates a fresh conversation context (no parent history)
 * 2. Builds a focused system prompt for the agent type
 * 3. Filters tools to only those the agent type is allowed to use
 * 4. Runs the agent loop (same core loop as the main harness)
 * 5. Returns the final text or structured output
 *
 * Key difference from the main loop:
 * - Agents have NO memory injection (they're task-focused)
 * - Agents have limited turns (default 25 vs 50 for main)
 * - Agents can optionally output structured data (JSON Schema)
 */

import { Session } from '../harness/session.js';
import { runLoop } from '../harness/loop.js';
import { ToolRegistry } from '../tools/registry.js';
import { LLMProvider } from '../llm/provider.js';
import {
  AgentType,
  AgentSpawnOptions,
  AgentResult,
  AGENT_TOOL_SETS,
} from './types.js';
import { Message } from '../types/messages.js';

/**
 * Spawn and run a sub-agent.
 *
 * @param options - Agent configuration
 * @param parentSession - The parent session (for tool registry, provider, etc.)
 * @returns The agent's result
 */
export async function spawnAgent(
  options: AgentSpawnOptions,
  parentSession: Session
): Promise<AgentResult> {
  const agentType = options.agentType || 'claude';
  const allowedTools = AGENT_TOOL_SETS[agentType];

  // 1. Create a filtered tool registry for this agent
  const agentRegistry = new ToolRegistry();
  for (const toolName of allowedTools) {
    const tool = parentSession.toolRegistry.get(toolName);
    if (tool) {
      agentRegistry.register(tool);
    }
  }

  // 2. Create an isolated session (fresh messages, no memory)
  const agentSession = new Session(
    agentRegistry,
    parentSession.provider,
    parentSession.workingDirectory
  );
  agentSession.maxTurns = 25; // Sub-agents get fewer turns

  // Don't inject memory for sub-agents — they're task-focused
  agentSession.memoryIndex = {
    getContextString: () => '',
    getAll: () => [],
    add: () => {},
    remove: () => {},
    find: () => undefined,
  } as any;

  // 3. Build the agent-specific system prompt
  // (Overrides the default session prompt for this agent type)
  const agentPrompt = buildAgentPrompt(options, agentType);
  agentSession.messages = [
    {
      role: 'user',
      content: [{ type: 'text', text: agentPrompt }],
    },
  ];

  // 4. Run the agent's loop
  let turnResult;
  try {
    turnResult = await runAgentLoop(agentSession, options);
  } catch (error) {
    return {
      text: '',
      toolCallsMade: 0,
      completed: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  // 5. Extract final text from the conversation
  const finalText = extractFinalText(agentSession.messages);

  // 6. If schema was requested, validate structured output
  let structuredOutput: unknown = undefined;
  if (options.schema && finalText) {
    structuredOutput = tryExtractJSON(finalText);
  }

  return {
    text: finalText,
    structuredOutput,
    toolCallsMade: turnResult.toolCallsMade,
    completed: turnResult.completed,
    error: turnResult.error,
  };
}

/**
 * Run the agent's internal loop (simplified from the main loop).
 */
async function runAgentLoop(
  session: Session,
  _options: AgentSpawnOptions
): Promise<{ toolCallsMade: number; completed: boolean; error?: string }> {
  let turnCount = 0;
  let totalToolCalls = 0;

  while (turnCount < session.maxTurns) {
    turnCount++;

    // Build request
    const request = {
      system: session.buildSystemPrompt(),
      messages: session.messages,
      tools: session.toolRegistry.getToolDefinitions(),
    };

    // Call LLM
    const response = await session.provider.send(request);

    // Add assistant message
    const assistantMsg: Message = {
      role: 'assistant',
      content: response.content,
    };
    session.addMessage(assistantMsg);

    // Check if done
    if (response.stop_reason === 'end_turn' || response.stop_reason === 'max_tokens') {
      return { toolCallsMade: totalToolCalls, completed: true };
    }

    // Execute tool_use blocks
    const toolUseBlocks = response.content.filter((b) => b.type === 'tool_use');
    if (toolUseBlocks.length === 0) {
      return { toolCallsMade: totalToolCalls, completed: true };
    }

    const toolResults: any[] = [];
    for (const toolUse of toolUseBlocks) {
      totalToolCalls++;

      const execResult = await session.toolRegistry.execute(
        toolUse.name,
        toolUse.input,
        {
          workingDirectory: session.workingDirectory,
          homeDirectory: process.env.HOME || '/tmp',
          sessionId: session.sessionId,
          planMode: false,
          platform: session.environment.platform,
          shell: session.environment.shell,
        }
      );

      toolResults.push({
        type: 'tool_result',
        tool_use_id: toolUse.id,
        content: execResult.content,
        is_error: execResult.is_error,
      });
    }

    // Add tool results
    session.addMessage({
      role: 'user',
      content: toolResults,
    });
  }

  return {
    toolCallsMade: totalToolCalls,
    completed: false,
    error: `Agent exceeded max turns (${session.maxTurns})`,
  };
}

/**
 * Build a focused system prompt for the agent type.
 */
function buildAgentPrompt(
  options: AgentSpawnOptions,
  agentType: AgentType
): string {
  const base = `You are a sub-agent of type "${agentType}". Your task:\n\n${options.prompt}\n\n`;

  const guidance: Record<AgentType, string> = {
    claude:
      base +
      'You have full tool access. Complete the task efficiently and return your findings. ' +
      'Your final message is the return value — be concise and return raw data if applicable.',
    Explore:
      base +
      'You are a read-only search agent. Search broadly using Read, Glob, Grep, WebFetch, and WebSearch. ' +
      'Return a structured summary of your findings.',
    Plan:
      base +
      'You are a software architect agent. Analyze the problem, explore the codebase, and design a detailed ' +
      'implementation plan. Consider trade-offs and identify critical files.',
    'general-purpose':
      base +
      'You are a general-purpose agent. Handle complex multi-step tasks. ' +
      'Your final message is the return value.',
    'claude-code-guide':
      base +
      'You are a documentation specialist. Answer questions about Claude Code features and patterns. ' +
      'Use Read and WebFetch to find documentation.',
  };

  return guidance[agentType];
}

/**
 * Extract the final text response from the conversation.
 */
function extractFinalText(messages: Message[]): string {
  // Get the last assistant message
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') {
      const textBlocks = messages[i].content.filter((b) => b.type === 'text');
      if (textBlocks.length > 0) {
        return textBlocks.map((b: any) => b.text).join('\n');
      }
    }
  }
  return '';
}

/**
 * Try to extract JSON from a text string (structured output).
 */
function tryExtractJSON(text: string): unknown {
  try {
    // Try direct parse
    return JSON.parse(text);
  } catch {
    // Try to find JSON block in markdown
    const match = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (match) {
      try {
        return JSON.parse(match[1]);
      } catch {
        // ignore
      }
    }
    return undefined;
  }
}
