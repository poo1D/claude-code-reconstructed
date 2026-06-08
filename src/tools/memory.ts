/**
 * Memory tools — expose the memory system to the LLM.
 *
 * Claude Code doesn't expose raw memory read/write as tools to the LLM
 * in the same way as Read/Bash. Instead, the harness itself manages
 * memory injection into the context. But for learning purposes, we
 * expose MemoryRead and MemoryWrite as tools so the mock LLM can
 * demonstrate the memory system.
 */

import { Tool, ToolExecutionContext } from './types.js';
import { ToolExecutionResult } from '../types/messages.js';
import { MemoryStore } from '../memory/store.js';
import { MemoryIndex } from '../memory/index.js';
import { Memory, MemoryType } from '../memory/types.js';

/**
 * MemoryWrite tool — creates or updates a memory.
 *
 * Usage by the LLM:
 * - When the user shares preferences, write a "user" memory
 * - When the user gives feedback, write a "feedback" memory
 * - When working on a project, write "project" memories
 */
export class MemoryWriteTool implements Tool {
  name = 'MemoryWrite';
  description =
    'Write a new memory to persistent storage. Memories are recalled ' +
    'in future sessions. Use when the user shares something worth ' +
    'remembering: preferences, feedback, project context, or references. ' +
    'Each memory is a single markdown file with frontmatter.';

  input_schema = {
    type: 'object' as const,
    properties: {
      name: {
        type: 'string',
        description: 'Kebab-case slug identifier (e.g. "my-coding-preferences")',
      },
      description: {
        type: 'string',
        description: 'One-line summary — used to decide relevance during recall',
      },
      type: {
        type: 'string',
        description: 'Memory type: user, feedback, project, or reference',
        enum: ['user', 'feedback', 'project', 'reference'],
      },
      content: {
        type: 'string',
        description: 'The fact/content to remember. Use [[wikilink]] to reference other memories.',
      },
    },
    required: ['name', 'description', 'type', 'content'],
  };

  requiresSandbox = false;
  requiresPermission = true; // Writing memory modifies files

  private store: MemoryStore;
  private index: MemoryIndex;

  constructor(store: MemoryStore, index: MemoryIndex) {
    this.store = store;
    this.index = index;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const name = input.name as string;
    const description = input.description as string;
    const type = input.type as MemoryType;
    const content = input.content as string;

    // Validate name format (kebab-case)
    if (!/^[a-z0-9-]+$/.test(name)) {
      return {
        tool_use_id: '',
        output: `Error: name must be kebab-case (e.g. "my-memory")`,
        content: `Invalid memory name: "${name}". Use only lowercase letters, numbers, and hyphens.`,
        is_error: true,
      };
    }

    // Check for existing memory (update vs create)
    const isUpdate = this.store.exists(name);

    // Extract [[wikilinks]] for references
    const refRegex = /\[\[([^\]]+)\]\]/g;
    const references: string[] = [];
    let match;
    while ((match = refRegex.exec(content)) !== null) {
      references.push(match[1].trim());
    }

    const memory: Memory = {
      name,
      description,
      metadata: { type },
      content,
      references,
    };

    this.store.write(memory);
    this.index.add(memory);

    const action = isUpdate ? 'Updated' : 'Created';
    return {
      tool_use_id: '',
      output: `${action} memory "${name}" (${type})`,
      content: `${action} memory "${name}" of type "${type}". References: ${references.length > 0 ? references.join(', ') : 'none'}`,
      is_error: false,
    };
  }
}

/**
 * MemoryRead tool — reads a specific memory by name.
 */
export class MemoryReadTool implements Tool {
  name = 'MemoryRead';
  description =
    'Read a specific memory from persistent storage. Use the name (kebab-case slug) ' +
    'to retrieve the full content.';

  input_schema = {
    type: 'object' as const,
    properties: {
      name: {
        type: 'string',
        description: 'The kebab-case name of the memory to read',
      },
    },
    required: ['name'],
  };

  requiresSandbox = false;
  requiresPermission = false;

  private store: MemoryStore;

  constructor(store: MemoryStore) {
    this.store = store;
  }

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const name = input.name as string;
    const memory = this.store.read(name);

    if (!memory) {
      return {
        tool_use_id: '',
        output: `Memory "${name}" not found.`,
        content: `No memory found with name "${name}". Available: ${this.store.list().join(', ')}`,
        is_error: true,
      };
    }

    const formatted = [
      `# ${memory.name} (${memory.metadata.type})`,
      `> ${memory.description}`,
      '',
      memory.content,
      memory.references.length > 0 ? `\nReferences: ${memory.references.map((r) => `[[${r}]]`).join(', ')}` : '',
    ].join('\n');

    return {
      tool_use_id: '',
      output: formatted,
      content: formatted,
      is_error: false,
    };
  }
}
