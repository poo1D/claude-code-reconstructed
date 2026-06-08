/**
 * Permission types — modelled on Claude Code's permission system.
 *
 * Claude Code uses three permission modes:
 * - "allow":  Tool can execute without asking
 * - "deny":   Tool is blocked
 * - "ask":    User must approve before execution
 *
 * Rules can match tool names with wildcard patterns like:
 * - "Bash(git:*)"  — matches all git subcommands
 * - "Bash(*)"      — matches all bash commands
 * - "Read(*)"      — matches all read operations
 * - "*"            — matches everything
 */

/** The three permission modes. */
export type PermissionMode = 'allow' | 'deny' | 'ask';

/** A single permission rule — matches a tool pattern to a mode. */
export interface PermissionRule {
  /** Tool pattern (e.g. "Bash(git:*)", "Read(*)", "*") */
  tool: string;
  /** What to do when this rule matches */
  mode: PermissionMode;
}

/** The full permission configuration schema. */
export interface PermissionConfig {
  /** Rules that allow tools without prompting */
  allow?: string[];
  /** Rules that deny tools outright */
  deny?: string[];
  /** Rules that require asking the user */
  ask?: string[];
  /** Additional sandbox-related settings */
  sandbox?: {
    enabled: boolean;
    /** Commands that bypass sandbox */
    allowUnsandboxed?: string[];
  };
}

/**
 * Permission check result.
 */
export interface PermissionResult {
  /** Whether the tool is allowed to execute */
  allowed: boolean;
  /** The effective mode that decided this */
  mode: PermissionMode;
  /** Which rule matched (for display) */
  matchedRule?: string;
  /** If mode is 'ask' and the user denied, the reason */
  reason?: string;
}
