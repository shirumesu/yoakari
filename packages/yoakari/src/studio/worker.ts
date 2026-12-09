// Cloudflare Worker for a site deployed with Workers static assets: answers the studio's GitHub sign-in
// (/studio/auth/*), leaves every other request to the static files, and can rebuild the site on a schedule so
// what is fetched at build time (the friends' posts and screenshots, the Bangumi snapshot...) stays fresh.
//
// wrangler.jsonc of the site:
//   "main": "./worker.ts",                 // a file with: export { default } from 'astro-yoakari/studio/worker';
//   "assets": { "directory": "./dist", "binding": "ASSETS", "run_worker_first": ["/studio/auth/*"] },
//   "vars": { "GITHUB_CLIENT_ID": "<the GitHub App's client id>" }
// and the secret GITHUB_CLIENT_SECRET (Cloudflare dashboard → the Worker → Settings → Variables and Secrets).
//
// Scheduled rebuilds: "triggers": { "crons": ["0 */6 * * *"] } in wrangler.jsonc, and the secret DEPLOY_HOOK_URL,
// a Deploy Hook of the Worker's builds (dashboard → the Worker → Settings → Builds → Deploy Hooks).
import { AUTH_PREFIX, type AuthEnv, handleAuth } from './auth.ts';

interface Env extends AuthEnv {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  DEPLOY_HOOK_URL?: string;
}

export default {
  fetch(req: Request, env: Env): Promise<Response> {
    if (new URL(req.url).pathname.startsWith(AUTH_PREFIX)) return handleAuth(req, env);
    return env.ASSETS.fetch(req);
  },

  async scheduled(_event: unknown, env: Env): Promise<void> {
    if (!env.DEPLOY_HOOK_URL) throw new Error('yoakari: a cron trigger fired, but the secret DEPLOY_HOOK_URL (the Deploy Hook to call) is not set');
    const res = await fetch(env.DEPLOY_HOOK_URL, { method: 'POST' });
    if (!res.ok) throw new Error(`yoakari: the Deploy Hook answered HTTP ${res.status}: ${await res.text()}`);
  },
};
