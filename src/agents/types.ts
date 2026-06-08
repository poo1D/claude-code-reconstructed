/**
 * Agent types — modelled on Claude Code's sub-agent system.
 *
 * Claude Code supports multiple agent types, each with different
 * tool sets and capabilities:
 *
 * - "claude" (default): Catch-all for any task. Full tool access.
 * - "Explore": Read-only search agent for broad fan-out searches.
 * - "Plan": Software architect agent for designing implementation plans.
 * - "general-purpose": General-purpose agent for complex multi-step tasks.
 * - "claude-code-guide": Specialist for Claude Code documentation questions.
 */

/** Supported agent types. */
export type AgentType =
  | 'claude'
  | 'Explore'
  | 'Plan'
  | 'general-purpose'
  | 'claude-code-guide';

/** Supported model tiers (simulated). */
export type ModelTier = 'sonnet' | 'opus' | 'haiku';

/** Options for spawning an agent. */
export interface AgentSpawnOptions {
  /** Short (3-5 word) description of the task */
  description: string;
  /** The task prompt for the agent */
  prompt: string;
  /** Agent type (defaults to 'claude') */
  agentType?: AgentType;
  /** Model override (optional) */
  model?: ModelTier;
  /** Run in background, return immediately with a task ID */
  runInBackground?: boolean;
  /** JSON Schema for structured output (forces agent to output validated data) */
  schema?: Record<string, unknown>;
}

/** The result returned by an agent after completion. */
export interface AgentResult {
  /** The agent's final text response */
  text: string;
  /** Structured data if schema was provided */
  structuredOutput?: unknown;
  /** Number of tool calls made */
  toolCallsMade: number;
  /** Whether the agent completed normally */
  completed: boolean;
  /** Error if agent failed */
  error?: string;
}

/**
 * Tool sets available to each agent type.
 * Claude Code restricts tools based on agent type — e.g.,
 * Explore agents only get read-only tools.
 */
export const AGENT_TOOL_SETS: Record<AgentType, string[]> = {
  claude: ['Read', 'Write', 'Edit', 'Bash', 'MemoryRead', 'MemoryWrite', 'Agent', 'WebFetch', 'WebSearch'],
  Explore: ['Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'LSP'],
  Plan: ['Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch'],
  'general-purpose': ['Read', 'Write', 'Edit', 'Bash', 'MemoryRead', 'MemoryWrite', 'Agent'],
  'claude-code-guide': ['Read', 'WebFetch', 'WebSearch'],
};
