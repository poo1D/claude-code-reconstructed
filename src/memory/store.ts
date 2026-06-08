/**
 * Memory Store — file-based CRUD for memory .md files.
 *
 * Claude Code's memory storage:
 * - Directory: .claude/projects/<project-hash>/memory/
 * - Each memory is one .md file
 * - Frontmatter: YAML with name, description, metadata
 * - Content: markdown body with the fact
 * - Cross-references: [[other-memory-name]] wikilinks
 *
 * This is a deliberately simple storage system — no database,
 * just the filesystem. It's part of what makes Claude Code
 * portable and transparent.
 */

import * as fs from 'fs';
import * as path from 'path';
import { Memory, MemoryType, MemoryMetadata, MemoryFileFormat } from './types.js';

export class MemoryStore {
  /** The directory where memory .md files live */
  private memoryDir: string;

  /** The path to the MEMORY.md index file */
  private indexPath: string;

  constructor(projectDir: string) {
    // Claude Code path: .claude/projects/<hash>/memory/
    this.memoryDir = path.join(projectDir, '.claude', 'memory');
    this.indexPath = path.join(this.memoryDir, 'MEMORY.md');
    this.ensureDirectory();
  }

  /**
   * Ensure the memory directory exists.
   */
  private ensureDirectory(): void {
    if (!fs.existsSync(this.memoryDir)) {
      fs.mkdirSync(this.memoryDir, { recursive: true });
    }
    if (!fs.existsSync(this.indexPath)) {
      fs.writeFileSync(this.indexPath, '# Memory Index\n\n', 'utf-8');
    }
  }

  /**
   * Write a new memory file.
   *
   * @returns The created Memory object
   */
  write(memory: Memory): void {
    const filename = `${memory.name}.md`;
    const filePath = path.join(this.memoryDir, filename);

    // Check if updating an existing file
    const isUpdate = fs.existsSync(filePath);

    // Build the frontmatter
    const frontmatter = this.buildFrontmatter(memory);

    // Build the content
    const fileContent = frontmatter + '\n' + memory.content + '\n';

    fs.writeFileSync(filePath, fileContent, 'utf-8');
  }

  /**
   * Read a memory by name (slug).
   */
  read(name: string): Memory | null {
    const filename = `${name}.md`;
    const filePath = path.join(this.memoryDir, filename);

    if (!fs.existsSync(filePath)) return null;

    const raw = fs.readFileSync(filePath, 'utf-8');
    return this.parseMemoryFile(raw);
  }

  /**
   * Delete a memory by name.
   */
  delete(name: string): boolean {
    const filename = `${name}.md`;
    const filePath = path.join(this.memoryDir, filename);

    if (!fs.existsSync(filePath)) return false;

    fs.unlinkSync(filePath);
    return true;
  }

  /**
   * List all memory files in the directory.
   */
  list(): string[] {
    if (!fs.existsSync(this.memoryDir)) return [];

    return fs
      .readdirSync(this.memoryDir)
      .filter((f) => f.endsWith('.md') && f !== 'MEMORY.md')
      .map((f) => f.replace('.md', ''));
  }

  /**
   * Check if a memory already exists.
   */
  exists(name: string): boolean {
    const filePath = path.join(this.memoryDir, `${name}.md`);
    return fs.existsSync(filePath);
  }

  /**
   * Get the path to the MEMORY.md index.
   */
  getIndexPath(): string {
    return this.indexPath;
  }

  /**
   * Read the MEMORY.md index content.
   */
  readIndex(): string {
    if (!fs.existsSync(this.indexPath)) return '';
    return fs.readFileSync(this.indexPath, 'utf-8');
  }

  /**
   * Write the MEMORY.md index.
   */
  writeIndex(content: string): void {
    fs.writeFileSync(this.indexPath, content, 'utf-8');
  }

  // ── Private Helpers ────────────────────────────────────────

  /**
   * Build YAML frontmatter from a Memory object.
   */
  private buildFrontmatter(memory: Memory): string {
    const lines = [
      '---',
      `name: ${memory.name}`,
      `description: ${memory.description}`,
      'metadata:',
      `  type: ${memory.metadata.type}`,
    ];

    // Add any extra metadata
    for (const [key, value] of Object.entries(memory.metadata)) {
      if (key !== 'type') {
        lines.push(`  ${key}: ${value}`);
      }
    }

    lines.push('---');
    return lines.join('\n');
  }

  /**
   * Parse a memory .md file into a Memory object.
   */
  private parseMemoryFile(raw: string): Memory | null {
    try {
      const parsed = this.parseFrontmatter(raw);
      if (!parsed) return null;

      // Extract [[wikilinks]]
      const references = this.extractReferences(parsed.content);

      return {
        name: parsed.frontmatter.name,
        description: parsed.frontmatter.description,
        metadata: parsed.frontmatter.metadata,
        content: parsed.content,
        references,
      };
    } catch {
      return null;
    }
  }

  /**
   * Parse YAML frontmatter from a markdown string.
   * Simple manual parser — avoids YAML dependency.
   */
  private parseFrontmatter(raw: string): MemoryFileFormat | null {
    const lines = raw.split('\n');

    if (lines[0]?.trim() !== '---') return null;

    let endIdx = -1;
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '---') {
        endIdx = i;
        break;
      }
    }

    if (endIdx === -1) return null;

    const frontmatterLines = lines.slice(1, endIdx);
    const content = lines.slice(endIdx + 1).join('\n').trim();

    // Parse frontmatter key-value pairs (basic YAML subset)
    const fm: Record<string, any> = {};
    let currentKey = '';
    let inMetadata = false;

    for (const line of frontmatterLines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (trimmed === 'metadata:') {
        inMetadata = true;
        fm.metadata = {};
        continue;
      }

      if (inMetadata) {
        const m = trimmed.match(/^\s*(\w+):\s*(.+)$/);
        if (m) {
          fm.metadata[m[1]] = m[2].trim();
        } else if (!trimmed.startsWith(' ')) {
          inMetadata = false;
        }
      }

      if (!inMetadata) {
        const m = trimmed.match(/^(\w+):\s*(.+)$/);
        if (m) {
          fm[m[1]] = m[2].trim();
          currentKey = m[1];
        }
      }
    }

    if (!fm.name || !fm.description || !fm.metadata?.type) {
      return null;
    }

    return {
      frontmatter: {
        name: fm.name as string,
        description: fm.description as string,
        metadata: fm.metadata as MemoryMetadata,
      },
      content,
    };
  }

  /**
   * Extract [[wikilink]] references from content.
   */
  private extractReferences(content: string): string[] {
    const refs: string[] = [];
    const regex = /\[\[([^\]]+)\]\]/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
      refs.push(match[1].trim());
    }
    return refs;
  }
}
