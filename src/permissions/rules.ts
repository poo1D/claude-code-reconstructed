/**
 * Permission rules engine — matches tool calls against configured rules.
 *
 * Claude Code's rule matching logic:
 * 1. Exact match: "Read" matches the "Read" tool
 * 2. Wildcard: "Bash(*)" matches any Bash invocation
 * 3. Subcommand: "Bash(git:*)" matches git commands specifically
 * 4. Catch-all: "*" matches every tool
 *
 * Rules are evaluated in priority order:
 * 1. Most specific match first (exact > subcommand > wildcard)
 * 2. If multiple rules match at the same specificity, use the last one
 * 3. Default mode (no rules matched): "ask" for dangerous tools, "allow" for safe ones
 */

import { PermissionRule, PermissionMode } from './types.js';

/**
 * Check if a tool invocation matches a rule pattern.
 *
 * Pattern syntax:
 * - "ToolName"               — exact tool name match
 * - "ToolName(*)"            — matches any invocation of ToolName
 * - "ToolName(subcmd:*)"     — matches specific subcommand patterns
 * - "*"                      — matches everything
 */
export function matchesRule(toolName: string, callInput: Record<string, unknown>, pattern: string): boolean {
  // Catch-all
  if (pattern === '*') return true;

  // Exact tool name match
  if (pattern === toolName) return true;

  // Wildcard: "ToolName(*)" — matches any invocation
  if (pattern === `${toolName}(*)`) return true;

  // Subcommand match: "Bash(git:*)" — matches bash calls with git subcommands
  const subcmdMatch = pattern.match(/^(\w+)\((.+)\)$/);
  if (subcmdMatch) {
    const [, patternTool, patternSub] = subcmdMatch;
    if (patternTool !== toolName) return false;

    // Get the command from input (for Bash tool)
    const command = (callInput.command as string) || '';

    // Wildcard subcommand: "Bash(*)"
    if (patternSub === '*') return true;

    // Specific subcommand prefix: "Bash(git:*)"
    if (patternSub.endsWith(':*')) {
      const prefix = patternSub.slice(0, -2);
      if (command.startsWith(prefix)) return true;
    }

    // Exact command match: "Bash(git status)"
    if (command === patternSub) return true;
  }

  return false;
}

/**
 * Find the best matching rule from a list.
 * Returns the most specific match, with "last wins" for ties.
 */
export function findMatchingRule(
  toolName: string,
  input: Record<string, unknown>,
  rules: PermissionRule[]
): PermissionRule | undefined {
  // Score each matching rule by specificity
  interface ScoredRule {
    rule: PermissionRule;
    score: number;
    index: number;
  }

  const matches: ScoredRule[] = [];

  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    if (matchesRule(toolName, input, rule.tool)) {
      matches.push({
        rule,
        // Higher score = more specific
        score: specificityScore(rule.tool),
        index: i,
      });
    }
  }

  if (matches.length === 0) return undefined;

  // Sort by specificity (highest first), then by index (last wins for ties)
  matches.sort((a, b) => {
    if (a.score !== b.score) return b.score - a.score;
    return b.index - a.index;
  });

  return matches[0].rule;
}

/**
 * Score the specificity of a rule pattern. Higher = more specific.
 */
function specificityScore(pattern: string): number {
  if (pattern === '*') return 0;
  if (pattern.endsWith('(*)')) return 1;
  if (pattern.includes(':*')) return 2;
  // Exact match (no wildcards)
  if (!pattern.includes('*')) return 3;
  // Subcommand exact match: "Bash(git status)"
  const m = pattern.match(/^\w+\((.+)\)$/);
  if (m && !m[1].includes('*')) return 4;
  return 0;
}

/**
 * Merge project and user settings — project rules take precedence.
 * Claude Code loads: project/.claude/settings.json + ~/.claude/settings.json
 */
export function mergePermissionConfigs(
  projectConfig: { allow?: string[]; deny?: string[]; ask?: string[] } | null,
  userConfig: { allow?: string[]; deny?: string[]; ask?: string[] } | null
): PermissionRule[] {
  const rules: PermissionRule[] = [];

  // User rules first (lower priority)
  if (userConfig) {
    for (const tool of userConfig.allow || []) {
      rules.push({ tool, mode: 'allow' });
    }
    for (const tool of userConfig.deny || []) {
      rules.push({ tool, mode: 'deny' });
    }
    for (const tool of userConfig.ask || []) {
      rules.push({ tool, mode: 'ask' });
    }
  }

  // Project rules override (higher priority)
  if (projectConfig) {
    for (const tool of projectConfig.allow || []) {
      rules.push({ tool, mode: 'allow' });
    }
    for (const tool of projectConfig.deny || []) {
      rules.push({ tool, mode: 'deny' });
    }
    for (const tool of projectConfig.ask || []) {
      rules.push({ tool, mode: 'ask' });
    }
  }

  return rules;
}

/**
 * The default permission mode for a tool when no rules match.
 * Claude Code's defaults:
 * - Read, Glob, Grep → allow (read-only)
 * - Bash, Write, Edit, Agent → ask (dangerous)
 */
export function defaultMode(toolName: string, isDangerous: boolean): PermissionMode {
  if (isDangerous) return 'ask';
  return 'allow';
}
