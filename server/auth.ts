import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export interface SessionPayload {
  sid: string;
  uid: string;
  username: string;
  rememberMe: boolean;
  exp: number;
}

export const SESSION_COOKIE_NAME = 'nutrisnap_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const SHORT_SESSION_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getSessionSecret(): Buffer {
  const explicit = (process.env.SESSION_SECRET ?? '').trim();
  if (explicit.length >= 16) {
    return crypto.createHash('sha256').update(explicit).digest();
  }

  // Derive stable server-side signing key from existing runtime secret so
  // sessions persist across serverless cold starts without hardcoding secrets.
  const runtimeSeed =
    (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim() ||
    (process.env.SUPABASE_SECRET_KEY ?? '').trim() ||
    (process.env.GEMINI_API_KEY ?? '').trim();

  if (runtimeSeed) {
    return crypto
      .createHmac('sha256', runtimeSeed)
      .update('nutrisnap-session-v1')
      .digest();
  }

  return EPHEMERAL_FALLBACK_KEY;
}

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const normalized = normalizeUsername(raw);
  if (!/^[a-z0-9_.-]{3,32}$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSessionToken(
  uid: string,
  username: string,
  rememberMe = true
): { token: string; sid: string; expiresAt: string } {
  const sid = crypto.randomUUID();
  const ttl = rememberMe ? SESSION_TTL_SECONDS : SHORT_SESSION_TTL_SECONDS;
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const payload: SessionPayload = {
    sid,
    uid,
    username,
    rememberMe,
    exp,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return {
    token: `${encoded}.${sig}`,
    sid,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export function verifySessionToken(token: string): SessionPayload | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as Partial<SessionPayload>;
    if (
      !payload.uid ||
      !payload.username ||
      typeof payload.exp !== 'number' ||
      payload.exp < Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return {
      sid: payload.sid ?? '',
      uid: payload.uid,
      username: payload.username,
      rememberMe: payload.rememberMe !== false,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function getRawSessionCookie(req: IncomingMessage): string | null {
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || null;
}

export function getSessionFromRequest(
  req: IncomingMessage
): SessionPayload | null {
  const token = getRawSessionCookie(req);
  if (!token) return null;
  return verifySessionToken(token);
}

function isHttpsRequest(req: IncomingMessage): boolean {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string') {
    return proto.split(',')[0].trim().toLowerCase() === 'https';
  }
  if (process.env.VERCEL || process.env.APP_URL?.startsWith('https://')) {
    return true;
  }
  const encrypted = (req.socket as { encrypted?: boolean } | undefined)?.encrypted;
  return Boolean(encrypted);
}

function isCrossSiteIframeRequest(req: IncomingMessage): boolean {
  const fetchSite = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
  if (fetchSite === 'cross-site') return true;
  const referer = String(req.headers.referer ?? '');
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : undefined) || req.headers.host;
  if (referer && host) {
    try {
      return new URL(referer).host !== host;
    } catch {
      return false;
    }
  }
  return false;
}

function getCookieAttributes(req: IncomingMessage): string {
  if (!isHttpsRequest(req)) {
    return '; SameSite=Lax';
  }
  if (isCrossSiteIframeRequest(req)) {
    return '; Secure; SameSite=None; Partitioned';
  }
  return '; Secure; SameSite=Lax';
}

export function buildSessionCookieHeader(
  req: IncomingMessage,
  token: string,
  rememberMe = true
): string {
  const attrs = getCookieAttributes(req);
  const persistence = rememberMe
    ? `; Max-Age=${SESSION_TTL_SECONDS}; Expires=${new Date(
        Date.now() + SESSION_TTL_SECONDS * 1000
      ).toUTCString()}`
    : '';
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(
    token
  )}; Path=/; HttpOnly${attrs}${persistence}`;
}

export function buildLogoutCookieHeader(req: IncomingMessage): string {
  const attrs = getCookieAttributes(req);
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly${attrs}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

export function verifyCsrfProtection(req: IncomingMessage): boolean {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const xRequestedWith = req.headers['x-requested-with'];
  if (
    typeof xRequestedWith === 'string' &&
    xRequestedWith.toLowerCase() === 'xmlhttprequest'
  ) {
    return true;
  }

  const origin = req.headers.origin;
  const host =
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : undefined) || req.headers.host;

  if (typeof origin === 'string' && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }

  return false;
}
