import 'dotenv/config';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import express, { type Request, type Response } from 'express';

const PORT = Number(process.env.PORT || 3000);
const MAX_IMPORT_BYTES = 50 * 1024 * 1024; // 50 MB limit
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 20_000;

const app = express();
app.use(express.json({ limit: '64kb' }));

// Disable x-powered-by fingerprint header
app.disable('x-powered-by');

// Simple in-memory cache for verified Google OAuth bearer tokens (short TTL)
const tokenVerifyCache = new Map<string, number>();

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918
    if (a === 192 && b === 168) return true; // RFC 1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // unique local
    if (normalized.startsWith('fe80:')) return true; // link-local
    if (normalized.startsWith('ff')) return true; // multicast
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice('::ffff:'.length);
      return isPrivateOrReservedIp(mapped);
    }
    return false;
  }

  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw Object.assign(new Error('Invalid URL format. Please paste a full https:// or http:// link.'), {
      status: 400,
      code: 'INVALID_URL',
    });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw Object.assign(new Error('Only http:// and https:// URLs are supported.'), {
      status: 400,
      code: 'INVALID_SCHEME',
    });
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host === 'metadata.google.internal'
  ) {
    throw Object.assign(
      new Error('Local or private network links cannot be fetched by the server. Download the file manually and upload it directly.'),
      { status: 400, code: 'BLOCKED_HOST' }
    );
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw Object.assign(
        new Error('Private IP addresses cannot be imported directly. Please download and upload the file manually.'),
        { status: 400, code: 'BLOCKED_IP' }
      );
    }
    return parsed;
  }

  let resolved: Array<{ address: string }>;
  try {
    resolved = await dns.lookup(host, { all: true });
  } catch {
    throw Object.assign(
      new Error('Could not reach that domain. Check the URL or verify your internet connection.'),
      { status: 502, code: 'DNS_FAILED' }
    );
  }

  if (!resolved.length || resolved.some((entry) => isPrivateOrReservedIp(entry.address))) {
    throw Object.assign(
      new Error('This URL resolves to a private or restricted address and cannot be fetched remotely.'),
      { status: 400, code: 'BLOCKED_IP' }
    );
  }

  return parsed;
}

async function verifyGoogleBearerToken(authHeader?: string): Promise<boolean> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length < 16) return false;

  const now = Date.now();
  const cachedUntil = tokenVerifyCache.get(token);
  if (cachedUntil && cachedUntil > now) {
    return true;
  }

  // Prune expired cache entries lightly
  if (tokenVerifyCache.size > 200) {
    for (const [k, exp] of tokenVerifyCache.entries()) {
      if (exp <= now) tokenVerifyCache.delete(k);
    }
  }

  try {
    const res = await fetch(
      `https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=${encodeURIComponent(token)}`,
      { method: 'GET', signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return false;
    tokenVerifyCache.set(token, now + 60_000);
    return true;
  } catch {
    return false;
  }
}

function extractFilenameFromHeaders(contentDisposition: string | null, urlObj: URL): string {
  if (contentDisposition) {
    const utf8Match = contentDisposition.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
    if (utf8Match?.[1]) {
      try {
        return decodeURIComponent(utf8Match[1]).replace(/[\\/:*?"<>|]+/g, '_').trim();
      } catch {
        // fall through
      }
    }
    const basicMatch = contentDisposition.match(/filename\s*=\s*"?([^";]+)"?/i);
    if (basicMatch?.[1]) {
      return basicMatch[1].replace(/[\\/:*?"<>|]+/g, '_').trim();
    }
  }
  const parts = urlObj.pathname.split('/').filter(Boolean);
  const last = parts.length > 0 ? parts[parts.length - 1] : 'imported-document';
  try {
    return decodeURIComponent(last).replace(/[\\/:*?"<>|]+/g, '_').trim() || 'imported-document';
  } catch {
    return 'imported-document';
  }
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'study-library' });
});

app.get('/api/network-info', (_req: Request, res: Response) => {
  const interfaces = os.networkInterfaces();
  const addresses: string[] = [];
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
        addresses.push(info.address);
      }
    }
  }
  const rank = (ip: string) =>
    ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2;
  addresses.sort((a, b) => rank(a) - rank(b));
  res.json({ port: PORT, localIps: addresses });
});

/**
 * Stateless streaming proxy for "Import from Moodle / Document URL".
 * Never writes files to disk and never stores user credentials.
 * Validates caller Google OAuth bearer token and blocks private/internal URLs.
 */
app.post('/api/moodle-proxy', async (req: Request, res: Response) => {
  const isAuthorized = await verifyGoogleBearerToken(req.headers.authorization);
  if (!isAuthorized) {
    res.status(401).json({
      error: 'Please sign in with Google before importing a document from a URL.',
      code: 'UNAUTHENTICATED',
    });
    return;
  }

  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  if (!rawUrl) {
    res.status(400).json({ error: 'Please paste a direct document URL.', code: 'MISSING_URL' });
    return;
  }

  try {
    let currentUrl = await assertSafePublicUrl(rawUrl);
    let upstreamRes: globalThis.Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'StudyLibrary-DocumentFetcher/1.0',
          Accept: '*/*',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw Object.assign(new Error('The source server returned an incomplete redirect.'), {
            status: 502,
            code: 'BAD_REDIRECT',
          });
        }
        const nextRaw = new URL(location, currentUrl).toString();
        const lowerNext = nextRaw.toLowerCase();
        if (
          lowerNext.includes('/login') ||
          lowerNext.includes('signin') ||
          lowerNext.includes('sso') ||
          lowerNext.includes('shibboleth')
        ) {
          throw Object.assign(
            new Error(
              'This Moodle link requires an interactive college sign-in. Download the document while signed in to Moodle, then upload it manually into Study Library.'
            ),
            { status: 403, code: 'AUTH_REQUIRED' }
          );
        }
        currentUrl = await assertSafePublicUrl(nextRaw);
        continue;
      }

      upstreamRes = response;
      break;
    }

    if (!upstreamRes) {
      throw Object.assign(new Error('Too many redirects while fetching that URL.'), {
        status: 502,
        code: 'TOO_MANY_REDIRECTS',
      });
    }

    if (upstreamRes.status === 401 || upstreamRes.status === 403) {
      res.status(403).json({
        error:
          'Access was denied by Moodle or the source server. Sign in to Moodle in your browser, download the file, and upload it manually to save it permanently to Google Drive.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    if (!upstreamRes.ok) {
      res.status(502).json({
        error: `The source link returned HTTP ${upstreamRes.status}. Verify the URL is active and try again.`,
        code: 'UPSTREAM_ERROR',
      });
      return;
    }

    const contentType = (upstreamRes.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim().toLowerCase();
    const contentLengthHeader = upstreamRes.headers.get('content-length');
    if (contentLengthHeader && Number(contentLengthHeader) > MAX_IMPORT_BYTES) {
      res.status(413).json({
        error: 'This file is larger than 50 MB. Please download it manually and upload it using resumable upload.',
        code: 'FILE_TOO_LARGE',
      });
      return;
    }

    // If Moodle returns a web login page instead of the actual document, explain clearly.
    if (contentType === 'text/html' && !currentUrl.pathname.toLowerCase().endsWith('.html')) {
      res.status(422).json({
        error:
          'That link opened a web page (such as a Moodle login or course page) instead of a downloadable document. Please sign in to Moodle, download the file directly, and upload it to Study Library.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    const reader = upstreamRes.body?.getReader();
    if (!reader) {
      res.status(502).json({ error: 'The source server returned an empty response.', code: 'EMPTY_BODY' });
      return;
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_IMPORT_BYTES) {
          await reader.cancel();
          res.status(413).json({
            error: 'This file exceeds the 50 MB direct-import limit. Please download it and upload directly.',
            code: 'FILE_TOO_LARGE',
          });
          return;
        }
        chunks.push(value);
      }
    }

    const buffer = Buffer.concat(chunks, totalBytes);
    const filename = extractFilenameFromHeaders(upstreamRes.headers.get('content-disposition'), currentUrl);

    res.setHeader('Content-Type', contentType || 'application/octet-stream');
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('X-Study-Library-Filename', encodeURIComponent(filename));
    res.setHeader('X-Study-Library-Content-Type', contentType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buffer);
  } catch (err: any) {
    const status = typeof err?.status === 'number' ? err.status : 502;
    const code = typeof err?.code === 'string' ? err.code : 'FETCH_FAILED';
    const message =
      err?.name === 'TimeoutError'
        ? 'The source server took too long to respond. Moodle may be busy — please try again shortly or upload the file manually.'
        : err?.message || 'Unable to fetch the document from that URL.';
    res.status(status).json({ error: message, code });
  }
});

async function startServer() {
  const distPath = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distPath, 'index.html');
  const useStaticProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(distIndex));

  if (useStaticProd && fs.existsSync(distIndex)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Study Library server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Study Library server:', err);
  process.exit(1);
});
