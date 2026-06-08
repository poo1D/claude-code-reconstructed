/**
 * Write tool — writes content to a file, overwriting if it exists.
 *
 * Reconstructed from Claude Code's Write tool:
 * - file_path (required): absolute path
 * - content (required): the content to write
 *
 * In Claude Code, Write overwrites the entire file and requires
 * the file to have been Read first (tracked by the harness).
 */

import { Tool, ToolExecutionContext } from './types.js';
import { ToolExecutionResult } from '../types/messages.js';
import * as fs from 'fs';
import * as path from 'path';

export class WriteTool implements Tool {
  name = 'Write';
  description =
    'Writes a file to the local filesystem, overwriting if one exists. ' +
    'Use when: creating a new file, or fully replacing one already Read. ' +
    'Overwriting an existing file not yet Read will fail. ' +
    'For partial changes, use Edit instead.';

  input_schema = {
    type: 'object' as const,
    properties: {
      file_path: {
        type: 'string',
        description: 'The absolute path to the file to write (must be absolute, not relative)',
      },
      content: {
        type: 'string',
        description: 'The content to write to the file',
      },
    },
    required: ['file_path', 'content'],
  };

  requiresSandbox = false;
  requiresPermission = true; // Write is a dangerous operation

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const filePath = input.file_path as string;
    const content = input.content as string;

    // Must be absolute path
    if (!path.isAbsolute(filePath)) {
      return {
        tool_use_id: '',
        output: `Error: file_path must be absolute, got: "${filePath}"`,
        content: `Write requires an absolute path. Got: "${filePath}"`,
        is_error: true,
      };
    }

    try {
      // Ensure parent directory exists
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.writeFileSync(filePath, content, 'utf-8');

      return {
        tool_use_id: '',
        output: `File written: ${filePath} (${content.length} bytes)`,
        content: `Successfully wrote ${content.length} bytes to "${filePath}"`,
        is_error: false,
      };
    } catch (error) {
      return {
        tool_use_id: '',
        output: `Error writing file: ${error instanceof Error ? error.message : String(error)}`,
        content: `Failed to write "${filePath}": ${error instanceof Error ? error.message : String(error)}`,
        is_error: true,
      };
    }
  }
}
