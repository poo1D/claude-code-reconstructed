/**
 * LLM Provider interface — the abstract boundary between the harness and any LLM.
 *
 * Claude Code uses the Anthropic Messages API internally. This interface
 * mirrors that shape so we can:
 * 1. Mock it for learning (zero cost)
 * 2. Swap in a real Anthropic provider later
 * 3. Add OpenAI, Gemini, or other backends
 */

import { LLMRequest, LLMResponse } from '../types/messages.js';

/**
 * The LLM Provider interface.
 * Any provider (mock, Anthropic, OpenAI, etc.) implements this.
 */
export interface LLMProvider {
  /** The model identifier (e.g. "claude-sonnet-4-6", "mock") */
  readonly model: string;

  /**
   * Send a request to the LLM and get a response.
   *
   * The response may contain:
   * - Text blocks (plain text reply)
   * - Tool use blocks (the model wants to call a tool)
   *
   * The harness handles the tool_use → tool_result → next call loop.
   */
  send(request: LLMRequest): Promise<LLMResponse>;

  /**
   * Count tokens in the given text.
   * Used for context window management.
   */
  countTokens(text: string): number;
}
