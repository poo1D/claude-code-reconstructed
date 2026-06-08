/**
 * ToolRegistry — the central directory of all tools available to the LLM.
 *
 * Claude Code's tool registry:
 * - Holds all registered Tool instances
 * - Generates the full Anthropic-style tool definitions for the LLM
 * - Routes incoming tool_use blocks to the correct tool
 * - Validates inputs and wraps execution results
 */

import { Tool, ToolExecutionContext, validateInput, toToolDefinition } from './types.js';
import { ToolDefinition, ToolExecutionResult } from '../types/messages.js';

export class ToolRegistry {
  /** Map of tool name → Tool instance */
  private tools: Map<string, Tool> = new Map();

  /**
   * Register a tool. Called during harness initialization.
   * In Claude Code, tools are registered at startup — Bash, Read,
   * Write, Edit, Agent, Task*, etc. — and the full set is sent
   * to the LLM in the system prompt.
   */
  register(tool: Tool): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Tool "${tool.name}" is already registered`);
    }
    this.tools.set(tool.name, tool);
  }

  /**
   * Get a single tool by name.
   */
  get(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  /**
   * Check if a tool is registered.
   */
  has(name: string): boolean {
    return this.tools.has(name);
  }

  /**
   * Get all registered tool names.
   */
  listNames(): string[] {
    return Array.from(this.tools.keys());
  }

  /**
   * Get the full Anthropic-style tool definitions for all registered tools.
   * This is what gets injected into the system prompt so the LLM knows
   * what tools it can call.
   */
  getToolDefinitions(): ToolDefinition[] {
    return Array.from(this.tools.values()).map(toToolDefinition);
  }

  /**
   * Execute a tool call from the LLM.
   *
   * This is the central dispatch method. In Claude Code's loop:
   * 1. Parse the tool_use block from the assistant message
   * 2. Look up the tool in the registry
   * 3. Validate inputs against the tool's JSON Schema
   * 4. Execute the tool
   * 5. Return the result as a ToolResultBlock
   *
   * @param toolName - The tool name from the LLM's tool_use block
   * @param input - The parsed input arguments
   * @param context - Execution context
   * @returns The formatted execution result
   */
  async execute(
    toolName: string,
    input: Record<string, unknown>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const tool = this.tools.get(toolName);

    if (!tool) {
      return {
        tool_use_id: '',
        output: `Error: Unknown tool "${toolName}"`,
        content: `Unknown tool: "${toolName}". Available tools: ${this.listNames().join(', ')}`,
        is_error: true,
      };
    }

    // Validate input against the tool's JSON Schema
    const validation = validateInput(tool.input_schema, input);
    if (!validation.valid) {
      return {
        tool_use_id: '',
        output: `Error: Invalid input for "${toolName}":\n${validation.errors.join('\n')}`,
        content: `Invalid input for tool "${toolName}": ${validation.errors.join('; ')}`,
        is_error: true,
      };
    }

    // Check plan mode restriction — in plan mode, only read-only tools allowed
    if (context.planMode && tool.name !== 'Read' && tool.name !== 'Glob' && tool.name !== 'Grep') {
      return {
        tool_use_id: '',
        output: `Plan mode: tool "${toolName}" is not available (read-only mode)`,
        content: `Plan mode restriction: "${toolName}" requires write access. Only read-only tools are available in plan mode.`,
        is_error: true,
      };
    }

    // Execute the tool
    try {
      return await tool.execute(input, context);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        tool_use_id: '',
        output: `Error executing "${toolName}": ${errorMessage}`,
        content: `Tool "${toolName}" execution failed: ${errorMessage}`,
        is_error: true,
      };
    }
  }

  /**
   * Get all tools that can cause side effects.
   * Used by the permission system to know which tools need checking.
   */
  getDangerousTools(): Tool[] {
    return Array.from(this.tools.values()).filter((t) => t.requiresPermission);
  }

  /**
   * Get all read-only tools.
   * Used in plan mode to restrict the tool set.
   */
  getReadOnlyTools(): Tool[] {
    return Array.from(this.tools.values()).filter((t) => !t.requiresPermission);
  }
}
