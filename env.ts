import { z } from 'zod';

// Typed env (probed by @solidjs/vite-plugin). Server vars are read from
// process.env at boot through `virtual:solid-env/server`.
export default {
  server: {
    DATABASE_URL: z.string().min(1),
    BETTER_AUTH_SECRET: z.string().min(32),
    APP_URL: z.url().default('http://localhost:3000'),
  },
  client: {},
};
