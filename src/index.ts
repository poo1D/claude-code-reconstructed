#!/usr/bin/env node
/**
 * Claude Code Reconstructed — CLI Entry Point
 *
 * This is the main entry point that wires everything together:
 * - Tool registry with core tools (Bash, Read, Write, Edit)
 * - Mock LLM provider (for learning without API costs)
 * - Session management
 * - The core agent loop
 * - Interactive readline interface
 *
 * Usage:
 *   npm run build && npm start
 *   npm run dev  # for development with ts-node
 */

import * as readline from 'readline';
import { ToolRegistry } from './tools/registry.js';
import { ReadTool } from './tools/read.js';
import { WriteTool } from './tools/write.js';
import { EditTool } from './tools/edit.js';
import { BashTool } from './tools/bash.js';
import { MemoryWriteTool, MemoryReadTool } from './tools/memory.js';
import { AgentTool } from './tools/agent.js';
import {
  TaskCreateTool,
  TaskUpdateTool,
  TaskListTool,
  TaskGetTool,
  TaskOutputTool,
  TaskStopTool,
} from './tools/task-tools.js';
import { EnterPlanModeTool, ExitPlanModeTool } from './plan-mode/manager.js';
import { CronCreateTool, CronDeleteTool, CronListTool, CronScheduler } from './scheduling/cron.js';
import { MonitorTool, MonitorManager } from './scheduling/monitor.js';
import { MockLLMProvider } from './llm/mock.js';
import { Session } from './harness/session.js';
import { runLoop, displayResponse } from './harness/loop.js';

// ── Banner ─────────────────────────────────────────────────────

const BANNER = `
╔══════════════════════════════════════════════════════════════╗
║          Claude Code Harness — Reconstructed                ║
║                                                              ║
║  A faithful architectural reproduction for learning how     ║
║  agentic CLI tools work under the hood.                      ║
║                                                              ║
║  Mock LLM enabled — no API costs, just learning.            ║
║  Type /help for available commands.                         ║
╚══════════════════════════════════════════════════════════════╝
`;

const HELP = `
Available Commands:
  /help          Show this help message
  /tools         List all available tools
  /skills        List registered skills
  /plan          Enter plan mode (read-only)
  /exit-plan     Exit plan mode
  /reset         Reset the conversation
  /exit, /quit   Exit the program

Or just type naturally — the mock LLM will try to help!
Examples:
  read package.json
  run npm test
  write a new file hello.ts with console.log('hello')
  git status
`;

// ── Initialization ─────────────────────────────────────────────

function initialize(rl: readline.Interface): { session: Session; mockLLM: MockLLMProvider } {
  // 1. Create tool registry and register core tools
  const registry = new ToolRegistry();
  registry.register(new ReadTool());
  registry.register(new WriteTool());
  registry.register(new EditTool());
  registry.register(new BashTool());

  // 2. Create mock LLM provider
  const mockLLM = new MockLLMProvider();

  // 3. Create session
  const session = new Session(registry, mockLLM);

  // 4. Register tools that need session context
  registry.register(new MemoryWriteTool(session.memoryStore, session.memoryIndex));
  registry.register(new MemoryReadTool(session.memoryStore));
  registry.register(new AgentTool(() => session));
  registry.register(new TaskCreateTool(session.taskStore));
  registry.register(new TaskUpdateTool(session.taskStore));
  registry.register(new TaskListTool(session.taskStore));
  registry.register(new TaskGetTool(session.taskStore));
  registry.register(new TaskOutputTool(session.taskStore));
  registry.register(new TaskStopTool(session.taskStore));

  // Phase 6 tools
  registry.register(new EnterPlanModeTool(() => session));
  registry.register(new ExitPlanModeTool(() => session));
  registry.register(new CronCreateTool(session.cronScheduler));
  registry.register(new CronDeleteTool(session.cronScheduler));
  registry.register(new CronListTool(session.cronScheduler));
  registry.register(new MonitorTool(session.monitorManager));

  // 5. Register built-in skills
  registerBuiltinSkills(session);

  // 6. Setup permission prompt callback
  session.permissionEngine.onAsk(async (toolName, input) => {
    return askPermission(rl, toolName, input);
  });

  return { session, mockLLM };
}

// ── Permission Prompt ─────────────────────────────────────────

async function askPermission(
  rl: readline.Interface,
  toolName: string,
  input: Record<string, unknown>
): Promise<{ allowed: boolean; remember: boolean }> {
  return new Promise((resolve) => {
    // Display what's being requested
    const inputPreview = JSON.stringify(input, null, 2);
    console.log(`\n  🔐 Permission required: ${toolName}`);
    console.log(`  Input: ${inputPreview.substring(0, 200)}`);

    const askPrompt = `\n  Allow? [y]es / [a]lways allow / [n]o: `;

    rl.question(askPrompt, (answer: string) => {
      const trimmed = answer.trim().toLowerCase();

      if (trimmed === 'a' || trimmed === 'always') {
        resolve({ allowed: true, remember: true });
      } else if (trimmed === 'y' || trimmed === 'yes') {
        resolve({ allowed: true, remember: false });
      } else {
        resolve({ allowed: false, remember: false });
      }
    });
  });
}

// ── Main ───────────────────────────────────────────────────────

async function main() {
  // Create readline interface
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: '\n> ',
  });

  const { session, mockLLM } = initialize(rl);

  console.log(BANNER);
  console.log(`Working directory: ${session.workingDirectory}`);
  console.log(`Platform: ${session.environment.platform}`);
  console.log(`Shell: ${session.environment.shell}`);
  console.log(`Tools loaded: ${session.toolRegistry.listNames().join(', ')}`);
  console.log(`Mode: ${session.mode}`);
  console.log('\nType /help to see available commands.\n');

  rl.prompt();

  rl.on('line', async (line: string) => {
    const input = line.trim();

    if (!input) {
      rl.prompt();
      return;
    }

    // ── Slash Commands ────────────────────────────────

    if (input.startsWith('/')) {
      const handled = await handleCommand(input, session, mockLLM, rl);
      if (!handled) {
        rl.prompt();
      }
      return;
    }

    // ── Normal Input — Run the Agent Loop ─────────────

    console.log(`\n🧠 Processing: "${input.substring(0, 60)}${input.length > 60 ? '...' : ''}"`);

    try {
      const result = await runLoop(input, session);

      if (result.error) {
        console.log(`\n⚠️  ${result.error}`);
      }

      if (result.toolCallsMade > 0) {
        console.log(`\n📊 ${result.toolCallsMade} tool call(s) made this turn.`);
      }

      // Display the assistant's text response
      displayResponse(result.messages);
    } catch (err) {
      console.error('\n❌ Unexpected error:', err);
    }

    rl.prompt();
  });

  rl.on('close', () => {
    console.log('\n👋 Goodbye!\n');
    process.exit(0);
  });
}

// ── Command Handler ────────────────────────────────────────────

async function handleCommand(
  input: string,
  session: Session,
  mockLLM: MockLLMProvider,
  rl: readline.Interface
): Promise<boolean> {
  const [cmd, ...args] = input.split(/\s+/);

  switch (cmd.toLowerCase()) {
    case '/help':
      console.log(HELP);
      return true;

    case '/tools':
      console.log('\nAvailable tools:');
      for (const tool of session.toolRegistry.getToolDefinitions()) {
        console.log(`  📎 ${tool.name}: ${tool.description}`);
      }
      return true;

    case '/plan':
      session.enterPlanMode();
      console.log('\n📋 Entered plan mode — only read-only tools available.');
      return true;

    case '/exit-plan':
      session.exitPlanMode();
      console.log('\n🔓 Exited plan mode — all tools available.');
      return true;

    case '/reset':
      session.reset();
      mockLLM.reset();
      console.log('\n🔄 Conversation reset.');
      return true;

    case '/skills':
      console.log('\nRegistered skills:');
      for (const skill of session.skillRegistry.listAll()) {
        console.log(`  ⚡ /${skill.name}: ${skill.description}`);
      }
      return true;

    case '/exit':
    case '/quit':
      rl.close();
      return true;

    default: {
      // Check if it's a registered skill
      const skillName = cmd.replace('/', '');
      if (session.skillRegistry.has(skillName)) {
        const result = await session.skillRegistry.execute(skillName, args.join(' '), session);
        console.log(`\n⚡ Skill /${skillName}:\n${result}`);
        return true;
      }
      console.log(`\nUnknown command: ${cmd}. Type /help for available commands.`);
      return true;
    }
  }
}

// ── Built-in Skills ──────────────────────────────────────────

function registerBuiltinSkills(session: Session): void {
  session.skillRegistry.register({
    name: 'echo',
    description: 'Echo back the given arguments',
    handler: async (args: string) => {
      return args || '(no arguments)';
    },
  });

  session.skillRegistry.register({
    name: 'status',
    description: 'Show session status and stats',
    handler: async (_args: string, s: Session) => {
      const lines = [
        `Session: ${s.sessionId}`,
        `Mode: ${s.mode}`,
        `Messages: ${s.messages.length}`,
        `Tools: ${s.toolRegistry.listNames().join(', ')}`,
        `Memory entries: ${s.memoryIndex.getAll().length}`,
        `Tasks: ${s.taskStore.getAll().length}`,
        `Cron jobs: ${s.cronScheduler.list().length}`,
      ];
      return lines.join('\n');
    },
  });

  session.skillRegistry.register({
    name: 'memory-list',
    description: 'List all stored memories',
    handler: async (_args: string, s: Session) => {
      const entries = s.memoryIndex.getAll();
      if (entries.length === 0) return 'No memories stored.';
      return entries.map((e) => `- [${e.title}](${e.filename}) — ${e.hook}`).join('\n');
    },
  });
}

// ── Run ────────────────────────────────────────────────────────

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
