/**
 * The Core Agent Loop — the heart of the harness.
 *
 * This is the most important file in the entire project. It implements
 * the exact same loop Claude Code uses:
 *
 *   User Input → Context Assembly → LLM Call →
 *     ┌─ stop_reason="end_turn" → Display text → Wait for next input
 *     └─ stop_reason="tool_use"  → Execute tools → Create tool_result →
 *          Add to conversation → LLM Call (repeat)
 *
 * Claude Code runs this loop for every user message until the LLM
 * decides it's done (stop_reason: "end_turn") or we hit max_turns.
 */

import { Session } from './session.js';
import {
  Message,
  ContentBlock,
  ToolUseBlock,
  ToolResultBlock,
  LLMResponse,
  ToolExecutionResult,
} from '../types/messages.js';
import { ToolExecutionContext } from '../tools/types.js';
import * as os from 'os';

/**
 * The result of running the harness loop for one user input.
 */
export interface TurnResult {
  /** Final messages added to the conversation this turn */
  messages: Message[];
  /** Total tool calls made this turn */
  toolCallsMade: number;
  /** Whether the turn completed normally */
  completed: boolean;
  /** Error if the turn failed */
  error?: string;
}

/**
 * Run the core agent loop for a single user input.
 *
 * This is where the magic happens:
 * 1. Add user message to the conversation
 * 2. Call the LLM
 * 3. If tool_use → execute tools → add tool_result → go to 2
 * 4. If end_turn → display text → finish
 *
 * @param userInput - The raw text from the user
 * @param session - The current session state
 * @returns The turn result with all new messages
 */
export async function runLoop(
  userInput: string,
  session: Session
): Promise<TurnResult> {
  const newMessages: Message[] = [];
  let toolCallsMade = 0;

  // Build the initial user message
  const userMessage: Message = {
    role: 'user',
    content: [{ type: 'text', text: userInput }],
  };
  session.addMessage(userMessage);
  newMessages.push(userMessage);

  // Build the execution context for tools
  const toolContext: ToolExecutionContext = {
    workingDirectory: session.workingDirectory,
    homeDirectory: os.homedir(),
    sessionId: session.sessionId,
    planMode: session.mode === 'plan',
    platform: session.environment.platform,
    shell: session.environment.shell,
  };

  let turnCount = 0;

  // The main loop — keep calling the LLM until it's satisfied
  while (turnCount < session.maxTurns) {
    turnCount++;

    // 1. Build the request
    const request = {
      system: session.buildSystemPrompt(),
      messages: session.messages,
      tools: session.toolRegistry.getToolDefinitions(),
    };

    // 2. Call the LLM
    let response: LLMResponse;
    try {
      response = await session.provider.send(request);
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      return {
        messages: newMessages,
        toolCallsMade,
        completed: false,
        error: `LLM call failed: ${errMsg}`,
      };
    }

    // 3. Create assistant message from response
    const assistantMessage: Message = {
      role: 'assistant',
      content: response.content,
    };
    session.addMessage(assistantMessage);
    newMessages.push(assistantMessage);

    // 4. Check stop reason
    if (response.stop_reason === 'end_turn' || response.stop_reason === 'max_tokens') {
      // LLM is done — display text blocks to user
      return {
        messages: newMessages,
        toolCallsMade,
        completed: true,
      };
    }

    // 5. stop_reason === 'tool_use' — extract and execute tools
    const toolUseBlocks = response.content.filter(
      (block): block is ToolUseBlock => block.type === 'tool_use'
    );

    if (toolUseBlocks.length === 0) {
      // No tool_use blocks but stop_reason says tool_use — edge case
      return {
        messages: newMessages,
        toolCallsMade,
        completed: true,
      };
    }

    // 6. Execute each tool call (with permission checks)
    const toolResults: ToolResultBlock[] = [];

    for (const toolUse of toolUseBlocks) {
      toolCallsMade++;

      // Look up the tool to check if it needs permission
      const tool = session.toolRegistry.get(toolUse.name);
      const isDangerous = tool?.requiresPermission ?? true;

      // ── Permission Check (Phase 2) ───────────────────
      let execResult: ToolExecutionResult;

      const permission = await session.permissionEngine.check(
        toolUse.name,
        toolUse.input,
        isDangerous
      );

      if (!permission.allowed) {
        // Permission denied — create an error result
        execResult = {
          tool_use_id: toolUse.id,
          output: `Permission denied: ${permission.reason || 'Tool execution blocked'}`,
          content: `Tool "${toolUse.name}" was blocked by permission system: ${permission.reason || 'denied'}`,
          is_error: true,
        };
        console.log(`  🚫 ${toolUse.name}: Permission denied`);
      } else {
        // Execute the tool through the registry
        execResult = await session.toolRegistry.execute(
          toolUse.name,
          toolUse.input,
          toolContext
        );

        // Display execution summary (Claude Code style)
        if (toolUse.name !== 'Read' || execResult.is_error) {
          const icon = execResult.is_error ? '❌' : '✓';
          const preview =
            execResult.output.length > 200
              ? execResult.output.substring(0, 200) + '...'
              : execResult.output;
          console.log(`  ${icon} ${toolUse.name}: ${preview.split('\n')[0]}`);
        }
      }

      // Create a tool_result block to send back to the LLM
      const resultBlock: ToolResultBlock = {
        type: 'tool_result',
        tool_use_id: toolUse.id,
        content: execResult.content,
        is_error: execResult.is_error,
      };

      toolResults.push(resultBlock);
    }

    // 7. Add tool results as a user message (Anthropic API convention)
    const toolResultMessage: Message = {
      role: 'user',
      content: toolResults,
    };
    session.addMessage(toolResultMessage);
    newMessages.push(toolResultMessage);

    // Loop back to step 2 — let the LLM process the tool results
  }

  // Hit max_turns — force stop
  return {
    messages: newMessages,
    toolCallsMade,
    completed: false,
    error: `Exceeded maximum turns (${session.maxTurns})`,
  };
}

/**
 * Format and display the final text response to the user.
 */
export function displayResponse(messages: Message[]): void {
  for (const msg of messages) {
    if (msg.role === 'assistant') {
      for (const block of msg.content) {
        if (block.type === 'text') {
          console.log('\n' + block.text);
        }
      }
    }
  }
}
