/**
 * Session — manages the state for a single harness conversation.
 *
 * Claude Code's session tracks:
 * - Conversation history (messages array)
 * - The tool registry
 * - The LLM provider
 * - Working directory
 * - Mode (default / plan)
 * - Environment info (OS, shell, etc.)
 * - Memory store + index (persistent across sessions)
 */

import { Message, EnvironmentInfo, SessionMode } from '../types/messages.js';
import { ToolRegistry } from '../tools/registry.js';
import { LLMProvider } from '../llm/provider.js';
import { PermissionEngine } from '../permissions/engine.js';
import { MemoryStore } from '../memory/store.js';
import { MemoryIndex } from '../memory/index.js';
import { TaskStore } from '../tasks/store.js';
import { CronScheduler } from '../scheduling/cron.js';
import { MonitorManager } from '../scheduling/monitor.js';
import { SkillRegistry } from '../skills/registry.js';
import * as os from 'os';

export class Session {
  /** The conversation history */
  messages: Message[] = [];

  /** Available tools */
  toolRegistry: ToolRegistry;

  /** Permission engine */
  permissionEngine: PermissionEngine;

  /** LLM provider */
  provider: LLMProvider;

  /** Memory store (persistent across sessions) */
  memoryStore: MemoryStore;

  /** Memory index (loaded into context) */
  memoryIndex: MemoryIndex;

  /** Task store (in-memory task tracking) */
  taskStore: TaskStore;

  /** Cron scheduler */
  cronScheduler: CronScheduler;

  /** Monitor manager */
  monitorManager: MonitorManager;

  /** Skill registry */
  skillRegistry: SkillRegistry;

  /** Working directory */
  workingDirectory: string;

  /** Current session mode */
  mode: SessionMode = 'default';

  /** Unique session ID */
  sessionId: string;

  /** Environment metadata */
  environment: EnvironmentInfo;

  /** Maximum conversation turns before forced stop */
  maxTurns: number = 50;

  constructor(
    toolRegistry: ToolRegistry,
    provider: LLMProvider,
    workingDirectory?: string
  ) {
    this.toolRegistry = toolRegistry;
    this.provider = provider;
    this.workingDirectory = workingDirectory || process.cwd();
    this.permissionEngine = new PermissionEngine(this.workingDirectory);
    this.memoryStore = new MemoryStore(this.workingDirectory);
    this.memoryIndex = new MemoryIndex(this.memoryStore.getIndexPath());
    this.taskStore = new TaskStore();
    this.cronScheduler = new CronScheduler();
    this.monitorManager = new MonitorManager();
    this.skillRegistry = new SkillRegistry();
    this.sessionId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    this.environment = this.detectEnvironment();
  }

  /**
   * Detect the execution environment — mirrors Claude Code's env injection
   * into the system prompt.
   */
  private detectEnvironment(): EnvironmentInfo {
    return {
      os: `${os.type()} ${os.release()}`,
      shell: process.env.SHELL || '/bin/bash',
      workingDirectory: this.workingDirectory,
      date: new Date().toISOString().split('T')[0],
      platform: os.platform(),
    };
  }

  /**
   * Add a message to the conversation history.
   */
  addMessage(message: Message): void {
    this.messages.push(message);
  }

  /**
   * Get the last N messages (useful for context window management).
   */
  getRecentMessages(n: number): Message[] {
    return this.messages.slice(-n);
  }

  /**
   * Enter plan mode — restrict to read-only tools.
   */
  enterPlanMode(): void {
    this.mode = 'plan';
  }

  /**
   * Exit plan mode — restore full tool access.
   */
  exitPlanMode(): void {
    this.mode = 'default';
  }

  /**
   * Build the system prompt — this is what tells the LLM what it is
   * and what tools it has available.
   *
   * Claude Code's system prompt includes:
   * - Base instructions (capabilities, rules, personality)
   * - Environment info (OS, shell, date, etc.)
   * - Tool definitions (JSON Schema for every tool)
   * - Memory context (from MEMORY.md)
   * - Session-specific guidance (plan mode, etc.)
   */
  buildSystemPrompt(): string {
    const env = this.environment;

    const basePrompt = [
      `You are an interactive CLI agent, powered by a reconstructed Claude Code harness.`,
      `Your purpose is to help users with software engineering tasks.`,
      ``,
      `# Environment`,
      `- Working directory: ${env.workingDirectory}`,
      `- Platform: ${env.platform}`,
      `- Shell: ${env.shell}`,
      `- OS: ${env.os}`,
      `- Date: ${env.date}`,
      ``,
      `# Available Tools`,
      `You have access to the following tools. Call them by emitting`,
      `content blocks with type "tool_use":`,
    ].join('\n');

    // List all tools with their descriptions
    const toolDescriptions = this.toolRegistry
      .getToolDefinitions()
      .map((t) => `- **${t.name}**: ${t.description}`)
      .join('\n');

    // Inject memory index (MEMORY.md content)
    const memoryIndexContent = this.memoryIndex.getContextString();
    const memorySection =
      memoryIndexContent.trim() !== '# Memory Index' && memoryIndexContent.trim() !== ''
        ? `\n\n# Memory\n${memoryIndexContent}`
        : '';

    const modeGuidance =
      this.mode === 'plan'
        ? `\n\n# Plan Mode\nYou are in plan mode — only read-only tools are available.`
        : '';

    return basePrompt + '\n' + toolDescriptions + memorySection + modeGuidance;
  }

  /**
   * Reset the session for a fresh conversation.
   * Note: memory persists (it's stored on disk).
   */
  reset(): void {
    this.messages = [];
    this.mode = 'default';
    this.permissionEngine.reset();
  }
}
