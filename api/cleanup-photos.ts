import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { cleanupPreviousDaysPhotos } from '../server/supabaseStore.ts';

function isAuthorizedCron(req: IncomingMessage): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return true;
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length);
  const a = Buffer.from(token);
  const b = Buffer.from(cronSecret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (!isAuthorizedCron(req)) {
    res.statusCode = 401;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
    return;
  }

  try {
    const { deletedCount } = await cleanupPreviousDaysPhotos();
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, deletedCount }));
  } catch (err) {
    console.error('[Vercel Cron 00:00 Cleanup] Error:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Cleanup failed',
      })
    );
  }
}
