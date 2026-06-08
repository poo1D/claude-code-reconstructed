/**
 * Tool interface — the core abstraction in the harness.
 *
 * Every tool the LLM can invoke implements this interface.
 * The pattern mirrors Claude Code's internal tool definitions:
 * - JSON Schema for the LLM to understand parameters
 * - An execute method the harness calls after permission checks
 * - Metadata about what the tool does and whether it's safe
 */

import { ToolDefinition, ToolExecutionResult } from '../types/messages.js';

/**
 * The result of validating a tool's input against its JSON Schema.
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * The base interface every tool must implement.
 *
 * In Claude Code, tools like Bash, Read, Write, Edit, Agent, etc.
 * all follow this pattern — they expose a JSON Schema for the LLM
 * and an execute() method for the harness to call.
 */
export interface Tool {
  /** Unique tool name (e.g. "Read", "Bash", "Write", "Edit") */
  name: string;

  /** Human-readable description shown to the LLM in the system prompt */
  description: string;

  /** JSON Schema for input parameters — tells the LLM how to call this tool */
  input_schema: ToolDefinition['input_schema'];

  /**
   * Execute the tool with the given input parameters.
   *
   * In Claude Code, this is where:
   * 1. Input validation happens
   * 2. The actual operation is performed
   * 3. Results are formatted for display AND for the LLM
   *
   * @param input - The parsed arguments from the LLM's tool_use block
   * @param context - Execution context (working dir, session state, etc.)
   */
  execute(
    input: Record<string, unknown>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionResult>;

  /**
   * Whether this tool requires sandboxing.
   * Bash has this as true, Read has it as false.
   */
  requiresSandbox: boolean;

  /**
   * Whether this tool needs explicit user permission before executing.
   * In Claude Code, dangerous tools (Bash, Write, Edit) need permission;
   * read-only tools (Read, Glob, Grep) typically don't.
   */
  requiresPermission: boolean;
}

/**
 * Execution context passed to every tool invocation.
 * Mirrors the context Claude Code passes: working directory,
 * session state, and environment info.
 */
export interface ToolExecutionContext {
  /** The current working directory */
  workingDirectory: string;

  /** The user's home directory (for path resolution) */
  homeDirectory: string;

  /** The current session ID */
  sessionId: string;

  /** Whether we're in plan/read-only mode */
  planMode: boolean;

  /** The operating system */
  platform: string;

  /** The user's shell */
  shell: string;

  /** Permission callback — the tool can ask for elevated access */
  requestPermission?: (toolName: string, input: Record<string, unknown>) => Promise<boolean>;
}

/**
 * Create a standard Anthropic-style tool definition from a Tool instance.
 */
export function toToolDefinition(tool: Tool): ToolDefinition {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: tool.input_schema,
  };
}

/**
 * Validate tool input against its JSON Schema.
 * Simple validation — checks required fields and types.
 */
export function validateInput(
  schema: Tool['input_schema'],
  input: Record<string, unknown>
): ValidationResult {
  const errors: string[] = [];

  // Check required fields
  if (schema.required) {
    for (const field of schema.required) {
      if (!(field in input) || input[field] === undefined || input[field] === null) {
        errors.push(`Missing required field: "${field}"`);
      }
    }
  }

  // Check types for provided fields
  for (const [field, value] of Object.entries(input)) {
    const prop = schema.properties[field];
    if (!prop) continue; // skip unknown fields (lenient)

    if (value === undefined || value === null) continue;

    const actualType = Array.isArray(value) ? 'array' : typeof value;
    const expectedType = prop.type;

    // Simple type checking
    if (expectedType === 'string' && actualType !== 'string') {
      errors.push(`Field "${field}": expected string, got ${actualType}`);
    }
    if (expectedType === 'number' && actualType !== 'number') {
      errors.push(`Field "${field}": expected number, got ${actualType}`);
    }
    if (expectedType === 'boolean' && actualType !== 'boolean') {
      errors.push(`Field "${field}": expected boolean, got ${actualType}`);
    }
    if (expectedType === 'array' && !Array.isArray(value)) {
      errors.push(`Field "${field}": expected array, got ${actualType}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
