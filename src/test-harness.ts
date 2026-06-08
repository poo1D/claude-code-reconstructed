/**
 * Quick test script — bypasses readline to test the core loop directly.
 * Run with: npx ts-node src/test-harness.ts
 */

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
} from './tools/task-tools.js';
import { MockLLMProvider } from './llm/mock.js';
import { Session } from './harness/session.js';
import { runLoop, displayResponse } from './harness/loop.js';

async function test() {
  // Setup
  const registry = new ToolRegistry();
  registry.register(new ReadTool());
  registry.register(new WriteTool());
  registry.register(new EditTool());
  registry.register(new BashTool());

  const mockLLM = new MockLLMProvider();
  const session = new Session(registry, mockLLM);

  // Register tools that need session context
  registry.register(new MemoryWriteTool(session.memoryStore, session.memoryIndex));
  registry.register(new MemoryReadTool(session.memoryStore));
  registry.register(new AgentTool(() => session));
  registry.register(new TaskCreateTool(session.taskStore));
  registry.register(new TaskUpdateTool(session.taskStore));
  registry.register(new TaskListTool(session.taskStore));
  registry.register(new TaskGetTool(session.taskStore));

  console.log('=== Test 1: Read a file ===');
  const result1 = await runLoop('read package.json', session);
  console.log(`Tool calls: ${result1.toolCallsMade}`);
  console.log(`Completed: ${result1.completed}`);
  if (result1.error) console.log(`Error: ${result1.error}`);
  displayResponse(result1.messages);

  console.log('\n\n=== Test 2: Run a command ===');
  const result2 = await runLoop('git status', session);
  console.log(`Tool calls: ${result2.toolCallsMade}`);
  console.log(`Completed: ${result2.completed}`);
  displayResponse(result2.messages);

  console.log('\n\n=== Test 3: Unknown input ===');
  const result3 = await runLoop('what is the meaning of life', session);
  console.log(`Tool calls: ${result3.toolCallsMade}`);
  console.log(`Completed: ${result3.completed}`);
  displayResponse(result3.messages);

  console.log('\n\n=== Test 4: Help ===');
  const result4 = await runLoop('help', session);
  console.log(`Tool calls: ${result4.toolCallsMade}`);
  console.log(`Completed: ${result4.completed}`);
  displayResponse(result4.messages);

  console.log('\n\n=== Test 5: Write a file (requires permission) ===');
  const result5 = await runLoop('write a new file /tmp/harness-test.txt with Hello from the reconstructed harness!', session);
  console.log(`Tool calls: ${result5.toolCallsMade}`);
  console.log(`Completed: ${result5.completed}`);
  if (result5.error) console.log(`Error: ${result5.error}`);
  displayResponse(result5.messages);

  console.log('\n\n=== Test 6: Agent spawning ===');
  const result6 = await runLoop('spawn an agent to check what files are in the src directory', session);
  console.log(`Tool calls: ${result6.toolCallsMade}`);
  console.log(`Completed: ${result6.completed}`);
  if (result6.error) console.log(`Error: ${result6.error}`);
  displayResponse(result6.messages);

  console.log('\n\n=== Test 7: Task system ===');
  // Create tasks
  const t1 = session.taskStore.create({ subject: 'Setup project', description: 'Initialize npm and typescript' });
  const t2 = session.taskStore.create({ subject: 'Implement core', description: 'Build the main loop' });
  session.taskStore.update(t1.id, { status: 'in_progress' });
  session.taskStore.update(t1.id, { status: 'completed' });
  session.taskStore.update(t2.id, { status: 'in_progress' });
  const summaries = session.taskStore.getSummaries();
  console.log(`  ✓ Tasks created: ${summaries.length} total`);
  console.log(`  ✓ Completed tasks: ${session.taskStore.getByStatus('completed').length}`);
  console.log(`  ✓ In-progress tasks: ${session.taskStore.getByStatus('in_progress').length}`);

  // Dependency test
  const t3 = session.taskStore.create({ subject: 'Depends on core', description: 'Needs core done first' });
  session.taskStore.addBlock(t2.id, t3.id);
  const t3Blocked = session.taskStore.get(t3.id);
  console.log(`  ✓ Dependency: task ${t3.id} blocked by ${t3Blocked?.blockedBy.join(', ')}`);

  console.log('\n\n=== Test 8: Plan mode ===');
  session.enterPlanMode();
  console.log(`  ✓ Mode: ${session.mode}`);
  session.exitPlanMode();
  console.log(`  ✓ Mode: ${session.mode}`);

  console.log('\n\n=== Test 9: Skills ===');
  session.skillRegistry.register({
    name: 'test-skill',
    description: 'A test skill',
    handler: async (args) => `Test skill executed with args: "${args}"`,
  });
  const skillResult = await session.skillRegistry.execute('test-skill', 'hello world', session);
  console.log(`  ✓ Skill result: ${skillResult}`);

  console.log('\n\n=== Test 10: Cron scheduling ===');
  const job = session.cronScheduler.schedule({
    cron: '*/30 * * * *',
    prompt: 'Test cron job',
    recurring: false,
  });
  console.log(`  ✓ Cron job created: ${job.id}`);
  const jobs = session.cronScheduler.list();
  console.log(`  ✓ Active cron jobs: ${jobs.length}`);
  session.cronScheduler.cancel(job.id);
  console.log(`  ✓ Cron job cancelled, remaining: ${session.cronScheduler.list().length}`);

  console.log('\n\n=== Test 11: Memory system ===');
  // Write a memory directly through the store (bypass LLM)
  session.memoryStore.write({
    name: 'test-memory',
    description: 'A test memory to verify the memory system works',
    metadata: { type: 'project' },
    content: 'This is a test memory created during harness testing.\n**Why:** To verify the memory system.\n**How to apply:** Check that it appears in MEMORY.md.',
    references: ['other-memory'],
  });
  session.memoryIndex.add({
    name: 'test-memory',
    description: 'A test memory to verify the memory system works',
    metadata: { type: 'project' },
    content: 'This is a test memory.',
    references: ['other-memory'],
  });
  console.log('  ✓ Memory written');

  // Verify memory is in the index
  const entries = session.memoryIndex.getAll();
  const testEntry = entries.find((e) => e.name === 'test-memory');
  console.log(`  ✓ Memory in index: ${testEntry ? 'yes' : 'no'} (${entries.length} total entries)`);

  // Verify memory appears in system prompt
  const systemPrompt = session.buildSystemPrompt();
  const hasMemory = systemPrompt.includes('test-memory');
  console.log(`  ✓ Memory in system prompt: ${hasMemory ? 'yes' : 'no'}`);

  // Clean up test memory
  session.memoryIndex.remove('test-memory');
  session.memoryStore.delete('test-memory');
  console.log('  ✓ Test memory cleaned up');

  console.log('\n\n✅ All tests completed!');
}

test().catch(console.error);
