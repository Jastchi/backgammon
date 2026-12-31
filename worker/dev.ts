// The Worker as deployed, except that dev-seed.mts, which signs up and plays for many people at once, meets no limits.
// Only wrangler.local.json starts it; what Terraform deploys starts index.ts.
import type { Env } from './http';
import worker from './index';
import { unlimited } from './unlimited';

export { Hub } from './index';

export default {
  ...worker,
  fetch: (req: Request, env: Env, ctx: ExecutionContext) => worker.fetch(req, req.headers.has('x-seed') ? { ...env, VISITORS: unlimited } : env, ctx),
};
