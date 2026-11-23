import type { IncomingMessage, ServerResponse } from 'http';
import { createApiApp } from '../server.ts';

const app = createApiApp();

type VercelRequest = IncomingMessage & {
  body?: unknown;
  _body?: boolean;
  readableEnded?: boolean;
};

export default function handler(req: VercelRequest, res: ServerResponse) {
  if (req.url && !req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? req.url : `/${req.url}`}`;
  }
  if (req.readableEnded && req.body !== undefined && req._body === undefined) {
    req._body = true;
  }
  return app(
    req as unknown as Parameters<typeof app>[0],
    res as unknown as Parameters<typeof app>[1]
  );
}
