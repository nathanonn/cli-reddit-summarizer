import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { URL } from 'node:url';
import axios from 'axios';
import { CliError } from './errors.js';
import { clearCachedToken, fetchIdentityWithAccessToken } from './reddit.js';

export const AUTH_SCOPES = ['identity', 'read'] as const;
export const AUTH_DURATION = 'permanent';
export const DEFAULT_AUTH_TIMEOUT_SECONDS = 120;
export const MAX_AUTH_TIMEOUT_SECONDS = 600;

const AUTHORIZE_URL = 'https://www.reddit.com/api/v1/authorize';
const ACCESS_TOKEN_URL = 'https://www.reddit.com/api/v1/access_token';
const REVOKE_TOKEN_URL = 'https://www.reddit.com/api/v1/revoke_token';
const AUTH_ENV_KEYS = new Set(['REDDIT_REFRESH_TOKEN', 'REDDIT_USERNAME']);

export interface AuthConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  envPath: string;
}

export interface AuthClientCredentials {
  clientId: string;
  clientSecret: string;
  envPath: string;
}

export interface RedirectConfig {
  redirectUri: string;
  hostname: string;
  listenHost: string;
  port: number;
  callbackPath: string;
}

export interface AuthStatus {
  authenticated: boolean;
  refreshTokenConfigured: boolean;
  tokenSource: 'environment' | '.env' | null;
  storage: 'environment' | '.env' | null;
  envPath: string;
  envFileExists: boolean;
  hasClientId: boolean;
  hasClientSecret: boolean;
  hasRedirectUri: boolean;
  username: string | null;
  duplicateLocalRefreshTokenEntries: number;
  malformedEnvLines: number[];
}

export interface AuthLoginDryRunResult {
  dryRun: true;
  authorizationUrl: string;
  redirectUri: string;
  scopes: string[];
  duration: string;
  timeoutSeconds: number;
  plannedSideEffects: {
    openBrowser: false;
    bindCallbackServer: false;
    exchangeToken: false;
    verifyIdentity: false;
    writeEnv: false;
  };
}

export interface AuthLoginResult {
  authenticated: true;
  username: string;
  stored: true;
  storage: '.env';
  envPath: string;
  scopes: string[];
}

export interface AuthLogoutResult {
  dryRun: boolean;
  cleared: boolean;
  storage: '.env' | null;
  envPath: string;
  hadLocalRefreshToken: boolean;
  environmentTokenPresent: boolean;
  revoked: boolean;
  clearedCache: boolean;
  wouldClear?: string[];
}

export interface OAuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number | null;
}

interface EnvAssignment {
  key: string;
  value: string;
  lineIndex: number;
}

interface ParsedEnvFile {
  envPath: string;
  exists: boolean;
  lines: string[];
  assignments: EnvAssignment[];
  malformedLineNumbers: number[];
}

export interface TokenStoreResult {
  envPath: string;
  existed: boolean;
  written: boolean;
  updatedKeys: string[];
  duplicateKeys: string[];
  malformedEnvLines: number[];
}

export interface TokenRemovalResult {
  envPath: string;
  existed: boolean;
  written: boolean;
  cleared: boolean;
  hadLocalRefreshToken: boolean;
  duplicateLocalRefreshTokenEntries: number;
  malformedEnvLines: number[];
}

export interface AuthLoginOptions {
  dryRun?: boolean;
  timeoutSeconds?: unknown;
  openBrowser?: boolean;
  diagnostics?: (message: string) => void;
}

export interface AuthLoginDependencies {
  openBrowser?: (url: string) => Promise<void>;
  startCallbackServer?: (redirect: RedirectConfig, state: string, timeoutSeconds: number) => StartedCallbackServer;
  exchangeCode?: (config: AuthConfig, code: string) => Promise<OAuthTokenResponse>;
  verifyIdentity?: (accessToken: string) => Promise<{ username: string }>;
  storeTokens?: (input: { refreshToken: string; username: string; envPath?: string; dryRun?: boolean }) => TokenStoreResult;
}

export interface AuthLogoutOptions {
  dryRun?: boolean;
  revoke?: boolean;
}

export interface AuthLogoutDependencies {
  revokeToken?: (config: AuthClientCredentials, refreshToken: string) => Promise<void>;
  clearTokenCache?: () => void;
}

export interface StartedCallbackServer {
  ready: Promise<void>;
  waitForCode: Promise<string>;
  closed: Promise<void>;
  close: () => Promise<void>;
}

function defaultEnvPath(): string {
  return path.join(process.cwd(), '.env');
}

export function resolveEnvPath(): string {
  return process.env.REDDIT_ENV_PATH ? path.resolve(process.env.REDDIT_ENV_PATH) : defaultEnvPath();
}

function readEnvFile(envPath = resolveEnvPath()): ParsedEnvFile {
  let content = '';
  try {
    content = fs.readFileSync(envPath, 'utf8');
  } catch (error) {
    if (typeof error === 'object' && error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { envPath, exists: false, lines: [], assignments: [], malformedLineNumbers: [] };
    }
    throw new CliError('FILESYSTEM_ERROR', `Unable to read .env at ${envPath}.`, 'Check .env permissions and try again.');
  }

  const lines = splitEnvLines(content);
  return {
    envPath,
    exists: true,
    lines,
    assignments: parseEnvAssignments(lines),
    malformedLineNumbers: findMalformedEnvLines(lines),
  };
}

function splitEnvLines(content: string): string[] {
  const normalized = content.replace(/\r\n/g, '\n');
  if (normalized === '') {
    return [];
  }
  const trimmedFinalNewline = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  return trimmedFinalNewline === '' ? [] : trimmedFinalNewline.split('\n');
}

function assignmentForLine(line: string, lineIndex: number): EnvAssignment | null {
  const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
  if (!match) {
    return null;
  }
  return { key: match[1], value: parseEnvValue(match[2] ?? ''), lineIndex };
}

function parseEnvAssignments(lines: string[]): EnvAssignment[] {
  return lines.flatMap((line, index) => {
    const assignment = assignmentForLine(line, index);
    return assignment ? [assignment] : [];
  });
}

function findMalformedEnvLines(lines: string[]): number[] {
  const malformed: number[] = [];
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) {
      continue;
    }
    if (!assignmentForLine(line, index)) {
      malformed.push(index + 1);
    }
  }
  return malformed;
}

function parseEnvValue(rawValue: string): string {
  const trimmed = rawValue.trim();
  if (trimmed.length >= 2) {
    const quote = trimmed[0];
    if ((quote === '"' || quote === "'") && trimmed.endsWith(quote)) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed.replace(/\s+#.*$/, '');
}

function latestEnvFileValue(parsed: ParsedEnvFile, key: string): string | undefined {
  const matches = parsed.assignments.filter((assignment) => assignment.key === key);
  return matches.length > 0 ? matches[matches.length - 1].value : undefined;
}

function envFileValueCount(parsed: ParsedEnvFile, key: string): number {
  return parsed.assignments.filter((assignment) => assignment.key === key).length;
}

function configuredValue(parsed: ParsedEnvFile, key: string): string | undefined {
  const envValue = process.env[key];
  if (envValue !== undefined && envValue !== '') {
    return envValue;
  }
  const fileValue = latestEnvFileValue(parsed, key);
  return fileValue !== undefined && fileValue !== '' ? fileValue : undefined;
}

function requireConfiguredValue(parsed: ParsedEnvFile, key: string): string {
  const value = configuredValue(parsed, key);
  if (value) {
    return value;
  }
  throw new CliError(
    'CONFIG_ERROR',
    `Missing required Reddit environment variable: ${key}.`,
    'Populate .env or export REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET, and REDDIT_REDIRECT_URI before running auth login.',
  );
}

export function loadAuthConfig(envPath = resolveEnvPath()): AuthConfig {
  const parsed = readEnvFile(envPath);
  return {
    clientId: requireConfiguredValue(parsed, 'REDDIT_CLIENT_ID'),
    clientSecret: requireConfiguredValue(parsed, 'REDDIT_CLIENT_SECRET'),
    redirectUri: requireConfiguredValue(parsed, 'REDDIT_REDIRECT_URI'),
    envPath,
  };
}

export function loadAuthClientCredentials(envPath = resolveEnvPath()): AuthClientCredentials {
  const parsed = readEnvFile(envPath);
  return {
    clientId: requireConfiguredValue(parsed, 'REDDIT_CLIENT_ID'),
    clientSecret: requireConfiguredValue(parsed, 'REDDIT_CLIENT_SECRET'),
    envPath,
  };
}

export function validateRedirectUri(redirectUri: string): RedirectConfig {
  let parsed: URL;
  try {
    parsed = new URL(redirectUri);
  } catch {
    throw new CliError('CONFIG_ERROR', 'REDDIT_REDIRECT_URI is not a valid URL.', 'Use a loopback URL such as http://127.0.0.1:8910/callback.');
  }

  if (parsed.protocol !== 'http:') {
    throw new CliError('CONFIG_ERROR', 'REDDIT_REDIRECT_URI must use the http scheme.', 'Use a loopback URL such as http://127.0.0.1:8910/callback.');
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new CliError(
      'CONFIG_ERROR',
      'REDDIT_REDIRECT_URI must not include credentials, query parameters, or a fragment.',
      'Use a plain loopback callback URL such as http://127.0.0.1:8910/callback.',
    );
  }

  const hostname = parsed.hostname.replace(/^\[(.*)\]$/, '$1').toLowerCase();
  if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) {
    throw new CliError('CONFIG_ERROR', 'REDDIT_REDIRECT_URI must use a loopback host.', 'Use localhost, 127.0.0.1, or ::1.');
  }

  const port = Number(parsed.port);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new CliError('CONFIG_ERROR', 'REDDIT_REDIRECT_URI must include a valid port.', 'Use a URL such as http://127.0.0.1:8910/callback.');
  }

  return {
    redirectUri,
    hostname,
    listenHost: hostname,
    port,
    callbackPath: parsed.pathname || '/',
  };
}

export function validateTimeoutSeconds(value: unknown): number {
  if (value === undefined || value === null || value === '') {
    return DEFAULT_AUTH_TIMEOUT_SECONDS;
  }
  const parsed = typeof value === 'number' ? value : Number(String(value));
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_AUTH_TIMEOUT_SECONDS) {
    throw new CliError(
      'VALIDATION_ERROR',
      `--timeout-seconds must be an integer from 1 to ${MAX_AUTH_TIMEOUT_SECONDS}.`,
      'Pass a positive timeout such as --timeout-seconds 120.',
    );
  }
  return parsed;
}

export function createOAuthState(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function buildAuthorizationUrl(config: Pick<AuthConfig, 'clientId' | 'redirectUri'>, state: string): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', state);
  url.searchParams.set('redirect_uri', config.redirectUri);
  url.searchParams.set('duration', AUTH_DURATION);
  url.searchParams.set('scope', AUTH_SCOPES.join(' '));
  return url.toString();
}

export function callbackHtml(kind: 'success' | 'error'): string {
  const title = kind === 'success' ? 'Reddit authentication complete' : 'Reddit authentication failed';
  const body =
    kind === 'success'
      ? 'You can close this tab and return to the terminal.'
      : 'Return to the terminal for the error details, then try again.';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
</head>
<body>
  <h1>${title}</h1>
  <p>${body}</p>
</body>
</html>`;
}

function sendCallbackResponse(response: http.ServerResponse, statusCode: number, kind: 'success' | 'error', onFinish?: () => void): void {
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (onFinish) {
    response.once('finish', onFinish);
  }
  response.end(callbackHtml(kind));
}

function callbackStartError(error: NodeJS.ErrnoException): CliError {
  if (error.code === 'EADDRINUSE') {
    return new CliError('REDDIT_AUTH_ERROR', 'OAuth callback port is already in use.', 'Stop the process using the redirect URI port or choose another registered redirect URI.');
  }
  return new CliError('REDDIT_AUTH_ERROR', 'OAuth callback server could not start.', 'Check the configured REDDIT_REDIRECT_URI host and port.');
}

export function startOAuthCallbackServer(redirect: RedirectConfig, expectedState: string, timeoutSeconds: number): StartedCallbackServer {
  let activeState: string | null = expectedState;
  let settled = false;
  let timer: NodeJS.Timeout;
  let closePromise: Promise<void> | null = null;
  let resolveCode!: (code: string) => void;
  let rejectCode!: (error: unknown) => void;
  let resolveClosed!: () => void;

  const waitForCode = new Promise<string>((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });
  const closed = new Promise<void>((resolve) => {
    resolveClosed = resolve;
  });

  const server = http.createServer((request, response) => {
    if (!request.url) {
      sendCallbackResponse(response, 400, 'error');
      return;
    }

    let requestUrl: URL;
    try {
      requestUrl = new URL(request.url, redirect.redirectUri);
    } catch {
      sendCallbackResponse(response, 400, 'error');
      return;
    }

    if (request.method !== 'GET' || requestUrl.pathname !== redirect.callbackPath) {
      sendCallbackResponse(response, 404, 'error');
      return;
    }

    if (settled) {
      sendCallbackResponse(response, 410, 'error');
      return;
    }

    const finishWithError = (statusCode: number, error: CliError): void => {
      settled = true;
      activeState = null;
      sendCallbackResponse(response, statusCode, 'error', () => {
        void closeServer();
      });
      rejectCode(error);
    };

    const state = requestUrl.searchParams.get('state');
    if (!activeState || !state || state !== activeState) {
      finishWithError(
        403,
        new CliError('REDDIT_AUTH_ERROR', 'OAuth callback state was missing or invalid.', 'Run auth login again and complete the newest authorization URL.'),
      );
      return;
    }

    activeState = null;
    const redditError = requestUrl.searchParams.get('error');
    if (redditError) {
      finishWithError(400, new CliError('REDDIT_AUTH_ERROR', `Reddit returned OAuth error: ${redditError}.`, 'Run auth login again and approve the requested scopes.'));
      return;
    }

    const code = requestUrl.searchParams.get('code');
    if (!code) {
      finishWithError(400, new CliError('REDDIT_AUTH_ERROR', 'OAuth callback did not include an authorization code.', 'Run auth login again and complete the Reddit authorization flow.'));
      return;
    }

    settled = true;
    sendCallbackResponse(response, 200, 'success', () => {
      void closeServer();
    });
    resolveCode(code);
  });

  function closeServer(): Promise<void> {
    if (closePromise) {
      return closePromise;
    }
    clearTimeout(timer);
    activeState = null;
    closePromise = new Promise((resolve) => {
      if (!server.listening) {
        resolveClosed();
        resolve();
        return;
      }
      server.close(() => {
        resolveClosed();
        resolve();
      });
    });
    return closePromise;
  }

  timer = setTimeout(() => {
    if (settled) {
      return;
    }
    settled = true;
    activeState = null;
    void closeServer().then(() =>
      rejectCode(new CliError('REDDIT_AUTH_ERROR', 'Timed out waiting for Reddit OAuth callback.', 'Run auth login again and complete the browser authorization before the timeout.')),
    );
  }, timeoutSeconds * 1000);

  const ready = new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', (error: NodeJS.ErrnoException) => {
      const cliError = callbackStartError(error);
      clearTimeout(timer);
      settled = true;
      activeState = null;
      reject(cliError);
      rejectCode(cliError);
    });
  });

  server.listen(redirect.port, redirect.listenHost);

  return { ready, waitForCode, closed, close: closeServer };
}

export async function waitForOAuthCallbackCode(redirect: RedirectConfig, state: string, timeoutSeconds: number): Promise<string> {
  const callbackServer = startOAuthCallbackServer(redirect, state, timeoutSeconds);
  callbackServer.waitForCode.catch(() => undefined);
  await callbackServer.ready;
  return callbackServer.waitForCode;
}

export async function openSystemBrowser(url: string): Promise<void> {
  const platform = process.platform;
  let command: string;
  let args: string[];

  if (platform === 'darwin') {
    command = 'open';
    args = [url];
  } else if (platform === 'linux') {
    command = 'xdg-open';
    args = [url];
  } else {
    throw new Error('Automatic browser opening is not supported on this platform.');
  }

  await new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}

export async function exchangeAuthorizationCode(config: AuthConfig, code: string): Promise<OAuthTokenResponse> {
  try {
    const response = await axios.post(
      ACCESS_TOKEN_URL,
      new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: config.redirectUri,
      }).toString(),
      {
        auth: {
          username: config.clientId,
          password: config.clientSecret,
        },
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'reddit-summarizer/1.0 auth',
        },
      },
    );

    const accessToken = response.data?.access_token;
    const refreshToken = response.data?.refresh_token;
    if (!accessToken) {
      throw new CliError('REDDIT_AUTH_ERROR', 'Reddit token response did not include an access token.', 'Run auth login again.');
    }
    if (!refreshToken) {
      throw new CliError(
        'REDDIT_AUTH_ERROR',
        'Reddit token response did not include a refresh token.',
        'Confirm the authorization URL requests duration=permanent, then run auth login again.',
      );
    }

    const expiresIn = Number(response.data?.expires_in);
    return {
      accessToken: String(accessToken),
      refreshToken: String(refreshToken),
      expiresIn: Number.isFinite(expiresIn) ? expiresIn : null,
    };
  } catch (error) {
    if (error instanceof CliError) {
      throw error;
    }
    if (axios.isAxiosError(error) && error.response) {
      throw new CliError('REDDIT_AUTH_ERROR', `Reddit token exchange failed with HTTP ${error.response.status}.`, 'Check the Reddit app credentials and redirect URI, then run auth login again.');
    }
    throw new CliError('REDDIT_AUTH_ERROR', 'Reddit token endpoint was unreachable.', 'Check network connectivity and try auth login again.');
  }
}

export async function revokeRefreshToken(config: Pick<AuthConfig, 'clientId' | 'clientSecret'>, refreshToken: string): Promise<void> {
  try {
    await axios.post(
      REVOKE_TOKEN_URL,
      new URLSearchParams({
        token: refreshToken,
        token_type_hint: 'refresh_token',
      }).toString(),
      {
        auth: {
          username: config.clientId,
          password: config.clientSecret,
        },
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'reddit-summarizer/1.0 auth',
        },
      },
    );
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      throw new CliError('REDDIT_AUTH_ERROR', `Reddit token revocation failed with HTTP ${error.response.status}.`, 'Retry auth logout --revoke later or run auth logout without --revoke to clear only local state.');
    }
    throw new CliError('REDDIT_AUTH_ERROR', 'Reddit revoke endpoint was unreachable.', 'Retry auth logout --revoke later or run auth logout without --revoke to clear only local state.');
  }
}

function serializeEnvValue(value: string): string {
  return /^[A-Za-z0-9_./:@+-]+$/.test(value) ? value : JSON.stringify(value);
}

function linesWithoutKeys(parsed: ParsedEnvFile, keys: Set<string>): string[] {
  return parsed.lines.filter((line, index) => {
    const assignment = assignmentForLine(line, index);
    return !assignment || !keys.has(assignment.key);
  });
}

function duplicateKeys(parsed: ParsedEnvFile, keys: Set<string>): string[] {
  return [...keys].filter((key) => envFileValueCount(parsed, key) > 1);
}

function writeEnvLines(envPath: string, lines: string[], existed: boolean): void {
  try {
    fs.mkdirSync(path.dirname(envPath), { recursive: true });
    fs.writeFileSync(envPath, `${lines.join('\n')}${lines.length > 0 ? '\n' : ''}`, {
      encoding: 'utf8',
      mode: existed ? undefined : 0o600,
    });
  } catch {
    throw new CliError('FILESYSTEM_ERROR', `Unable to write .env at ${envPath}.`, 'Check .env permissions and try again.');
  }
}

export function storeAuthTokens(input: { refreshToken: string; username: string; envPath?: string; dryRun?: boolean }): TokenStoreResult {
  const envPath = input.envPath ?? resolveEnvPath();
  const parsed = readEnvFile(envPath);
  const nextLines = linesWithoutKeys(parsed, AUTH_ENV_KEYS);
  nextLines.push(`REDDIT_USERNAME=${serializeEnvValue(input.username)}`);
  nextLines.push(`REDDIT_REFRESH_TOKEN=${serializeEnvValue(input.refreshToken)}`);

  const result: TokenStoreResult = {
    envPath,
    existed: parsed.exists,
    written: !input.dryRun,
    updatedKeys: ['REDDIT_USERNAME', 'REDDIT_REFRESH_TOKEN'],
    duplicateKeys: duplicateKeys(parsed, AUTH_ENV_KEYS),
    malformedEnvLines: parsed.malformedLineNumbers,
  };

  if (!input.dryRun) {
    writeEnvLines(envPath, nextLines, parsed.exists);
    process.env.REDDIT_USERNAME = input.username;
    process.env.REDDIT_REFRESH_TOKEN = input.refreshToken;
  }

  return result;
}

export function removeLocalRefreshToken(input: { envPath?: string; dryRun?: boolean } = {}): TokenRemovalResult {
  const envPath = input.envPath ?? resolveEnvPath();
  const parsed = readEnvFile(envPath);
  const localRefreshTokenCount = envFileValueCount(parsed, 'REDDIT_REFRESH_TOKEN');
  const hadLocalRefreshToken = localRefreshTokenCount > 0;
  const nextLines = linesWithoutKeys(parsed, new Set(['REDDIT_REFRESH_TOKEN']));
  const written = !input.dryRun && parsed.exists && hadLocalRefreshToken;

  if (written) {
    writeEnvLines(envPath, nextLines, parsed.exists);
    delete process.env.REDDIT_REFRESH_TOKEN;
  }

  return {
    envPath,
    existed: parsed.exists,
    written,
    cleared: written,
    hadLocalRefreshToken,
    duplicateLocalRefreshTokenEntries: Math.max(0, localRefreshTokenCount - 1),
    malformedEnvLines: parsed.malformedLineNumbers,
  };
}

export function getAuthStatus(envPath = resolveEnvPath()): AuthStatus {
  const parsed = readEnvFile(envPath);
  const fileRefreshToken = latestEnvFileValue(parsed, 'REDDIT_REFRESH_TOKEN');
  const envRefreshToken = process.env.REDDIT_REFRESH_TOKEN;
  let tokenSource: AuthStatus['tokenSource'] = null;

  if (envRefreshToken) {
    tokenSource = fileRefreshToken && fileRefreshToken === envRefreshToken ? '.env' : 'environment';
  } else if (fileRefreshToken) {
    tokenSource = '.env';
  }

  const username = configuredValue(parsed, 'REDDIT_USERNAME') ?? null;

  return {
    authenticated: tokenSource !== null,
    refreshTokenConfigured: tokenSource !== null,
    tokenSource,
    storage: tokenSource,
    envPath,
    envFileExists: parsed.exists,
    hasClientId: configuredValue(parsed, 'REDDIT_CLIENT_ID') !== undefined,
    hasClientSecret: configuredValue(parsed, 'REDDIT_CLIENT_SECRET') !== undefined,
    hasRedirectUri: configuredValue(parsed, 'REDDIT_REDIRECT_URI') !== undefined,
    username,
    duplicateLocalRefreshTokenEntries: Math.max(0, envFileValueCount(parsed, 'REDDIT_REFRESH_TOKEN') - 1),
    malformedEnvLines: parsed.malformedLineNumbers,
  };
}

function refreshTokenForLogout(envPath: string): { token: string | null; fromLocalFile: boolean } {
  const parsed = readEnvFile(envPath);
  const fileRefreshToken = latestEnvFileValue(parsed, 'REDDIT_REFRESH_TOKEN');
  if (fileRefreshToken) {
    return { token: fileRefreshToken, fromLocalFile: true };
  }
  return { token: process.env.REDDIT_REFRESH_TOKEN ?? null, fromLocalFile: false };
}

export async function runAuthLogin(options: AuthLoginOptions = {}, dependencies: AuthLoginDependencies = {}): Promise<AuthLoginResult | AuthLoginDryRunResult> {
  const envPath = resolveEnvPath();
  const config = loadAuthConfig(envPath);
  const redirect = validateRedirectUri(config.redirectUri);
  const timeoutSeconds = validateTimeoutSeconds(options.timeoutSeconds);
  const state = createOAuthState();
  const authorizationUrl = buildAuthorizationUrl(config, state);

  if (options.dryRun) {
    return {
      dryRun: true,
      authorizationUrl,
      redirectUri: config.redirectUri,
      scopes: [...AUTH_SCOPES],
      duration: AUTH_DURATION,
      timeoutSeconds,
      plannedSideEffects: {
        openBrowser: false,
        bindCallbackServer: false,
        exchangeToken: false,
        verifyIdentity: false,
        writeEnv: false,
      },
    };
  }

  const callbackServer = (dependencies.startCallbackServer ?? startOAuthCallbackServer)(redirect, state, timeoutSeconds);
  callbackServer.waitForCode.catch(() => undefined);
  await callbackServer.ready;

  const diagnostic = options.diagnostics ?? (() => undefined);
  diagnostic(`Authorize this CLI in Reddit: ${authorizationUrl}`);

  if (options.openBrowser !== false) {
    try {
      await (dependencies.openBrowser ?? openSystemBrowser)(authorizationUrl);
      diagnostic('Opened the authorization URL in the default browser.');
    } catch {
      diagnostic('Could not open a browser automatically. Copy the authorization URL above into a browser.');
    }
  } else {
    diagnostic('Browser opening disabled. Copy the authorization URL above into a browser.');
  }

  const code = await callbackServer.waitForCode;
  const tokenResponse = await (dependencies.exchangeCode ?? exchangeAuthorizationCode)(config, code);
  const identity = await (dependencies.verifyIdentity ?? fetchIdentityWithAccessToken)(tokenResponse.accessToken);
  (dependencies.storeTokens ?? storeAuthTokens)({
    refreshToken: tokenResponse.refreshToken,
    username: identity.username,
    envPath: config.envPath,
  });

  return {
    authenticated: true,
    username: identity.username,
    stored: true,
    storage: '.env',
    envPath: config.envPath,
    scopes: [...AUTH_SCOPES],
  };
}

export async function runAuthLogout(options: AuthLogoutOptions = {}, dependencies: AuthLogoutDependencies = {}): Promise<AuthLogoutResult> {
  const envPath = resolveEnvPath();
  const status = getAuthStatus(envPath);
  const localToken = refreshTokenForLogout(envPath);

  if (options.dryRun) {
    return {
      dryRun: true,
      cleared: false,
      storage: localToken.fromLocalFile ? '.env' : null,
      envPath,
      hadLocalRefreshToken: localToken.fromLocalFile,
      environmentTokenPresent: status.tokenSource === 'environment',
      revoked: false,
      clearedCache: false,
      wouldClear: localToken.fromLocalFile ? ['REDDIT_REFRESH_TOKEN'] : [],
    };
  }

  let revoked = false;
  if (options.revoke && localToken.token) {
    const config = loadAuthClientCredentials(envPath);
    await (dependencies.revokeToken ?? revokeRefreshToken)(config, localToken.token);
    revoked = true;
  }

  const removal = removeLocalRefreshToken({ envPath });
  (dependencies.clearTokenCache ?? clearCachedToken)();

  return {
    dryRun: false,
    cleared: removal.cleared,
    storage: removal.cleared ? '.env' : null,
    envPath,
    hadLocalRefreshToken: removal.hadLocalRefreshToken,
    environmentTokenPresent: status.tokenSource === 'environment',
    revoked,
    clearedCache: true,
  };
}
