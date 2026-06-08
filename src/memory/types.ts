/**
 * Memory types — modelled on Claude Code's file-based memory system.
 *
 * Claude Code stores memories as individual markdown files with YAML
 * frontmatter inside `.claude/projects/<project>/memory/`.
 *
 * Each memory file:
 * - Has frontmatter: name (slug), description, metadata { type, ... }
 * - Contains the fact content
 * - Can reference other memories with [[wikilink]] syntax
 *
 * Memory types (metadata.type):
 * - "user"       — who the user is (role, expertise, preferences)
 * - "feedback"   — guidance the user has given on how to work
 * - "project"    — ongoing work, goals, or constraints
 * - "reference"  — pointers to external resources
 */

/** The four memory categories Claude Code uses. */
export type MemoryType = 'user' | 'feedback' | 'project' | 'reference';

/** Frontmatter metadata for a memory file. */
export interface MemoryMetadata {
  /** The memory type */
  type: MemoryType;
  /** Optional additional metadata */
  [key: string]: unknown;
}

/** A full memory entry — frontmatter + content. */
export interface Memory {
  /** Kebab-case slug identifier (e.g. "my-coding-preferences") */
  name: string;
  /** One-line summary used for recall relevance */
  description: string;
  /** Metadata (type, etc.) */
  metadata: MemoryMetadata;
  /** The actual fact/content */
  content: string;
  /** Names of memories referenced via [[wikilink]] */
  references: string[];
}

/** A single line in MEMORY.md — the index entry. */
export interface MemoryIndexEntry {
  /** The memory's name (slug) */
  name: string;
  /** The display title */
  title: string;
  /** Short hook/description */
  hook: string;
  /** The filename (name.md) */
  filename: string;
}

/** The parsed representation of a memory .md file. */
export interface MemoryFileFormat {
  frontmatter: {
    name: string;
    description: string;
    metadata: MemoryMetadata;
  };
  content: string;
}
