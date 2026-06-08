/**
 * Edit tool — performs exact string replacement in a file.
 *
 * Reconstructed from Claude Code's Edit tool:
 * - file_path (required): absolute path
 * - old_string (required): exact text to replace (must be unique in file)
 * - new_string (required): replacement text
 * - replace_all (optional): replace all occurrences instead of just one
 *
 * This is Claude Code's primary editing mechanism — it's safer than
 * Write because it requires the exact old_string match, preventing
 * unintended overwrites.
 */

import { Tool, ToolExecutionContext } from './types.js';
import { ToolExecutionResult } from '../types/messages.js';
import * as fs from 'fs';
import * as path from 'path';

export class EditTool implements Tool {
  name = 'Edit';
  description =
    'Performs exact string replacement in a file. ' +
    'old_string must match the file exactly, including indentation, ' +
    'and be unique — the edit fails otherwise. ' +
    'Use replace_all: true to replace every occurrence.';

  input_schema = {
    type: 'object' as const,
    properties: {
      file_path: {
        type: 'string',
        description: 'The absolute path to the file to modify',
      },
      old_string: {
        type: 'string',
        description: 'The text to replace',
      },
      new_string: {
        type: 'string',
        description: 'The text to replace it with (must be different from old_string)',
      },
      replace_all: {
        type: 'boolean',
        description: 'Replace all occurrences of old_string (default false)',
      },
    },
    required: ['file_path', 'old_string', 'new_string'],
  };

  requiresSandbox = false;
  requiresPermission = true; // Edit is a dangerous operation

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const filePath = input.file_path as string;
    const oldString = input.old_string as string;
    const newString = input.new_string as string;
    const replaceAll = (input.replace_all as boolean) || false;

    // Must be absolute path
    if (!path.isAbsolute(filePath)) {
      return {
        tool_use_id: '',
        output: `Error: file_path must be absolute, got: "${filePath}"`,
        content: `Edit requires an absolute path. Got: "${filePath}"`,
        is_error: true,
      };
    }

    // old_string and new_string must be different
    if (oldString === newString) {
      return {
        tool_use_id: '',
        output: `Error: old_string and new_string must be different`,
        content: 'Edit failed: old_string and new_string are identical',
        is_error: true,
      };
    }

    // Check file exists
    if (!fs.existsSync(filePath)) {
      return {
        tool_use_id: '',
        output: `Error: File not found: ${filePath}`,
        content: `File not found: "${filePath}"`,
        is_error: true,
      };
    }

    try {
      const fileContent = fs.readFileSync(filePath, 'utf-8');

      // Count occurrences
      const occurrences = this.countOccurrences(fileContent, oldString);

      if (occurrences === 0) {
        return {
          tool_use_id: '',
          output: `Error: old_string not found in "${filePath}". The text must match exactly, including whitespace and indentation.`,
          content: `Edit failed: old_string not found in "${filePath}". Check whitespace and indentation.`,
          is_error: true,
        };
      }

      if (!replaceAll && occurrences > 1) {
        return {
          tool_use_id: '',
          output: `Error: old_string appears ${occurrences} times in "${filePath}". ` +
            `Use replace_all: true to replace all occurrences, or make old_string more specific.`,
          content: `Edit failed: old_string is not unique (${occurrences} occurrences). Use replace_all or make old_string more specific.`,
          is_error: true,
        };
      }

      const newContent = replaceAll
        ? fileContent.replaceAll(oldString, newString)
        : fileContent.replace(oldString, newString);

      fs.writeFileSync(filePath, newContent, 'utf-8');

      const replacedCount = replaceAll ? occurrences : 1;
      return {
        tool_use_id: '',
        output: `Edited "${filePath}": ${replacedCount} replacement(s) made.`,
        content: `Successfully edited "${filePath}": ${replacedCount} occurrence(s) replaced.`,
        is_error: false,
      };
    } catch (error) {
      return {
        tool_use_id: '',
        output: `Error editing file: ${error instanceof Error ? error.message : String(error)}`,
        content: `Failed to edit "${filePath}": ${error instanceof Error ? error.message : String(error)}`,
        is_error: true,
      };
    }
  }

  private countOccurrences(text: string, search: string): number {
    if (search.length === 0) return 0;
    let count = 0;
    let pos = 0;
    while ((pos = text.indexOf(search, pos)) !== -1) {
      count++;
      pos += search.length;
    }
    return count;
  }
}
