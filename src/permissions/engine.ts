/**
 * PermissionEngine — the central permission check system.
 *
 * This is what Claude Code calls before every tool execution.
 *
 * Flow:
 * 1. Load rules from settings (project + user layers)
 * 2. On each tool call: match against rules → get mode
 * 3. If mode is "allow" → execute
 * 4. If mode is "deny" → reject
 * 5. If mode is "ask" → prompt user (delegated to caller)
 *
 * Stateful features:
 * - "Always allow" decisions are remembered for the session
 * - Denied tools are cached to avoid re-prompting
 */

import { PermissionMode, PermissionResult, PermissionRule } from './types.js';
import { findMatchingRule, mergePermissionConfigs, defaultMode, matchesRule } from './rules.js';
import { loadSettings } from './settings.js';

export class PermissionEngine {
  /** All active rules (merged from project + user configs) */
  private rules: PermissionRule[] = [];

  /** Session-level decisions: "always allow this tool with these args" */
  private sessionAllowlist: Array<{ tool: string; pattern: string }> = [];

  /** Session-level denials */
  private sessionDenylist: Array<{ tool: string; pattern: string }> = [];

  /** Callback for asking the user — set by the CLI layer */
  private askCallback: AskCallback | null = null;

  constructor(projectDir: string) {
    this.loadRules(projectDir);
  }

  /**
   * Load rules from settings files.
   */
  loadRules(projectDir: string): void {
    const { projectConfig, userConfig } = loadSettings(projectDir);
    this.rules = mergePermissionConfigs(projectConfig, userConfig);
  }

  /**
   * Register a callback for asking user permission.
   * This is set by the CLI layer (or test harness).
   */
  onAsk(callback: AskCallback): void {
    this.askCallback = callback;
  }

  /**
   * Check whether a tool invocation is allowed.
   *
   * This is the main entry point — called by the harness loop before
   * every tool execution.
   *
   * @param toolName - The tool being invoked (e.g. "Bash", "Write")
   * @param input - The tool's input arguments
   * @param isDangerous - Whether the tool requires permission at all
   * @returns PermissionResult indicating allow/deny
   */
  async check(
    toolName: string,
    input: Record<string, unknown>,
    isDangerous: boolean
  ): Promise<PermissionResult> {
    // 1. If the tool is not dangerous (read-only), allow by default
    if (!isDangerous) {
      return { allowed: true, mode: 'allow' };
    }

    // 2. Check session-level decisions first (fast path)
    const sessionDecision = this.checkSessionCache(toolName, input);
    if (sessionDecision) return sessionDecision;

    // 3. Match against configured rules
    const matchingRule = findMatchingRule(toolName, input, this.rules);
    let mode: PermissionMode;

    if (matchingRule) {
      mode = matchingRule.mode;
    } else {
      // No rule matched — use default (ask for dangerous tools)
      mode = defaultMode(toolName, isDangerous);
    }

    // 4. If mode is "deny", reject immediately
    if (mode === 'deny') {
      return {
        allowed: false,
        mode: 'deny',
        matchedRule: matchingRule?.tool,
        reason: `Tool "${toolName}" is denied by rule "${matchingRule?.tool}"`,
      };
    }

    // 5. If mode is "allow", permit immediately
    if (mode === 'allow') {
      return {
        allowed: true,
        mode: 'allow',
        matchedRule: matchingRule?.tool,
      };
    }

    // 6. Mode is "ask" — delegate to the user
    if (!this.askCallback) {
      // No callback registered — default to deny for safety
      return {
        allowed: false,
        mode: 'deny',
        reason: `Tool "${toolName}" requires permission but no ask handler is registered`,
      };
    }

    const userDecision = await this.askCallback(toolName, input);

    // Remember user's "always allow" decision
    if (userDecision.remember) {
      if (userDecision.allowed) {
        // Session-level allow: match this specific call pattern
        this.sessionAllowlist.push({
          tool: toolName,
          pattern: this.buildSessionPattern(toolName, input),
        });
      } else {
        this.sessionDenylist.push({
          tool: toolName,
          pattern: this.buildSessionPattern(toolName, input),
        });
      }
    }

    return {
      allowed: userDecision.allowed,
      mode: userDecision.allowed ? 'allow' : 'deny',
      reason: userDecision.allowed ? undefined : 'User denied permission',
    };
  }

  /**
   * Check if this tool call matches a previous session decision.
   */
  private checkSessionCache(
    toolName: string,
    input: Record<string, unknown>
  ): PermissionResult | null {
    // Check denylist first
    for (const entry of this.sessionDenylist) {
      if (entry.tool === toolName && matchesRule(toolName, input, entry.pattern)) {
        return { allowed: false, mode: 'deny', reason: 'Previously denied in this session' };
      }
    }

    // Check allowlist
    for (const entry of this.sessionAllowlist) {
      if (entry.tool === toolName && matchesRule(toolName, input, entry.pattern)) {
        return { allowed: true, mode: 'allow', matchedRule: 'session-allowlist' };
      }
    }

    return null;
  }

  /**
   * Build a session cache pattern from a specific tool call.
   */
  private buildSessionPattern(toolName: string, input: Record<string, unknown>): string {
    if (toolName === 'Bash') {
      const command = (input.command as string) || '';
      // Store as wildcard to match similar commands
      const firstWord = command.split(/\s+/)[0] || '';
      return `Bash(${firstWord}:*)`;
    }
    return `${toolName}(*)`;
  }

  /**
   * Reset session-level decisions (on session reset).
   */
  reset(): void {
    this.sessionAllowlist = [];
    this.sessionDenylist = [];
  }
}

/**
 * Callback type for asking the user about a permission.
 */
export interface AskCallback {
  (toolName: string, input: Record<string, unknown>): Promise<UserPermissionDecision>;
}

/**
 * The user's decision when asked for permission.
 */
export interface UserPermissionDecision {
  /** Whether the tool is allowed to execute */
  allowed: boolean;
  /** Whether to remember this decision for the session */
  remember: boolean;
}
