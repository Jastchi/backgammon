import type { Env } from './http';

/** Never refuses. For local entry points only (dev.ts, test/slow-writes.ts): nothing that is deployed may import it. */
export const unlimited = { limit: async () => ({ success: true }) } as unknown as Env['VISITORS'];
