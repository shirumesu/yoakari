/** Whole days from `since` (a date the config gives, e.g. 2024-09-01) to `now`; the build and the browser both count. */
export const daysSince = (since: string, now = Date.now()) => Math.floor((now - new Date(since).getTime()) / 864e5);
