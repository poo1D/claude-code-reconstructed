/**
 * Skills system — extensible slash command framework.
 *
 * Claude Code skills:
 * - Defined as files with metadata + handler
 * - Invoked via /<skill-name> slash commands
 * - Can be built-in or user-defined
 *
 * Skills provide specialized capabilities and domain knowledge
 * without modifying the core harness.
 */

import { Session } from '../harness/session.js';

/**
 * A skill definition — metadata + handler.
 */
export interface Skill {
  /** Skill name (invoked as /<name>) */
  name: string;
  /** Human-readable description */
  description: string;
  /** The handler function */
  handler: (args: string, session: Session) => Promise<string>;
}

export class SkillRegistry {
  /** Map of skill name → Skill */
  private skills: Map<string, Skill> = new Map();

  /**
   * Register a skill.
   */
  register(skill: Skill): void {
    if (this.skills.has(skill.name)) {
      throw new Error(`Skill "${skill.name}" is already registered`);
    }
    this.skills.set(skill.name, skill);
  }

  /**
   * Get a skill by name.
   */
  get(name: string): Skill | undefined {
    return this.skills.get(name);
  }

  /**
   * List all registered skill names.
   */
  listNames(): string[] {
    return Array.from(this.skills.keys());
  }

  /**
   * List all skills with descriptions.
   */
  listAll(): Array<{ name: string; description: string }> {
    return Array.from(this.skills.values()).map((s) => ({
      name: s.name,
      description: s.description,
    }));
  }

  /**
   * Check if a skill exists.
   */
  has(name: string): boolean {
    return this.skills.has(name);
  }

  /**
   * Execute a skill by name.
   */
  async execute(name: string, args: string, session: Session): Promise<string> {
    const skill = this.skills.get(name);
    if (!skill) {
      return `Unknown skill: "${name}". Available: ${this.listNames().join(', ')}`;
    }

    try {
      return await skill.handler(args, session);
    } catch (error) {
      return `Skill "${name}" failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
}
