import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildAuthorizationUrl,
  callbackHtml,
  exchangeAuthorizationCode,
  getAuthStatus,
  removeLocalRefreshToken,
  revokeRefreshToken,
  runAuthLogin,
  runAuthLogout,
  startOAuthCallbackServer,
  storeAuthTokens,
  validateRedirectUri,
} from '../src/auth.js';

const { postMock, getMock } = vi.hoisted(() => ({
  postMock: vi.fn(),
  getMock: vi.fn(),
}));

vi.mock('axios', () => ({
  default: {
    post: postMock,
    create: vi.fn(() => ({ get: getMock })),
    isAxiosError: (error: unknown) => Boolean(error && typeof error === 'object' && 'isAxiosError' in error),
  },
}));

const ORIGINAL_ENV = { ...process.env };

let tempDir: string;

beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'reddit-cli-auth-'));
  process.env = { ...ORIGINAL_ENV };
  delete process.env.REDDIT_CLIENT_ID;
  delete process.env.REDDIT_CLIENT_SECRET;
  delete process.env.REDDIT_REDIRECT_URI;
  delete process.env.REDDIT_REFRESH_TOKEN;
  delete process.env.REDDIT_USERNAME;
  process.env.REDDIT_ENV_PATH = path.join(tempDir, '.env');
  vi.clearAllMocks();
});

afterEach(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
  process.env = { ...ORIGINAL_ENV };
});

async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Unable to allocate test port.');
  }
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return address.port;
}

function httpGet(url: string): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    http
      .get(url, (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
          body += chunk;
        });
        response.on('end', () => resolve({ statusCode: response.statusCode ?? 0, body }));
      })
      .on('error', reject);
  });
}

function authConfig() {
  return {
    clientId: 'test-client',
    clientSecret: 'test-secret',
    redirectUri: 'http://127.0.0.1:8910/callback',
    envPath: process.env.REDDIT_ENV_PATH ?? path.join(tempDir, '.env'),
  };
}

describe('auth URL and redirect validation', () => {
  it('builds a Reddit authorization URL with permanent identity/read scopes', () => {
    const url = new URL(buildAuthorizationUrl(authConfig(), 'state-value'));

    expect(url.origin).toBe('https://www.reddit.com');
    expect(url.pathname).toBe('/api/v1/authorize');
    expect(url.searchParams.get('client_id')).toBe('test-client');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('state')).toBe('state-value');
    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:8910/callback');
    expect(url.searchParams.get('duration')).toBe('permanent');
    expect(url.searchParams.get('scope')?.split(' ').sort()).toEqual(['identity', 'read']);
    expect(url.toString()).not.toContain('test-secret');
  });

  it('rejects non-loopback redirect URIs', () => {
    expect(() => validateRedirectUri('https://example.com/callback')).toThrow(/http scheme/);
    expect(() => validateRedirectUri('http://example.com:8910/callback')).toThrow(/loopback/);
    expect(() => validateRedirectUri('http://127.0.0.1/callback')).toThrow(/valid port/);
  });
});

describe('callback server', () => {
  it('resolves a valid callback and keeps the callback HTML secret-free', async () => {
    const port = await freePort();
    const redirect = validateRedirectUri(`http://127.0.0.1:${port}/callback`);
    const server = startOAuthCallbackServer(redirect, 'expected-state', 1);
    await server.ready;

    const response = await httpGet(`http://127.0.0.1:${port}/callback?state=expected-state&code=fake-auth-code`);
    const code = await server.waitForCode;
    await server.closed;

    expect(response.statusCode).toBe(200);
    expect(code).toBe('fake-auth-code');
    expect(response.body).not.toContain('fake-auth-code');
    expect(response.body).not.toContain('expected-state');
  });

  it('rejects mismatched state, Reddit errors, missing codes, and timeouts', async () => {
    const invalidPort = await freePort();
    const invalidServer = startOAuthCallbackServer(validateRedirectUri(`http://127.0.0.1:${invalidPort}/callback`), 'expected-state', 1);
    const invalidWait = expect(invalidServer.waitForCode).rejects.toMatchObject({ error: 'REDDIT_AUTH_ERROR' });
    await invalidServer.ready;
    const invalidResponse = await httpGet(`http://127.0.0.1:${invalidPort}/callback?state=wrong-state&code=fake-auth-code`);
    expect(invalidResponse.statusCode).toBe(403);
    await invalidWait;
    await invalidServer.closed;

    const errorPort = await freePort();
    const errorServer = startOAuthCallbackServer(validateRedirectUri(`http://127.0.0.1:${errorPort}/callback`), 'expected-state', 1);
    const errorWait = expect(errorServer.waitForCode).rejects.toMatchObject({ error: 'REDDIT_AUTH_ERROR' });
    await errorServer.ready;
    const errorResponse = await httpGet(`http://127.0.0.1:${errorPort}/callback?state=expected-state&error=access_denied`);
    expect(errorResponse.statusCode).toBe(400);
    expect(errorResponse.body).not.toContain('access_denied');
    await errorWait;
    await errorServer.closed;

    const missingPort = await freePort();
    const missingServer = startOAuthCallbackServer(validateRedirectUri(`http://127.0.0.1:${missingPort}/callback`), 'expected-state', 1);
    const missingWait = expect(missingServer.waitForCode).rejects.toMatchObject({ error: 'REDDIT_AUTH_ERROR' });
    await missingServer.ready;
    const missingResponse = await httpGet(`http://127.0.0.1:${missingPort}/callback?state=expected-state`);
    expect(missingResponse.statusCode).toBe(400);
    await missingWait;
    await missingServer.closed;

    const timeoutPort = await freePort();
    const timeoutServer = startOAuthCallbackServer(validateRedirectUri(`http://127.0.0.1:${timeoutPort}/callback`), 'expected-state', 0.01);
    await timeoutServer.ready;
    await expect(timeoutServer.waitForCode).rejects.toMatchObject({ error: 'REDDIT_AUTH_ERROR' });
    await timeoutServer.closed;
  });

  it('renders callback HTML without token, state, or code values', () => {
    const html = `${callbackHtml('success')}\n${callbackHtml('error')}`;

    expect(html).not.toContain('fake-refresh-token');
    expect(html).not.toContain('fake-access-token');
    expect(html).not.toContain('fake-auth-code');
    expect(html).not.toContain('expected-state');
  });
});

describe('token store', () => {
  it('creates missing .env and stores only refresh token plus username', () => {
    const envPath = path.join(tempDir, '.env');

    const result = storeAuthTokens({ envPath, refreshToken: 'fake-refresh-token', username: 'u/tester' });
    const content = fs.readFileSync(envPath, 'utf8');

    expect(result.written).toBe(true);
    expect(content).toContain('REDDIT_USERNAME=u/tester');
    expect(content).toContain('REDDIT_REFRESH_TOKEN=fake-refresh-token');
    expect(content).not.toContain('fake-access-token');
  });

  it('preserves unrelated .env lines and collapses duplicate auth entries', () => {
    const envPath = path.join(tempDir, '.env');
    fs.writeFileSync(
      envPath,
      ['# existing comment', 'KEEP=value', 'REDDIT_REFRESH_TOKEN=old-one', 'REDDIT_USERNAME=u/old', 'BROKEN LINE', 'REDDIT_REFRESH_TOKEN=old-two'].join('\n'),
      'utf8',
    );

    const result = storeAuthTokens({ envPath, refreshToken: 'fake-refresh-token', username: 'u/new' });
    const content = fs.readFileSync(envPath, 'utf8');

    expect(result.duplicateKeys).toContain('REDDIT_REFRESH_TOKEN');
    expect(result.malformedEnvLines).toEqual([5]);
    expect(content).toContain('# existing comment');
    expect(content).toContain('KEEP=value');
    expect(content).toContain('BROKEN LINE');
    expect(content).not.toContain('old-one');
    expect(content).not.toContain('old-two');
    expect(content.match(/^REDDIT_REFRESH_TOKEN=/gm)).toHaveLength(1);
    expect(content.match(/^REDDIT_USERNAME=/gm)).toHaveLength(1);
  });

  it('previews and removes local refresh tokens without touching username', () => {
    const envPath = path.join(tempDir, '.env');
    fs.writeFileSync(envPath, ['REDDIT_CLIENT_ID=test-client', 'REDDIT_USERNAME=u/tester', 'REDDIT_REFRESH_TOKEN=fake-refresh-token'].join('\n'), 'utf8');
    const before = fs.readFileSync(envPath, 'utf8');

    const dryRun = removeLocalRefreshToken({ envPath, dryRun: true });
    expect(dryRun.written).toBe(false);
    expect(fs.readFileSync(envPath, 'utf8')).toBe(before);

    const removed = removeLocalRefreshToken({ envPath });
    const after = fs.readFileSync(envPath, 'utf8');
    expect(removed.cleared).toBe(true);
    expect(after).toContain('REDDIT_USERNAME=u/tester');
    expect(after).not.toContain('REDDIT_REFRESH_TOKEN=');
    expect(after).not.toContain('fake-refresh-token');
  });

  it('reports redacted auth status from .env and environment sources', () => {
    const envPath = path.join(tempDir, '.env');
    fs.writeFileSync(envPath, ['REDDIT_CLIENT_ID=test-client', 'REDDIT_CLIENT_SECRET=test-secret', 'REDDIT_REDIRECT_URI=http://127.0.0.1:8910/callback', 'REDDIT_USERNAME=u/tester', 'REDDIT_REFRESH_TOKEN=fake-refresh-token'].join('\n'), 'utf8');

    const fileStatus = getAuthStatus(envPath);
    expect(fileStatus).toMatchObject({
      authenticated: true,
      tokenSource: '.env',
      hasClientId: true,
      hasClientSecret: true,
      hasRedirectUri: true,
      username: 'u/tester',
    });
    expect(JSON.stringify(fileStatus)).not.toContain('fake-refresh-token');
    expect(JSON.stringify(fileStatus)).not.toContain('test-secret');

    process.env.REDDIT_REFRESH_TOKEN = 'environment-refresh-token';
    const envStatus = getAuthStatus(envPath);
    expect(envStatus.tokenSource).toBe('environment');
    expect(JSON.stringify(envStatus)).not.toContain('environment-refresh-token');
  });
});

describe('token exchange, revoke, and login orchestration', () => {
  it('exchanges authorization codes with the expected Reddit request shape', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { access_token: 'fake-access-token', refresh_token: 'fake-refresh-token', expires_in: 3600 } });

    const result = await exchangeAuthorizationCode(authConfig(), 'fake-auth-code');
    const [url, body, options] = vi.mocked(axios.post).mock.calls[0];
    const params = new URLSearchParams(String(body));

    expect(url).toBe('https://www.reddit.com/api/v1/access_token');
    expect(params.get('grant_type')).toBe('authorization_code');
    expect(params.get('code')).toBe('fake-auth-code');
    expect(params.get('redirect_uri')).toBe('http://127.0.0.1:8910/callback');
    expect(options).toMatchObject({
      auth: { username: 'test-client', password: 'test-secret' },
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    expect(result).toMatchObject({ accessToken: 'fake-access-token', refreshToken: 'fake-refresh-token' });
  });

  it('revoke posts the refresh token with token_type_hint=refresh_token', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: {} });

    await revokeRefreshToken(authConfig(), 'fake-refresh-token');
    const [url, body, options] = vi.mocked(axios.post).mock.calls[0];
    const params = new URLSearchParams(String(body));

    expect(url).toBe('https://www.reddit.com/api/v1/revoke_token');
    expect(params.get('token')).toBe('fake-refresh-token');
    expect(params.get('token_type_hint')).toBe('refresh_token');
    expect(options).toMatchObject({
      auth: { username: 'test-client', password: 'test-secret' },
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
  });

  it('auth login validates state flow dependencies and returns redacted metadata', async () => {
    process.env.REDDIT_CLIENT_ID = 'test-client';
    process.env.REDDIT_CLIENT_SECRET = 'test-secret';
    process.env.REDDIT_REDIRECT_URI = 'http://127.0.0.1:8910/callback';
    const diagnostics: string[] = [];
    const openBrowser = vi.fn().mockResolvedValue(undefined);
    const exchangeCode = vi.fn().mockResolvedValue({ accessToken: 'fake-access-token', refreshToken: 'fake-refresh-token', expiresIn: 3600 });
    const verifyIdentity = vi.fn().mockResolvedValue({ username: 'u/tester' });
    const storeTokensSpy = vi.fn(storeAuthTokens);
    const startCallbackServer = vi.fn((_redirect, state: string) => ({
      ready: Promise.resolve(),
      waitForCode: Promise.resolve(`fake-code-for-${state}`),
      closed: Promise.resolve(),
      close: () => Promise.resolve(),
    }));

    const result = await runAuthLogin(
      {
        timeoutSeconds: 120,
        diagnostics: (message) => diagnostics.push(message),
      },
      { openBrowser, startCallbackServer, exchangeCode, verifyIdentity, storeTokens: storeTokensSpy },
    );

    expect(startCallbackServer).toHaveBeenCalledWith(expect.any(Object), expect.any(String), 120);
    expect(openBrowser).toHaveBeenCalledWith(expect.stringContaining('https://www.reddit.com/api/v1/authorize'));
    expect(exchangeCode).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'test-client' }), expect.stringMatching(/^fake-code-for-/));
    expect(verifyIdentity).toHaveBeenCalledWith('fake-access-token');
    expect(storeTokensSpy).toHaveBeenCalledWith(expect.objectContaining({ refreshToken: 'fake-refresh-token', username: 'u/tester' }));
    expect(result).toMatchObject({ authenticated: true, username: 'u/tester', stored: true, storage: '.env' });
    expect(JSON.stringify(result)).not.toContain('fake-refresh-token');
    expect(JSON.stringify(result)).not.toContain('fake-access-token');
    expect(JSON.stringify(result)).not.toContain('fake-code-for-');
    expect(diagnostics.join('\n')).not.toContain('test-secret');
    expect(diagnostics.join('\n')).not.toContain('fake-refresh-token');
    expect(diagnostics.join('\n')).not.toContain('fake-access-token');
  });

  it('auth logout removes local refresh tokens and clears the in-process cache', async () => {
    const envPath = path.join(tempDir, '.env');
    process.env.REDDIT_ENV_PATH = envPath;
    fs.writeFileSync(envPath, ['KEEP=value', 'REDDIT_REFRESH_TOKEN=fake-refresh-token'].join('\n'), 'utf8');
    const clearTokenCache = vi.fn();

    const result = await runAuthLogout({}, { clearTokenCache });
    const content = fs.readFileSync(envPath, 'utf8');

    expect(result).toMatchObject({
      dryRun: false,
      cleared: true,
      storage: '.env',
      hadLocalRefreshToken: true,
      revoked: false,
      clearedCache: true,
    });
    expect(clearTokenCache).toHaveBeenCalledOnce();
    expect(content).toContain('KEEP=value');
    expect(content).not.toContain('REDDIT_REFRESH_TOKEN=');
    expect(content).not.toContain('fake-refresh-token');
  });

  it('auth logout revoke requires client credentials but not a redirect URI', async () => {
    const envPath = path.join(tempDir, '.env');
    process.env.REDDIT_ENV_PATH = envPath;
    process.env.REDDIT_CLIENT_ID = 'test-client';
    process.env.REDDIT_CLIENT_SECRET = 'test-secret';
    fs.writeFileSync(envPath, ['KEEP=value', 'REDDIT_REFRESH_TOKEN=fake-refresh-token'].join('\n'), 'utf8');
    const revokeToken = vi.fn().mockResolvedValue(undefined);

    const result = await runAuthLogout({ revoke: true }, { revokeToken });

    expect(revokeToken).toHaveBeenCalledWith(expect.objectContaining({ clientId: 'test-client', clientSecret: 'test-secret' }), 'fake-refresh-token');
    expect(result.revoked).toBe(true);
    expect(fs.readFileSync(envPath, 'utf8')).not.toContain('REDDIT_REFRESH_TOKEN=');
  });
});
