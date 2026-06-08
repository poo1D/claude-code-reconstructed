/**
 * Mock LLM Provider — simulates an LLM using pattern matching.
 *
 * This is the key learning tool. Instead of paying for API calls,
 * the mock uses regex patterns on the user's input to decide what
 * tool calls to make. This forces us to build the REAL harness loop
 * (tool_use parsing → execution → tool_result → next call) without
 * needing a real LLM.
 *
 * How it works:
 * 1. User sends input like "read package.json"
 * 2. Mock matches against patterns and generates a tool_use block
 * 3. Harness executes the tool, returns tool_result
 * 4. Mock sees the tool_result and generates a final text response
 * 5. Loop ends with stop_reason: "end_turn"
 */

import { LLMProvider } from './provider.js';
import { LLMRequest, LLMResponse, ContentBlock, ToolUseBlock, ToolResultBlock, Message } from '../types/messages.js';

/**
 * A pattern rule that maps user intent to tool calls.
 */
interface MockRule {
  /** Regex pattern to match against user input */
  pattern: RegExp;
  /** Generate tool_use blocks from the regex match */
  handler: (match: RegExpMatchArray, request: LLMRequest) => ContentBlock[];
}

/**
 * Pre-built patterns that simulate an LLM's tool-use decisions.
 * These mirror the kind of tool calls Claude Code would make
 * for common user requests.
 */
const RULES: MockRule[] = [
  // ── File Reading ────────────────────────────────────────────
  {
    pattern: /read\s+(?:file\s+)?["']?([^"'\n]+)["']?/i,
    handler: (match) => [
      makeToolUse('Read', {
        file_path: guessPath(match[1]),
      }),
    ],
  },
  {
    pattern: /(?:show|display|cat|view)\s+(?:me\s+)?(?:the\s+)?(?:file\s+)?["']?([^"'\n]+)["']?/i,
    handler: (match) => [
      makeToolUse('Read', {
        file_path: guessPath(match[1]),
      }),
    ],
  },
  {
    pattern: /what(?:'s| is)?\s+(?:in|inside)\s+["']?([^"'\n?]+)["']?/i,
    handler: (match) => {
      const path = match[1].trim();
      if (!path.startsWith('/') && !path.startsWith('.')) {
        // Could be a question, not a file reference
        return [makeText(`I'd need to read "${path}" to tell you what's inside. But I don't have a real file system connection right now — I'm a mock LLM.`)];
      }
      return [makeToolUse('Read', { file_path: guessPath(path) })];
    },
  },

  // ── Shell Commands ──────────────────────────────────────────
  {
    pattern: /(?:run|execute)\s+(?:command\s+)?["']?(.+?)["']?\s*$/i,
    handler: (match) => [
      makeToolUse('Bash', {
        command: match[1],
        description: `Run: ${match[1].substring(0, 60)}`,
      }),
    ],
  },
  {
    pattern: /\b(npm\s+(?:install|run|test|build|start|init)\b.*)/i,
    handler: (match) => [
      makeToolUse('Bash', {
        command: match[1],
        description: match[1].substring(0, 80),
      }),
    ],
  },
  {
    pattern: /\b(git\s+(?:status|diff|log|branch|checkout|commit|add|push|pull)\b.*)/i,
    handler: (match) => [
      makeToolUse('Bash', {
        command: match[1],
        description: match[1].substring(0, 80),
      }),
    ],
  },
  {
    pattern: /\b(ls|pwd|whoami|which|echo|cat|head|tail)\s/i,
    handler: (match) => [
      makeToolUse('Bash', {
        command: match[0].trim(),
        description: `Run ${match[1]} command`,
      }),
    ],
  },

  // ── File Writing ────────────────────────────────────────────
  {
    // Match: "write a file PATH with CONTENT" or "create a new file PATH containing CONTENT"
    // Uses non-greedy match for path, stops at " with " or " containing "
    pattern: /(?:write|create|make)\s+(?:a\s+)?(?:new\s+)?file\s+["']?([^"'\n]+?)["']?\s+(?:with|containing)\s+(.+)/i,
    handler: (match) => {
      const filePath = match[1].trim();
      const content = match[2].trim();
      return [
        makeToolUse('Write', {
          file_path: guessPath(filePath),
          content: content || '// New file content',
        }),
      ];
    },
  },
  {
    // Match: "write a file PATH" (no content specified)
    pattern: /(?:write|create|make)\s+(?:a\s+)?(?:new\s+)?file\s+["']?([^"'\n]+?)["']?\s*$/i,
    handler: (match) => [
      makeToolUse('Write', {
        file_path: guessPath(match[1]),
        content: '// New file content',
      }),
    ],
  },

  // ── File Editing ────────────────────────────────────────────
  {
    pattern: /(?:edit|change|update|fix|modify)\s+["']?([^"'\n]+)["']?/i,
    handler: (match) => [
      makeText(
        `I'll need to read "${guessPath(match[1])}" first before I can edit it. ` +
        `This mirrors Claude Code's behavior: you must Read a file before you can Edit it.`
      ),
    ],
  },

  // ── Information / Help ──────────────────────────────────────
  {
    pattern: /^(?:help|what\s+can\s+you\s+do|\?)$/i,
    handler: () => [
      makeText(
        'I can help you with:\n' +
        '- **Read** files (Read tool)\n' +
        '- **Write** new files (Write tool)\n' +
        '- **Edit** existing files (Edit tool)\n' +
        '- **Run** shell commands (Bash tool)\n\n' +
        'Try things like:\n' +
        '- "read package.json"\n' +
        '- "write a new file hello.ts"\n' +
        '- "run npm test"\n' +
        '- "git status"'
      ),
    ],
  },

  // ── Agent Spawning ─────────────────────────────────────────
  {
    pattern: /(?:spawn|launch|run)\s+(?:an?\s+)?(?:agent|subagent)\s+(?:to\s+)?(.+)/i,
    handler: (match) => [
      makeToolUse('Agent', {
        description: `Agent: ${match[1].substring(0, 40)}`,
        prompt: match[1],
        subagent_type: 'general-purpose',
      }),
    ],
  },
  {
    pattern: /search\s+(?:for\s+)?(.+)/i,
    handler: (match) => [
      makeToolUse('Agent', {
        description: `Search: ${match[1].substring(0, 40)}`,
        prompt: `Search the codebase for: ${match[1]}`,
        subagent_type: 'Explore',
      }),
    ],
  },

  // ── Intro / Greeting ────────────────────────────────────────
  {
    pattern: /^(?:hi|hello|hey|yo)\b/i,
    handler: () => [
      makeText(
        'Hello! I\'m a mock LLM running inside a reconstructed Claude Code harness. ' +
        'I respond to your requests by generating tool calls — just like the real thing. ' +
        'Try asking me to read a file, run a command, or write some code!'
      ),
    ],
  },
];

// ── Path Guessing ──────────────────────────────────────────────

/**
 * Guess an absolute path from a potentially relative one.
 * In real Claude Code, this uses the working directory context.
 */
function guessPath(input: string): string {
  const trimmed = input.trim();
  // Already absolute
  if (trimmed.startsWith('/')) return trimmed;
  // Already relative
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) return trimmed;
  // Assume it's in the current project
  return `./${trimmed}`;
}

// ── Tool Use ID Generation ─────────────────────────────────────

let toolUseCounter = 0;

function nextToolUseId(): string {
  toolUseCounter++;
  return `toolu_${String(toolUseCounter).padStart(3, '0')}`;
}

// ── Content Block Factory Functions ────────────────────────────

function makeToolUse(name: string, input: Record<string, unknown>): ToolUseBlock {
  return {
    type: 'tool_use',
    id: nextToolUseId(),
    name,
    input,
  };
}

function makeText(text: string): ContentBlock {
  return {
    type: 'text',
    text,
  };
}

function makeToolResult(toolUseId: string, content: string, isError = false): ToolResultBlock {
  return {
    type: 'tool_result',
    tool_use_id: toolUseId,
    content,
    is_error: isError,
  };
}

// ── The Mock Provider ──────────────────────────────────────────

export class MockLLMProvider implements LLMProvider {
  model = 'mock-claude-code-1.0';

  /**
   * Internal conversation state for multi-turn simulation.
   * Tracks how many tool_use turns we've had so we can eventually stop.
   */
  private turnCount = 0;

  send(request: LLMRequest): Promise<LLMResponse> {
    // Increment turn counter — after 3 turns of tool use, we stop
    this.turnCount++;

    // Get the last user message
    const lastMessage = request.messages[request.messages.length - 1];

    // Check if the last message contains a tool_result
    const hasToolResult = lastMessage?.content.some(
      (block) => block.type === 'tool_result'
    );

    if (hasToolResult) {
      // We've received tool results — decide what to do next
      return Promise.resolve(this.handleToolResults(request));
    }

    // Fresh user input — pattern match to decide tool calls
    return Promise.resolve(this.handleUserInput(request));
  }

  countTokens(text: string): number {
    // Rough token estimate: ~4 chars per token
    return Math.ceil(text.length / 4);
  }

  // ── Private Methods ──────────────────────────────────────────

  /**
   * Handle fresh user input — match against patterns to generate tool calls.
   */
  private handleUserInput(request: LLMRequest): LLMResponse {
    const lastUserMsg = request.messages[request.messages.length - 1];
    const userText = lastUserMsg?.content
      .filter((b): b is { type: 'text'; text: string } => b.type === 'text')
      .map((b) => b.text)
      .join('\n') || '';

    // Try each pattern rule
    for (const rule of RULES) {
      const match = userText.match(rule.pattern);
      if (match) {
        const blocks = rule.handler(match, request);
        const hasToolUse = blocks.some((b) => b.type === 'tool_use');

        return {
          id: `msg_${Date.now()}`,
          model: this.model,
          role: 'assistant',
          content: blocks,
          usage: {
            input_tokens: this.countTokens(userText),
            output_tokens: blocks.reduce((sum, b) => {
              if (b.type === 'text') return sum + this.countTokens(b.text);
              if (b.type === 'tool_use') return sum + this.countTokens(JSON.stringify(b.input));
              return sum;
            }, 0),
          },
          stop_reason: hasToolUse ? 'tool_use' : 'end_turn',
        };
      }
    }

    // No pattern matched — give a helpful default response
    return {
      id: `msg_${Date.now()}`,
      model: this.model,
      role: 'assistant',
      content: [
        makeText(
          `I'm not sure how to handle that request. As a mock LLM, I only understand ` +
          `certain patterns (read files, run commands, write files, etc.). Try:\n` +
          `- "read package.json"\n` +
          `- "run npm test"\n` +
          `- "write a new file hello.ts with console.log('hello')"\n` +
          `- "git status"`
        ),
      ],
      usage: {
        input_tokens: this.countTokens(userText),
        output_tokens: 50,
      },
      stop_reason: 'end_turn',
    };
  }

  /**
   * Handle tool results — decide whether to call more tools or respond with text.
   *
   * In real Claude Code, the LLM receives tool_result blocks and decides:
   * 1. Call another tool (more work needed)
   * 2. Respond with text (task complete)
   *
   * Our mock simulates this by generating a text response after
   * receiving tool results.
   */
  private handleToolResults(request: LLMRequest): LLMResponse {
    // Only extract tool results from the LATEST user message.
    // In Claude Code's loop, each turn's tool results arrive as a single
    // user-role message containing tool_result blocks.
    const results: { name: string; content: string; isError: boolean }[] = [];

    const lastMessage = request.messages[request.messages.length - 1];
    if (lastMessage?.role === 'user') {
      for (const block of lastMessage.content) {
        if (block.type === 'tool_result') {
          const toolUseBlock = this.findToolUseBlock(request, block.tool_use_id);
          results.push({
            name: toolUseBlock?.name || 'unknown',
            content: typeof block.content === 'string' ? block.content : JSON.stringify(block.content),
            isError: block.is_error || false,
          });
        }
      }
    }

    if (results.length === 0) {
      return {
        id: `msg_${Date.now()}`,
        model: this.model,
        role: 'assistant',
        content: [makeText('I received the tool results.')],
        usage: { input_tokens: 0, output_tokens: 10 },
        stop_reason: 'end_turn',
      };
    }

    // Generate a text response summarizing the tool results
    const lines: string[] = [];
    for (const result of results) {
      if (result.isError) {
        lines.push(`The ${result.name} operation failed: ${result.content.substring(0, 200)}`);
      } else {
        const preview = result.content.substring(0, 300);
        lines.push(`Here's the result of the ${result.name} operation:\n\`\`\`\n${preview}\n\`\`\``);
      }
    }

    return {
      id: `msg_${Date.now()}`,
      model: this.model,
      role: 'assistant',
      content: [makeText(lines.join('\n\n'))],
      usage: { input_tokens: 0, output_tokens: this.countTokens(lines.join('\n')) },
      stop_reason: 'end_turn',
    };
  }

  /**
   * Find a tool_use block by its ID across all assistant messages.
   */
  private findToolUseBlock(request: LLMRequest, toolUseId: string): ToolUseBlock | undefined {
    for (const msg of request.messages) {
      if (msg.role === 'assistant') {
        for (const block of msg.content) {
          if (block.type === 'tool_use' && block.id === toolUseId) {
            return block;
          }
        }
      }
    }
    return undefined;
  }

  /**
   * Reset the provider state (between test runs).
   */
  reset(): void {
    this.turnCount = 0;
    toolUseCounter = 0;
  }
}
