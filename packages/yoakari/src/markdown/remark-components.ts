import type { Element } from 'hast';
import type { Link, List, Nodes, Paragraph, PhrasingContent, Root, RootContent } from 'mdast';
import type { ContainerDirective, LeafDirective, TextDirective } from 'mdast-util-directive';
import type { Plugin } from 'unified';
import { visit } from 'unist-util-visit';
import type { GithubRepo, LinkMeta } from '../utils/remote.ts';
import { asBlock, asInline, h, icon, textOf } from './nodes.ts';

/** Fetches the cards' data at build time (utils/remote.ts); null when the request failed. */
export interface Remote {
  linkMeta(url: string): Promise<LinkMeta | null>;
  githubRepo(repo: string): Promise<GithubRepo | null>;
}

type Directive = ContainerDirective | LeafDirective | TextDirective;
/** Stops the build (or the studio's preview) with the message, pointing at the node's place in the file. */
type Fail = (message: string, node: Nodes) => never;

/**
 * Components written as directives (remark-directive), styled in prose.css, made interactive by client/prose.ts:
 * - `::::tabs` holding `:::tab[Title]` blocks: a tab group (all panels stacked without JavaScript)
 * - `:::fold[Title]` (or `:::details`, `{open}` to start open): a block that opens and closes
 * - `:button[Text]{href="…"}`: a pill-shaped link
 * - `:::timeline` around a list whose items start with a bold date; `:::steps` around a list;
 *   `:::filetree` around a nested list of names (a name with children or ending in `/` is a folder,
 *   a bold one is highlighted, text after it is a comment)
 * - `::link{url="…"}`: a card with the page's title, description and image (`title` / `desc` / `image` override)
 * - `::github{repo="owner/name"}`: a card with the repository's description, stars, forks, language and licence
 * - `::bilibili{id="BV…"}` (or `av…`, optional `page`): a video player that loads only when the visitor asks
 *
 * Runs before remarkYoakari, which turns unknown directives back into text: everything here is replaced by
 * ordinary nodes, or keeps its container directive (which remarkYoakari leaves alone).
 * `remote` fetches the cards' data; without it (the studio's preview, in the browser) no request is made and
 * the cards show what the Markdown says.
 */
export const remarkComponents: Plugin<[{ remote?: Remote }?], Root> = (options) => {
  const remote = options?.remote;
  return async (tree, file) => {
    const fail: Fail = (message, node) => file.fail(message, node);
    const jobs: Array<Promise<void>> = [];
    let tabGroups = 0;

    visit(tree, (node, index, parent) => {
      if (node.type !== 'containerDirective' && node.type !== 'leafDirective' && node.type !== 'textDirective') return;
      const d = node as Directive;
      const attrs = d.attributes ?? {};
      const replace = (by: RootContent | PhrasingContent) => {
        if (!parent || index === undefined) throw new Error(`yoakari: the ${d.name} directive has no parent`);
        // keep the place in the file (the studio's preview keeps level with the editor by it)
        by.position = d.position;
        parent.children[index] = by as (typeof parent.children)[number];
      };

      switch (`${d.type}:${d.name}`) {
        case 'containerDirective:tabs':
          return tabs(d as ContainerDirective, ++tabGroups, fail);
        case 'containerDirective:tab':
          if (!d.data?.hName) fail(':::tab 要放在 ::::tabs 里面', d);
          return;
        case 'containerDirective:fold':
        case 'containerDirective:details':
          return fold(d as ContainerDirective, 'open' in attrs);
        case 'containerDirective:timeline':
          return timeline(onlyList(d as ContainerDirective, fail), d as ContainerDirective);
        case 'containerDirective:steps': {
          const list = onlyList(d as ContainerDirective, fail);
          list.ordered = true;
          d.data = { hName: 'div', hProperties: { className: ['steps'] } };
          return;
        }
        case 'containerDirective:filetree':
          fileTree(onlyList(d as ContainerDirective, fail), fail);
          d.data = { hName: 'div', hProperties: { className: ['filetree'] } };
          return;
        case 'textDirective:button': {
          if (!attrs.href) return fail(':button 要写链接，如 :button[文字]{href="https://…"}', d);
          if (!d.children.length) fail(':button 要写文字，如 :button[文字]{href="https://…"}', d);
          return replace(button(attrs.href, d.children as PhrasingContent[]));
        }
        case 'leafDirective:link': {
          const url = attrs.url;
          if (!url || !/^https?:\/\/[^/]/i.test(url)) return fail('::link 要写完整网址，如 ::link{url="https://…"}', d);
          const card = asBlock(h('a'));
          replace(card);
          // what the Markdown gives wins; with both title and description there is nothing to fetch
          const given: LinkMeta = {};
          if (attrs.title) given.title = attrs.title;
          if (attrs.desc) given.description = attrs.desc;
          if (attrs.image) given.image = attrs.image;
          jobs.push(
            (async () => {
              const fetched = remote && !(given.title && given.description) ? await remote.linkMeta(url) : null;
              Object.assign(card, asBlock(linkCard(url, { ...fetched, ...given })));
            })(),
          );
          return;
        }
        case 'leafDirective:github': {
          const repo = attrs.repo;
          if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return fail('::github 要写仓库，如 ::github{repo="withastro/astro"}', d);
          const card = asBlock(h('a'));
          replace(card);
          jobs.push(
            (async () => {
              Object.assign(card, asBlock(githubCard(repo, remote ? await remote.githubRepo(repo) : null)));
            })(),
          );
          return;
        }
        case 'leafDirective:bilibili':
          return replace(asBlock(bilibili(attrs, () => fail('::bilibili 要写视频号，如 ::bilibili{id="BV1xx411c7mD"}，分 P 用 page="2"', d))));
      }
    });
    await Promise.all(jobs);
  };
};

/** The `[label]` of a container directive, and the blocks after it. */
function splitLabel(d: ContainerDirective): [label: Paragraph | undefined, body: RootContent[]] {
  const first = d.children[0];
  return first?.type === 'paragraph' && first.data?.directiveLabel ? [first, d.children.slice(1) as RootContent[]] : [undefined, d.children as RootContent[]];
}

function onlyList(d: ContainerDirective, fail: Fail): List {
  const [list, ...rest] = d.children;
  if (list?.type !== 'list' || rest.length) return fail(`:::${d.name} 里面放一个列表（只放列表）`, d);
  return list;
}

function tabs(d: ContainerDirective, group: number, fail: Fail) {
  const panels = d.children;
  if (!panels.length) fail('::::tabs 里面没有 :::tab[标题] 块', d);
  const buttons = panels.map((panel, i) => {
    if (panel.type !== 'containerDirective' || panel.name !== 'tab') return fail('::::tabs 里只能放 :::tab[标题] 块', panel);
    const [label, body] = splitLabel(panel);
    if (!label) return fail('每个 :::tab 都要写标题，如 :::tab[npm]', panel);
    const title = textOf(label.children);
    const id = `tabs-${group}-${i + 1}`;
    panel.children = body as typeof panel.children;
    panel.data = {
      hName: 'div',
      hProperties: { className: i ? ['tab-panel'] : ['tab-panel', 'on'], role: 'tabpanel', id: `${id}-panel`, ariaLabelledBy: [`${id}-tab`], tabIndex: 0, dataLabel: title },
    };
    return h('button', { type: 'button', role: 'tab', id: `${id}-tab`, ariaControls: [`${id}-panel`], ariaSelected: i ? 'false' : 'true', tabIndex: i ? -1 : 0 }, [title]);
  });
  d.children = [asBlock(h('div', { className: ['tab-list'], role: 'tablist' }, buttons)), ...panels] as typeof d.children;
  d.data = { hName: 'div', hProperties: { className: ['tabs'] } };
}

function fold(d: ContainerDirective, open: boolean) {
  const [label, body] = splitLabel(d);
  const summary: Paragraph = {
    type: 'paragraph',
    children: [asInline(icon('chevron', 'ico fold-icon')), ...(label ? label.children : [{ type: 'text' as const, value: '详情' }])],
    data: { hName: 'summary' },
  };
  d.children = [summary, ...body] as typeof d.children;
  d.data = { hName: 'details', hProperties: { className: ['fold'], open } };
}

function button(href: string, label: PhrasingContent[]): Link {
  const external = /^(https?:)?\/\//i.test(href);
  return {
    type: 'link',
    url: href,
    children: [...label, ...(external ? [asInline(icon('external', 'ico'))] : [])],
    data: { hProperties: { className: ['btn-link'], ...(external ? { target: '_blank', rel: ['noopener'] } : {}) } },
  };
}

/** Each item's leading bold text is its date. */
function timeline(list: List, d: ContainerDirective) {
  for (const item of list.children) {
    const para = item.children[0];
    if (para?.type !== 'paragraph' || para.children[0]?.type !== 'strong') continue;
    para.children[0].data = { hName: 'span', hProperties: { className: ['timeline-date'] } };
    const next = para.children[1];
    if (next?.type === 'text') next.value = next.value.replace(/^\s+/, '');
  }
  d.data = { hName: 'div', hProperties: { className: ['timeline'] } };
}

function fileTree(list: List, fail: Fail) {
  for (const item of list.children) {
    const [first, ...rest] = item.children;
    if (first?.type !== 'paragraph') return fail(':::filetree 的每一项都以文件名开头', item);
    const [lead, ...after] = first.children;
    let name: string;
    let comment: PhrasingContent[];
    const highlight = lead?.type === 'strong';
    if (lead?.type === 'strong') {
      name = textOf(lead.children);
      comment = after;
    } else if (lead?.type === 'text' || lead?.type === 'inlineCode') {
      const [, word, tail] = /^\s*(\S+)\s*([\s\S]*)$/.exec(lead.value) ?? fail(':::filetree 的每一项都以文件名开头', item);
      name = word;
      comment = [...(tail ? [{ type: 'text' as const, value: tail }] : []), ...after];
    } else return fail(':::filetree 的每一项都以文件名开头', item);
    const head = comment[0];
    if (head?.type === 'text') head.value = head.value.replace(/^\s+/, '');

    const sub = rest.find((c): c is List => c.type === 'list');
    const dir = Boolean(sub) || name.endsWith('/');
    first.data = { hName: 'span', hProperties: { className: ['ft-entry'] } };
    first.children = [
      asInline(icon(dir ? 'folder' : 'file', 'ico')),
      asInline(h('span', { className: highlight ? ['ft-name', 'hl'] : ['ft-name'] }, [name.replace(/\/$/, '')])),
      ...(comment.length && textOf(comment).trim() ? [{ type: 'emphasis' as const, children: comment, data: { hName: 'span', hProperties: { className: ['ft-note'] } } }] : []),
    ];
    item.data = { hProperties: { className: [dir ? 'dir' : 'file'] } };
    if (sub) fileTree(sub, fail);
  }
}

const external = { target: '_blank', rel: ['noopener'] };

function linkCard(url: string, m: LinkMeta): Element {
  const host = new URL(url).host;
  return h('a', { className: ['link-card'], href: url, ...external }, [
    h('span', { className: ['lc-text'] }, [
      h('span', { className: ['lc-title'] }, [m.title ?? host]),
      ...(m.description ? [h('span', { className: ['lc-desc'] }, [m.description])] : []),
      h('span', { className: ['lc-site'] }, [
        m.icon ? h('img', { className: ['lc-icon'], src: m.icon, alt: '', width: 16, height: 16, loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' }) : icon('link', 'ico'),
        m.siteName && m.siteName !== host ? `${m.siteName} · ${host}` : host,
      ]),
    ]),
    ...(m.image ? [h('img', { className: ['lc-image'], src: m.image, alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer' })] : []),
  ]);
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const forkIcon = () =>
  h('svg', { className: ['ico'], viewBox: '0 0 24 24', ariaHidden: 'true' }, [
    h('circle', { cx: '6', cy: '5', r: '2' }),
    h('circle', { cx: '18', cy: '5', r: '2' }),
    h('circle', { cx: '12', cy: '19', r: '2' }),
    h('path', { d: 'M6 7v1a4 4 0 0 0 4 4h4a4 4 0 0 0 4-4V7M12 12v5' }),
  ]);

/** A repository card; `r` is null in the studio's preview and when GitHub did not answer. */
function githubCard(repo: string, r: GithubRepo | null): Element {
  const [owner, name] = (r?.name ?? repo).split('/');
  const facts = r ? [r.language, `${compact.format(r.stars)} 星标`, `${compact.format(r.forks)} 分叉`, r.license].filter(Boolean) : [];
  return h('a', { className: ['gh-card'], href: r?.url ?? `https://github.com/${repo}`, ...external, ariaLabel: [`GitHub 仓库 ${owner}/${name}`, r?.description, ...facts].filter(Boolean).join('，') }, [
    h('span', { className: ['gh-head'] }, [
      icon('github', 'ico'),
      h('span', { className: ['gh-repo'] }, [h('span', { className: ['gh-owner'] }, [`${owner}/`]), h('b', {}, [name])]),
      ...(r?.archived ? [h('span', { className: ['gh-badge'] }, ['已归档'])] : []),
    ]),
    ...(r?.description ? [h('span', { className: ['gh-desc'] }, [r.description])] : []),
    ...(r
      ? [
          h('span', { className: ['gh-meta'] }, [
            ...(r.language ? [h('span', {}, [h('i', { className: ['gh-dot'], style: r.languageColor ? `--c:${r.languageColor}` : undefined }), r.language])] : []),
            h('span', {}, [icon('star', 'ico'), compact.format(r.stars)]),
            h('span', {}, [forkIcon(), compact.format(r.forks)]),
            ...(r.license ? [h('span', {}, [r.license])] : []),
          ]),
        ]
      : []),
  ]);
}

/**
 * A poster that links to the video on bilibili.com; client/prose.ts swaps it for the player (`data-player`)
 * when clicked, so nothing is requested from bilibili before the visitor asks.
 */
function bilibili(attrs: Record<string, string | null | undefined>, invalid: () => never): Element {
  const m = attrs.id ? /^(?:(BV[0-9A-Za-z]{10})|[aA][vV](\d+))$/.exec(attrs.id) : null;
  if (!m) return invalid();
  const page = attrs.page ? Number(attrs.page) : 1;
  if (!Number.isInteger(page) || page < 1) invalid();
  const video = m[1] ?? `av${m[2]}`;
  // autoplay: the player only exists once the visitor has clicked play
  const player = new URLSearchParams({ isOutside: 'true', ...(m[1] ? { bvid: m[1] } : { aid: m[2] }), p: String(page), autoplay: '1', danmaku: '0', high_quality: '1' });
  const label = page > 1 ? `${video} P${page}` : video;
  return h('div', { className: ['bili'], dataPlayer: `https://player.bilibili.com/player.html?${player}` }, [
    h('a', { className: ['bili-poster'], href: `https://www.bilibili.com/video/${video}/${page > 1 ? `?p=${page}` : ''}`, ...external, ariaLabel: `播放 B 站视频 ${label}` }, [
      h('span', { className: ['bili-play'] }, [icon('play', 'ico')]),
      h('span', { className: ['bili-text'] }, [h('b', {}, ['B 站视频']), h('small', {}, [label])]),
      icon('bilibili', 'bili-mark'),
    ]),
  ]);
}
