/**
 * Real LLM Provider stubs — swap in real API keys to use actual LLMs.
 *
 * These are the extension points where you swap in real API calls
 * once you want to go beyond the mock LLM. Each implements the
 * LLMProvider interface from llm/provider.ts.
 *
 * Usage:
 *   import { AnthropicProvider } from './llm/anthropic.js';
 *   const session = new Session(registry, new AnthropicProvider(apiKey));
 */

import { LLMProvider } from './provider.js';
import { LLMRequest, LLMResponse } from '../types/messages.js';

/**
 * Anthropic (Claude) provider stub.
 * Replace with real Anthropic SDK calls.
 *
 * npm install @anthropic-ai/sdk
 */
export class AnthropicProvider implements LLMProvider {
  model = 'claude-sonnet-4-6';

  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async send(request: LLMRequest): Promise<LLMResponse> {
    // TODO: Replace with real Anthropic API call
    // const anthropic = new Anthropic({ apiKey: this.apiKey });
    // const response = await anthropic.messages.create({
    //   model: this.model,
    //   system: request.system,
    //   messages: request.messages,
    //   tools: request.tools,
    //   max_tokens: 4096,
    // });
    throw new Error(
      'AnthropicProvider is a stub. Install @anthropic-ai/sdk and replace this with real API calls.'
    );
  }

  countTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }
}

/**
 * OpenAI provider stub.
 * Replace with real OpenAI SDK calls.
 *
 * npm install openai
 */
export class OpenAIProvider implements LLMProvider {
  model = 'gpt-4o';

  private apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async send(request: LLMRequest): Promise<LLMResponse> {
    // TODO: Replace with real OpenAI API call
    // const openai = new OpenAI({ apiKey: this.apiKey });
    // const response = await openai.chat.completions.create({ ... });
    throw new Error(
      'OpenAIProvider is a stub. Install openai and replace this with real API calls.'
    );
  }

  countTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }
}
