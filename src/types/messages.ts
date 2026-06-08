/**
 * Core message types — modelled on the Anthropic Messages API format.
 * Claude Code uses Anthropic-style content blocks internally, even for
 * its own tool-use loop. Reconstructing these types faithfully is the
 * first step to understanding the harness.
 */

// ── Content Blocks ──────────────────────────────────────────────

/** A plain text content block in a message. */
export interface TextBlock {
  type: 'text';
  text: string;
}

/**
 * A tool-use request emitted by the assistant (LLM).
 * In the Anthropic API this is a content block with type "tool_use".
 * Claude Code replicates this pattern exactly in its internal loop.
 */
export interface ToolUseBlock {
  type: 'tool_use';
  /** Unique identifier for this tool call (e.g. "toolu_001") */
  id: string;
  /** The tool name (e.g. "Read", "Bash", "Write") */
  name: string;
  /** The JSON input arguments for the tool */
  input: Record<string, unknown>;
}

/**
 * A tool-result block returned to the LLM after tool execution.
 * This is a user-role content block that tells the model what happened.
 */
export interface ToolResultBlock {
  type: 'tool_result';
  /** Must match the id of the corresponding ToolUseBlock */
  tool_use_id: string;
  /** The result content — can be a string or structured data */
  content: string | unknown;
  /** If true, the tool execution failed (error case) */
  is_error?: boolean;
}

/** Union of all content block types. */
export type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock;

// ── Messages ────────────────────────────────────────────────────

/** Role types matching the Anthropic API. */
export type MessageRole = 'user' | 'assistant';

/**
 * A single message in the conversation.
 *
 * Matches Anthropic's Messages API shape:
 * - user messages contain text and/or tool_result blocks
 * - assistant messages contain text and/or tool_use blocks
 */
export interface Message {
  role: MessageRole;
  content: ContentBlock[];
}

// ── Tool Definition (JSON Schema) ───────────────────────────────

/**
 * JSON Schema for a tool's input parameters.
 * This is the format the LLM uses to decide what arguments to pass.
 */
export interface ToolInputSchema {
  type: 'object';
  properties: Record<string, ToolProperty>;
  required?: string[];
  additionalProperties?: boolean;
}

/** A single property in a tool's input schema. */
export interface ToolProperty {
  type: string;
  description?: string;
  enum?: string[];
  default?: unknown;
  items?: Partial<ToolProperty> & { type: string }; // for array types (description optional on items)
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
  format?: string;
}

/**
 * A tool definition exposed to the LLM.
 * This is the standard Anthropic tool shape.
 */
export interface ToolDefinition {
  /** Tool name (e.g. "Read", "Bash", "Write") */
  name: string;
  /** Human-readable description for the model */
  description: string;
  /** JSON Schema for input parameters */
  input_schema: ToolInputSchema;
}

// ── LLM API Types ───────────────────────────────────────────────

/** A request to the LLM. */
export interface LLMRequest {
  /** The system prompt */
  system: string;
  /** The conversation messages */
  messages: Message[];
  /** Available tool definitions */
  tools: ToolDefinition[];
}

/** A response from the LLM. */
export interface LLMResponse {
  /** The ID of this response / generation */
  id: string;
  /** The model used */
  model: string;
  /** The role (always "assistant") */
  role: 'assistant';
  /** Content blocks — text and/or tool_use */
  content: ContentBlock[];
  /** Token usage */
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
  /** Why the model stopped ("end_turn" or "tool_use") */
  stop_reason: 'end_turn' | 'tool_use' | 'max_tokens';
}

// ── Tool Execution Types ────────────────────────────────────────

/** The result of executing a single tool call. */
export interface ToolExecutionResult {
  /** The tool_use_id this result corresponds to */
  tool_use_id: string;
  /** Human-readable output (shown to user in verbose mode) */
  output: string;
  /** Structured content returned to the LLM */
  content: string | unknown;
  /** Whether the tool execution errored */
  is_error: boolean;
}

// ── Session Types ───────────────────────────────────────────────

/** The current mode of the harness session. */
export type SessionMode = 'default' | 'plan';

/** Information about the execution environment. */
export interface EnvironmentInfo {
  os: string;
  shell: string;
  workingDirectory: string;
  date: string;
  platform: string;
}
