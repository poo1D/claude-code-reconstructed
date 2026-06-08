/**
 * Memory Index — manages the MEMORY.md index file.
 *
 * Claude Code's MEMORY.md serves as a lightweight database index:
 * - One line per memory with markdown link format
 * - Loaded into context at session start
 * - Updated whenever a memory is written or deleted
 *
 * Format:
 * ```markdown
 * # Memory Index
 * - [Title](filename.md) — short hook
 * ```
 *
 * The index is injected into the system prompt so the LLM knows
 * what memories are available and can recall them when relevant.
 */

import * as fs from 'fs';
import { Memory, MemoryIndexEntry } from './types.js';

export class MemoryIndex {
  private indexPath: string;

  constructor(indexPath: string) {
    this.indexPath = indexPath;
    this.ensureExists();
  }

  /**
   * Ensure the index file exists with a header.
   */
  private ensureExists(): void {
    if (!fs.existsSync(this.indexPath)) {
      const dir = require('path').dirname(this.indexPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(this.indexPath, '# Memory Index\n\n', 'utf-8');
    }
  }

  /**
   * Add a memory entry to the index.
   * If an entry with the same name exists, it's updated.
   */
  add(memory: Memory): void {
    const entries = this.parse();

    // Remove existing entry with same name
    const filtered = entries.filter((e) => e.name !== memory.name);

    // Add new entry
    const entry: MemoryIndexEntry = {
      name: memory.name,
      title: this.titleFromName(memory.name),
      hook: memory.description,
      filename: `${memory.name}.md`,
    };

    filtered.push(entry);
    this.write(filtered);
  }

  /**
   * Remove a memory entry from the index.
   */
  remove(name: string): void {
    const entries = this.parse().filter((e) => e.name !== name);
    this.write(entries);
  }

  /**
   * Get all index entries.
   */
  getAll(): MemoryIndexEntry[] {
    return this.parse();
  }

  /**
   * Find an entry by name.
   */
  find(name: string): MemoryIndexEntry | undefined {
    return this.parse().find((e) => e.name === name);
  }

  /**
   * Get the index as a formatted string for injection into the system prompt.
   * This is what Claude Code does — the raw MEMORY.md content is placed
   * into the system prompt so the LLM can reference memories.
   */
  getContextString(): string {
    const content = fs.readFileSync(this.indexPath, 'utf-8');
    return content;
  }

  // ── Private Helpers ────────────────────────────────────────

  /**
   * Parse MEMORY.md into structured entries.
   *
   * Expected format:
   * ```
   * - [Title](filename.md) — hook
   * ```
   */
  private parse(): MemoryIndexEntry[] {
    if (!fs.existsSync(this.indexPath)) return [];

    const content = fs.readFileSync(this.indexPath, 'utf-8');
    const entries: MemoryIndexEntry[] = [];

    for (const line of content.split('\n')) {
      // Match: "- [Title](filename.md) — hook"
      const m = line.match(/^-\s*\[([^\]]+)\]\(([^)]+\.md)\)\s*(?:—\s*(.*))?$/);
      if (m) {
        entries.push({
          name: m[2].replace('.md', ''),
          title: m[1],
          hook: (m[3] || '').trim(),
          filename: m[2],
        });
      }
    }

    return entries;
  }

  /**
   * Write entries back to MEMORY.md.
   */
  private write(entries: MemoryIndexEntry[]): void {
    const lines = ['# Memory Index', ''];

    for (const entry of entries) {
      if (entry.hook) {
        lines.push(`- [${entry.title}](${entry.filename}) — ${entry.hook}`);
      } else {
        lines.push(`- [${entry.title}](${entry.filename})`);
      }
    }

    lines.push(''); // trailing newline
    fs.writeFileSync(this.indexPath, lines.join('\n'), 'utf-8');
  }

  /**
   * Convert a kebab-case slug to a Title Case title.
   */
  private titleFromName(name: string): string {
    return name
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }
}
