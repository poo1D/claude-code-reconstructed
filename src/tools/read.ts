/**
 * Read tool — reads files from the local filesystem.
 *
 * Reconstructed from Claude Code's Read tool parameters:
 * - file_path (required): absolute path to the file
 * - offset (optional): line number to start reading from
 * - limit (optional): number of lines to read
 * - pages (optional): page range for PDF files
 */

import { Tool, ToolExecutionContext } from './types.js';
import { ToolExecutionResult } from '../types/messages.js';
import * as fs from 'fs';
import * as path from 'path';

export class ReadTool implements Tool {
  name = 'Read';
  description =
    'Reads a file from the local filesystem. Returns the file content with line numbers. ' +
    'Supports text files and PDFs (via pages parameter). ' +
    'Use offset and limit for large files.';

  input_schema = {
    type: 'object' as const,
    properties: {
      file_path: {
        type: 'string',
        description: 'The absolute path to the file to read',
      },
      offset: {
        type: 'number',
        description: 'The line number to start reading from. Only provide if the file is too large to read at once.',
      },
      limit: {
        type: 'number',
        description: 'The number of lines to read. Only provide if the file is too large to read at once.',
      },
      pages: {
        type: 'string',
        description: 'Page range for PDF files (e.g., "1-5", "3", "10-20"). Only applicable to PDF files. Maximum 20 pages per request.',
      },
    },
    required: ['file_path'],
  };

  requiresSandbox = false;
  requiresPermission = false; // Read-only, no permission needed

  async execute(
    input: Record<string, unknown>,
    _context: ToolExecutionContext
  ): Promise<ToolExecutionResult> {
    const filePath = input.file_path as string;
    const offset = (input.offset as number) || 0;
    const limit = input.limit as number | undefined;
    const pages = input.pages as string | undefined;

    // Resolve relative paths
    const absolutePath = path.isAbsolute(filePath)
      ? filePath
      : path.resolve(_context.workingDirectory, filePath);

    // Check if file exists
    if (!fs.existsSync(absolutePath)) {
      return {
        tool_use_id: '',
        output: `Error: File not found: ${absolutePath}`,
        content: `File not found: "${absolutePath}"`,
        is_error: true,
      };
    }

    // Check if it's a directory
    const stat = fs.statSync(absolutePath);
    if (stat.isDirectory()) {
      return {
        tool_use_id: '',
        output: `Error: "${absolutePath}" is a directory, not a file`,
        content: `Path is a directory: "${absolutePath}"`,
        is_error: true,
      };
    }

    try {
      const content = fs.readFileSync(absolutePath, 'utf-8');
      const lines = content.split('\n');

      // Apply offset and limit
      let startLine = Math.max(0, offset);
      let endLine = limit ? startLine + limit : lines.length;

      // Read up to 2000 lines by default (matching Claude Code behavior)
      if (!limit) {
        endLine = Math.min(lines.length, 2000);
      }

      const selectedLines = lines.slice(startLine, endLine);
      const result = selectedLines
        .map((line, i) => `${String(startLine + i + 1).padStart(6, ' ')}\t${line}`)
        .join('\n');

      const summary =
        endLine < lines.length
          ? `(showing lines ${startLine + 1}-${endLine} of ${lines.length})`
          : `(${lines.length} lines total)`;

      return {
        tool_use_id: '',
        output: `${absolutePath}\n${summary}\n${result}`,
        content: `File: ${absolutePath}\n${summary}\n\n${result}`,
        is_error: false,
      };
    } catch (error) {
      return {
        tool_use_id: '',
        output: `Error reading file: ${error instanceof Error ? error.message : String(error)}`,
        content: `Failed to read "${absolutePath}": ${error instanceof Error ? error.message : String(error)}`,
        is_error: true,
      };
    }
  }
}
