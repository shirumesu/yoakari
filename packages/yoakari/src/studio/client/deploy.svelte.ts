// After a commit: follow it until the site is served from it. Every build writes /studio/build.json with the
// commit it was built from (index.ts), so "live" means that commit is the studio's or a later one: a build
// host may skip a commit when the next one comes right after it (Cloudflare marks that build "skipped") and
// only build the newer one. The checks GitHub reports on the commit (Cloudflare Workers Builds posts one when
// its build ends) tell a failed build, and decide alone where there is no stamp (`astro dev`).
// The watch is kept in localStorage: a reload carries on following it.
import { studio } from './env.ts';
import { type Check, checks, contains } from './github.ts';

export type DeployState = 'idle' | 'building' | 'live' | 'failed' | 'stalled' | 'error';
export interface DeployLink {
  label: string;
  url: string;
}

export const deploy = $state({
  state: 'idle' as DeployState,
  sha: '',
  commitUrl: '',
  /** pages of the commit to open once it is live */
  links: [] as DeployLink[],
  startedAt: 0,
  /** the checks on the commit passed, the site does not serve it yet */
  built: false,
  checks: [] as Check[],
  error: '',
  /** ticks every second while building, for the elapsed time */
  now: Date.now(),
});

const KEY = `yoakari-studio-deploy:${studio.repo}`;
const POLL_MS = 5000;
/** Builds take 1–3 minutes; one that is not live after this has most likely stopped somewhere. */
const STALL_MS = 15 * 60_000;
const STAMP = '/studio/build.json';

type Saved = Pick<typeof deploy, 'state' | 'sha' | 'commitUrl' | 'links' | 'startedAt'>;

function save() {
  if (deploy.state === 'idle') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, JSON.stringify({ state: deploy.state, sha: deploy.sha, commitUrl: deploy.commitUrl, links: deploy.links, startedAt: deploy.startedAt } satisfies Saved));
}

function finish(state: Exclude<DeployState, 'idle' | 'building'>, error = '') {
  clearTimeout(timer);
  clearInterval(clock);
  deploy.state = state;
  deploy.error = error;
  save();
}

/** The commit the site serves; null when it has no stamp (`astro dev`, or a build outside a git checkout). */
async function liveCommit(): Promise<string | null> {
  const res = await fetch(STAMP, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${STAMP} 返回 HTTP ${res.status}`);
  return ((await res.json()) as { commit: string | null }).commit;
}

/** Whether a served commit includes the watched one, asked once per served commit. */
const included = new Map<string, boolean>();
async function servesWatched(live: string) {
  const key = `${deploy.sha}:${live}`;
  if (!included.has(key)) included.set(key, await contains(live, deploy.sha));
  return included.get(key)!;
}

let timer = 0;
let clock = 0;
let run = 0;

async function tick(n: number) {
  try {
    const [live, list] = await Promise.all([liveCommit(), checks(deploy.sha)]);
    if (n !== run) return;
    deploy.checks = list;
    const done = list.length > 0 && list.every((c) => c.state === 'success');
    if (list.some((c) => c.state === 'failure')) return finish('failed');
    const isLive = live === null ? done : await servesWatched(live);
    if (n !== run) return;
    if (isLive) return finish('live');
    deploy.built = done;
    if (Date.now() - deploy.startedAt > STALL_MS) return finish('stalled');
    timer = window.setTimeout(() => tick(n), POLL_MS);
  } catch (err) {
    if (n !== run) return;
    console.error('yoakari studio: following the build failed', err);
    finish('error', (err as Error).message);
  }
}

function follow() {
  const n = ++run;
  clearTimeout(timer);
  clearInterval(clock);
  Object.assign(deploy, { state: 'building', built: false, checks: [], error: '', now: Date.now() });
  save();
  clock = window.setInterval(() => (deploy.now = Date.now()), 1000);
  timer = window.setTimeout(() => tick(n), 3000);
}

/** Starts following a commit (a newer commit replaces the one followed so far: it includes it). */
export function watch(sha: string, commitUrl: string, links: DeployLink[]) {
  Object.assign(deploy, { sha, commitUrl, links, startedAt: Date.now() });
  follow();
}

/** Asks again after a stall or an error, keeping the time the commit was made. */
export const retryDeploy = () => follow();

export function closeDeploy() {
  run++;
  clearTimeout(timer);
  clearInterval(clock);
  deploy.state = 'idle';
  save();
}

/** Picks up the watch of the last visit: a build still under way is followed again. */
export function resumeDeploy() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return;
  const saved = JSON.parse(raw) as Saved;
  Object.assign(deploy, saved);
  if (saved.state === 'building') follow();
}
