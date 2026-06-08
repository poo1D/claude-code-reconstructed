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

  console.log('\n\n=== Test 7: Memory system ===');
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
