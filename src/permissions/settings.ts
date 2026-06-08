/**
 * Settings loader — loads .claude/settings.json from project and user directories.
 *
 * Claude Code uses a two-layer config system:
 * 1. ~/.claude/settings.json (user-level, applies to all projects)
 * 2. <project>/.claude/settings.json (project-level, overrides user)
 *
 * The merged result: project rules take precedence over user rules.
 */

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { PermissionConfig } from './types.js';

/**
 * Load settings from a specific directory if they exist.
 */
function loadConfig(dir: string): PermissionConfig | null {
  const configPath = path.join(dir, '.claude', 'settings.json');
  if (!fs.existsSync(configPath)) return null;

  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw);
    return extractPermissions(parsed);
  } catch (err) {
    // If the file is malformed, ignore it (Claude Code does this)
    console.error(`Warning: failed to parse ${configPath}:`, err instanceof Error ? err.message : String(err));
    return null;
  }
}

/**
 * Extract just the permissions section from a settings file.
 *
 * Claude Code's settings.json has a structure like:
 * {
 *   "permissions": {
 *     "allow": ["Read(*)", "Bash(git:*)"],
 *     "deny": ["Bash(rm:*)", "Bash(sudo:*)】,
 *     "ask": ["Write(*)"]
 *   }
 * }
 */
function extractPermissions(settings: Record<string, unknown>): PermissionConfig | null {
  const perms = settings.permissions as Record<string, unknown> | undefined;
  if (!perms) return null;

  return {
    allow: Array.isArray(perms.allow) ? (perms.allow as string[]) : undefined,
    deny: Array.isArray(perms.deny) ? (perms.deny as string[]) : undefined,
    ask: Array.isArray(perms.ask) ? (perms.ask as string[]) : undefined,
    sandbox: perms.sandbox as PermissionConfig['sandbox'] | undefined,
  };
}

/**
 * Load and merge permissions from both project and user configs.
 *
 * @param projectDir - The root directory of the current project
 * @returns The merged permission config
 */
export function loadSettings(projectDir: string): {
  projectConfig: PermissionConfig | null;
  userConfig: PermissionConfig | null;
} {
  const projectConfig = loadConfig(projectDir);
  const userConfig = loadConfig(os.homedir());
  return { projectConfig, userConfig };
}
