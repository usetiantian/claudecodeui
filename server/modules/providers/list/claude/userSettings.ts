import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * The user's global Claude Code settings, with the endpoint keys removed.
 *
 * Why this exists: the global `~/.claude/settings.json` carries an `env` block
 * with a provider endpoint, and Claude Code applies settings `env` over the
 * inherited process environment. That is why the app used to have to pass
 * `--settings` as well: the global block silently won over the process
 * environment, and the model routing broke whenever the CLI changed how it
 * layered those two sources.
 *
 * The fix is not to out-race the CLI's precedence rules. It is to take the
 * global block out of the picture: the CLI is started with
 * `--setting-sources project,local`, so it never reads the user-level file at
 * all, and the settings we hand it are the user's own settings minus the
 * endpoint keys, plus the endpoint of the model that was actually selected.
 *
 * The result does not depend on any version-specific ordering between
 * settings files and process environment: whatever the CLI does with
 * precedence, every source now says the same thing.
 */

const ENDPOINT_ENV_KEYS = ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY'];

export type ClaudeUserSettings = Record<string, unknown>;

function userSettingsPath(): string {
  const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(configDir, 'settings.json');
}

/** Reads the user's global settings, or an empty object when unreadable. */
export function readClaudeUserSettings(settingsPath: string = userSettingsPath()): ClaudeUserSettings {
  try {
    if (!existsSync(settingsPath)) return {};
    const parsed = JSON.parse(readFileSync(settingsPath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    // A broken settings file must not take the app down; the app still works
    // with just the endpoint it was given.
    return {};
  }
}

/**
 * Builds the settings payload handed to the CLI: the user's own settings, with
 * the endpoint keys stripped out and the selected endpoint put in their place.
 */
export function buildRoutedSettings(
  routeEnv: Record<string, string>,
  settingsPath: string = userSettingsPath(),
): string {
  const userSettings = readClaudeUserSettings(settingsPath);
  const userEnv = (userSettings.env && typeof userSettings.env === 'object' && !Array.isArray(userSettings.env))
    ? userSettings.env as Record<string, unknown>
    : {};

  const env: Record<string, unknown> = { ...userEnv };
  for (const key of ENDPOINT_ENV_KEYS) delete env[key];
  Object.assign(env, routeEnv);

  return JSON.stringify({ ...userSettings, env });
}
