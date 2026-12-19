// Where the browser tests run. Shared by the server script, the Playwright config and the tests.
export const PORT = Number(process.env.E2E_PORT ?? 3200);
export const APP_URL = `http://localhost:${PORT}`;
export const DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgres://toralane@127.0.0.1:5432/toralane_e2e';
