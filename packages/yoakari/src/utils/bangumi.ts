// Bangumi (bgm.tv) collections: what the page shows of them, shared by the build-time snapshot and the
// browser (components/Bangumi.svelte).
import type { bangumiTypes } from '../config.ts';

export type Kind = (typeof bangumiTypes)[number];
/** One collected subject, cut down to the fields the page uses. */
export type Item = {
  subject_id: number;
  /** bgm collection type: 1 wish, 2 done, 3 doing, 4 on hold, 5 dropped */
  type: 1 | 2 | 3 | 4 | 5;
  rate: number;
  ep_status: number;
  vol_status: number;
  comment: string | null;
  subject: { name: string; name_cn: string; date: string | null; eps: number; volumes: number; images: { common: string } | null };
};
export type Page = { total: number; data: Item[] };

export const SUBJECT_TYPE: Record<Kind, number> = { anime: 2, book: 1, game: 4, music: 3, real: 6 };
// the API turns away requests without a User-Agent (the browser sends its own)
export const USER_AGENT = 'yoakari (https://github.com/shirumesu/yoakari)';

export const collectionsUrl = (api: string, user: string, kind: Kind, limit: number, offset: number) =>
  `${api.replace(/\/$/, '')}/v0/users/${encodeURIComponent(user)}/collections?subject_type=${SUBJECT_TYPE[kind]}&limit=${limit}&offset=${offset}`;

/** Drops what the page never shows (tags, scores, summaries…), which is most of each item. */
export const trim = (page: Page): Page => ({
  total: page.total,
  data: page.data.map(({ subject_id, type, rate, ep_status, vol_status, comment, subject: s }) => ({
    subject_id, type, rate, ep_status, vol_status, comment,
    subject: { name: s.name, name_cn: s.name_cn, date: s.date, eps: s.eps, volumes: s.volumes, images: s.images && { common: s.images.common } },
  })),
});
