// The server middleware chain: auth endpoints, then the external REST API
// and the MCP endpoint, then everything the framework serves (pages and
// server functions).
import type { StartMiddleware } from '@solidjs/vite-plugin';

import { auth, http } from './server/runtime';

const external: StartMiddleware = async (event, next) => {
  const { pathname } = new URL(event.request.url);
  if (pathname.startsWith('/api/auth/')) return auth.handler(event.request);
  return (await http.handle(event.request)) ?? next();
};

export default [external] satisfies StartMiddleware[];
