import { z } from 'astro/zod';

/** Icon names available in the built-in sprite (src/components/Sprite.astro). */
export const iconNames = [
  'home', 'archive', 'tv', 'link', 'user', 'search', 'sun', 'moon', 'menu', 'up', 'calendar', 'pen',
  'clock', 'tag', 'folder', 'code', 'rss', 'mail', 'copy', 'check', 'info', 'bulb', 'alert', 'list',
  'megaphone', 'flower', 'image', 'book', 'music', 'heart', 'star', 'camera', 'globe', 'github', 'bilibili',
  'palette', 'chat', 'eye', 'play', 'pause', 'next', 'prev', 'volume', 'dice', 'layers', 'grid', 'rows', 'columns',
  'type', 'box', 'coffee', 'laptop', 'history', 'compass', 'external', 'file', 'chevron', 'login', 'logout', 'feather',
  'close',
] as const;
/** Form widgets of the studio's settings page beyond the plain inputs (Field.svelte). */
export type FieldWidget = 'hue' | 'icon' | 'textarea' | 'image';
/** Title and help text of a field in the studio's settings form (they end up in the JSON Schema). */
const m = (title: string, description?: string, widget?: FieldWidget) => ({
  title,
  ...(description ? { description } : {}),
  ...(widget ? { 'x-widget': widget } : {}),
});
const icon = z.enum(iconNames).meta(m('图标', undefined, 'icon'));

/** Bangumi subject types the page can show. */
export const bangumiTypes = ['anime', 'book', 'game', 'music', 'real'] as const;
/** A route like `/links/`: leading and trailing slash. */
const routePath = z.string().regex(/^\/[\w\-/]*\/$/, 'must start and end with "/", e.g. "/links/"');

const linkSchema = z.strictObject({
  label: z.string().meta(m('文字')),
  href: z.string().meta(m('链接', '站内路径（/archive/）或完整网址')),
  icon: icon.optional(),
});
/** A navigation link; one with `children` opens a small menu in the navbar (and a nested list in the drawer). */
const navLinkSchema = linkSchema.extend({
  children: z.array(linkSchema).optional().meta(m('下拉菜单', '顶栏里点开后的几项；侧栏和手机菜单里显示成缩进的一组')),
});
/** Sidebar cards, shown in the order listed; `tabs` is one card holding the ones in `sidebarTabs`. */
export const sidebarWidgets = ['profile', 'nav', 'notice', 'stats', 'recent', 'categories', 'tags', 'calendar', 'comments', 'tabs'] as const;
/** The cards that can share the tabbed card. */
export const tabWidgets = ['notice', 'stats', 'recent', 'categories', 'tags', 'calendar', 'comments'] as const;
export type TabWidget = (typeof tabWidgets)[number];
const widgetLabels = { profile: '资料卡', nav: '导航', notice: '公告', stats: '站点统计', recent: '最近文章', categories: '分类', tags: '标签云', calendar: '发文日历', comments: '最新评论' };
/** Layouts of the post list on the home page. */
export const listStyles = ['cards', 'grid', 'masonry'] as const;
/** The tiles of the projects page: what a project's state is called, how much of the wall it takes, how it is coloured. */
export const projectStatus = { active: '在做', maintained: '维护中', paused: '暂停', archived: '已归档' } as const;
const projectSizes = { small: '小（1×1）', medium: '中（2×1，横）', tall: '竖（1×2）', large: '大（2×2）' } as const;
const projectStyles = { aurora: '极光', glass: '毛玻璃', holo: '镭射', spotlight: '聚光', photo: '图片' } as const;
const keysOf = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
/** A hue on the OKLCH wheel. */
const hue = (title: string, description?: string) => z.number().min(0).max(360).meta(m(title, description, 'hue'));
/** An image of the site: a `./path` in the project (optimised at build), a path under `public/`, or a URL. */
const siteImage = (title: string, description: string) => z.string().meta(m(title, description, 'image'));

// Strict objects throughout: a misspelt or renamed option is an error, not a setting that quietly does nothing.
export const configSchema = z.strictObject({
  /** Path of the JSON Schema, for editor completion in yoakari.config.json. */
  $schema: z.string().optional(),
  /** Site name, shown in the navbar, the hero and the page titles. */
  title: z.string().meta(m('站点名称', '显示在顶栏、首页横幅和网页标题里')),
  /** Icon of the site (path under `public/`, or a URL): `.ico`, `.png` or `.svg`. */
  favicon: z.string().optional().meta(m('网站图标', 'public/ 下的路径或网址：.ico、.png 或 .svg')),
  /** Small line above the title in the home hero (e.g. a romanised name). */
  subtitle: z.string().optional().meta(m('副标题', '首页横幅里标题上方的一小行，比如罗马音')),
  /** Default meta description. */
  description: z.string().default('').meta(m('站点简介', '搜索引擎和分享卡片用的默认描述')),
  /** `<html lang>`. Only Chinese UI strings exist for now. */
  lang: z.string().default('zh-CN').meta(m('语言', '<html lang>，界面文字目前只有中文')),
  /** IANA time zone used when printing post dates. */
  timezone: z.string().default('UTC').meta(m('时区', '显示文章日期用的 IANA 时区，如 Asia/Shanghai')),
  /** Primary hue on the OKLCH wheel (sakura pink is 355). Every derived colour follows it. */
  hue: hue('主色相', 'OKLCH 色相角，樱粉是 355；所有配色都跟着它变').default(355),
  /** Four hues offered as swatches in the visitor's palette, which can also follow the season of the visitor's date. */
  seasons: z.strictObject({
    spring: hue('春'),
    summer: hue('夏'),
    autumn: hue('秋'),
    winter: hue('冬'),
  }).default({ spring: 355, summer: 155, autumn: 40, winter: 245 })
    .meta(m('四季主题色', '访客打开调色板时可以选这四种颜色，或者让颜色跟着季节变（3–5 月春，6–8 月夏，9–11 月秋，12–2 月冬）')),
  author: z.strictObject({
    name: z.string().meta(m('名字')),
    /**
     * `./path` to an image in the project (made into small files at build time, recommended), a path under
     * `public/` or a URL (used as is). Without one, the first character of `avatarText` (or the name) is drawn on a gradient.
     */
    avatar: siteImage('头像', '项目里的图片写 ./ 开头的路径（构建时压成合适的尺寸，推荐）；也可以是 public/ 下的路径或网址（原样使用）；不填就在渐变上画一个字').optional(),
    avatarText: z.string().optional().meta(m('头像文字', '没有头像图片时画的字，默认取名字的第一个字')),
    /** Lines of the profile card's bio. */
    bio: z.array(z.string()).default([]).meta(m('简介', '资料卡上的几行字')),
  }).meta(m('作者')),
  /** Links in the navbar, the sidebar and the mobile drawer. */
  nav: z.array(navLinkSchema).default([
    { label: '首页', href: '/', icon: 'home' },
    { label: '归档', href: '/archive/', icon: 'archive' },
  ]).meta(m('导航', '顶栏、侧栏和手机菜单里的链接')),
  /** Round icon links on the profile card. */
  socials: z.array(linkSchema.required({ icon: true })).default([]).meta(m('社交链接', '资料卡下面的圆形图标')),
  hero: z.strictObject({
    /**
     * Background image: `./path` to an image in the project (made into several widths for different screens, with
     * its colours shown while it loads; recommended), a path under `public/` or a URL (used as is). Without one,
     * a soft OKLCH gradient is drawn.
     */
    image: siteImage('背景图', '项目里的图片写 ./ 开头的路径（构建时按屏幕宽度生成多个尺寸，加载前先显示它的主色，推荐）；也可以是 public/ 下的路径或网址（原样使用）；不填就画柔和的渐变').optional(),
    /** More images for the home hero, which cross-fades through `image` and these. */
    slides: z.array(siteImage('图片', '写法和「背景图」一样')).default([])
      .meta(m('轮播图', '首页横幅在「背景图」和这些图之间轮流淡入淡出；其他页面只用「背景图」')),
    interval: z.number().min(3).default(8).meta(m('轮播间隔', '每张图停留的秒数')),
    shuffle: z.boolean().default(false).meta(m('随机开场', '每次打开首页从随机的一张开始')),
    /** A muted, looping video behind the home hero; `image` is its poster. */
    video: z.string().optional().meta(m('背景视频', '首页横幅的视频（mp4 / webm 的网址或 public/ 下的路径），静音循环；「背景图」是它加载前的封面。访客减少动态效果时只显示图片')),
    /** Small credit in the corner of the home hero. */
    credit: z.string().optional().meta(m('图片署名', '首页横幅角落的一小行字')),
    /** Line under the home title. */
    motto: z.string().optional().meta(m('标语', '首页标题下的一行字')),
  }).prefault({}).meta(m('横幅')),
  /** Cards of the sidebar, in this order (a post with headings shows its table of contents instead). The navbar
   *  has the links on wide screens and the drawer always adds them on narrow ones, so `nav` here repeats them. */
  sidebar: z.array(z.enum(sidebarWidgets)).default(['profile', 'notice', 'stats', 'recent', 'tags'])
    .meta({
      ...m('侧栏卡片', '按这个顺序显示；有小标题的文章，侧栏换成目录。「导航」和顶栏的链接重复，一般不用放（手机菜单里总会有）'),
      'x-labels': { ...widgetLabels, tabs: '分页卡' },
    }),
  /** What the tabbed card (`tabs` in `sidebar`) holds: one at a time, picked by the tabs on top. */
  sidebarTabs: z.array(z.enum(tabWidgets)).min(2).default(['recent', 'comments', 'tags', 'calendar'])
    .meta({ ...m('分页卡里的几项', '侧栏放了「分页卡」时，这几项合成一张卡，顶上的标签切换，一次只显示一项；侧栏太长时用它收起来'), 'x-labels': widgetLabels }),
  /** Layout of the post list on the home page; visitors can pick another one in the palette. */
  listStyle: z.enum(listStyles).default('cards')
    .meta({ ...m('文章列表样式', '访客可以在调色板里换成别的'), 'x-labels': { cards: '交错卡片', grid: '网格', masonry: '瀑布流' } }),
  /** Text of the notice card in the sidebar. */
  notice: z.string().optional().meta(m('公告', '侧栏公告卡片里的文字', 'textarea')),
  /** The day the site started (YYYY-MM-DD): used for the © range and the "running for N days" line. */
  since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().meta(m('建站日期', 'YYYY-MM-DD，用于版权年份和「已运行 N 天」')),
  /** Licence line at the end of every post. */
  license: z.strictObject({
    name: z.string().meta(m('名称')),
    url: z.url().optional().meta(m('链接')),
  }).optional().meta(m('许可协议', '每篇文章末尾的版权声明')),
  /** Posts per page on the home list. */
  postsPerPage: z.number().int().positive().default(8).meta(m('每页文章数')),
  /** Days after which a post marked `timely` gets a "may be out of date" note at its top. */
  outdatedAfter: z.number().int().positive().default(365)
    .meta(m('过时提醒', '标了「有时效性」的文章，最后更新超过这么多天后，在开头提示内容可能过时（天）')),
  code: z.strictObject({
    lineNumbers: z.boolean().default(true).meta(m('显示行号', '单行代码和终端命令不显示')),
    maxLines: z.number().int().min(0).default(24).meta(m('折叠长代码', '超过这么多行的代码块先收起，点一下展开；0 表示不折叠')),
  }).prefault({}).meta(m('代码块')),
  /** Falling petals canvas; visitors can switch it off in the palette. */
  petals: z.boolean().default(true).meta(m('樱花飘落', '访客可以在调色板里自己关掉')),
  /** A few petals burst from where the visitor clicks; visitors can switch it off in the palette. */
  clickPetals: z.boolean().default(true).meta(m('点击花瓣', '点击页面时迸出几片花瓣；访客可以在调色板里自己关掉')),
  /** The page title while the visitor is on another tab. */
  awayTitle: z.union([z.string().min(1), z.literal(false)]).default('(´･ω･`) 等你回来')
    .meta(m('离开时的标题', '访客切到别的标签页时，网页标题换成这句，回来时换回去')),
  /**
   * Serve the theme's fonts with the site: 资源圆体 (Resource Han Rounded CN) for text, cut down at build time to
   * the characters the pages use, and JetBrains Mono for code. Set false to use system fonts or your own.
   */
  webFonts: z.boolean().default(true).meta(m('主题字体', '正文用资源圆体，构建时只保留站点用到的字，代码用 JetBrains Mono，都随站点一起部署；关掉就用系统字体')),
  /** Turn every single line break in Markdown into `<br>` (as GitHub comments do) instead of joining the lines. */
  breaks: z.boolean().default(false).meta(m('保留单个换行', 'Markdown 里每个换行都变成 <br>（像 GitHub 评论那样），而不是把两行接起来')),
  /** Extra CSS files (paths relative to the project root, or package specifiers) loaded after the theme's own. */
  customCss: z.array(z.string()).default([]).meta(m('自定义 CSS', '在主题样式之后加载的 CSS 文件，路径相对项目根目录')),
  /** A page of bookmarks grouped by topic. Left out, the page is not built. */
  bookmarks: z.strictObject({
    /** Route of the page. */
    path: routePath.default('/links/').meta(m('页面路径')),
    title: z.string().default('书签').meta(m('标题')),
    description: z.string().optional().meta(m('说明')),
    /**
     * Icon service for links without their own `icon`; `{domain}` is replaced by the link's host.
     * Set false to draw the first letter of the title instead (no request leaves the visitor's browser).
     */
    favicon: z.union([z.string().includes('{domain}'), z.literal(false)]).default('https://a.favicon.im/{domain}')
      .meta(m('网站图标服务', '没写图标的链接用它取图标，{domain} 换成链接的域名；关掉就画标题的第一个字')),
    groups: z.array(z.strictObject({
      name: z.string().meta(m('分组名')),
      description: z.string().optional().meta(m('说明')),
      icon: icon.optional(),
      items: z.array(z.strictObject({
        title: z.string().meta(m('标题')),
        url: z.url().meta(m('网址')),
        description: z.string().optional().meta(m('说明')),
        /** Image URL or path under `public/`. */
        icon: z.string().optional().meta(m('图标', '图片网址或 public/ 下的路径')),
      })).meta(m('链接')),
    })).meta(m('分组')),
  }).optional().meta(m('书签页', '按主题分组的书签页面；不填就不生成')),
  /** A page listing the author's Bangumi (bgm.tv) collections, loaded in the visitor's browser. Left out, the page is not built. */
  bangumi: z.strictObject({
    path: routePath.default('/bangumi/').meta(m('页面路径')),
    title: z.string().default('番组计划').meta(m('标题')),
    description: z.string().optional().meta(m('说明')),
    /** Bangumi user name or numeric id. */
    user: z.string().meta(m('Bangumi 用户', '用户名或数字 id')),
    /** Subject types shown as tabs, in this order. */
    types: z.array(z.enum(bangumiTypes)).min(1).default(['anime', 'book', 'game', 'music'])
      .meta({ ...m('显示的类型', '按这个顺序显示成标签页'), 'x-labels': { anime: '动画', book: '书籍', game: '游戏', music: '音乐', real: '三次元' } }),
    api: z.url().default('https://api.bgm.tv').meta(m('API 地址')),
    /** Where a card links to; the subject id is appended. */
    subjectUrl: z.url().default('https://bgm.tv/subject/').meta(m('条目链接', '卡片链接到这里，后面接条目 id')),
  }).optional().meta(m('番组页', '列出 Bangumi 收藏的页面：构建时先取每类最近的一些，打开就能看到，其余在访客浏览器里补全；不填就不生成')),
  /** Short notes the author writes in the studio (src/content/moments); with Waline, visitors post on the same page. */
  moments: z.strictObject({
    path: routePath.default('/moments/').meta(m('页面路径')),
    title: z.string().default('动态').meta(m('标题')),
    description: z.string().optional().meta(m('说明')),
  }).optional().meta(m('动态页', '你在写作室里发的短动态；配了 Waline 时访客也能在这里发言。不填就不生成')),
  /** A page of the author's projects, each a card with its state and tags. */
  projects: z.strictObject({
    path: routePath.default('/projects/').meta(m('页面路径')),
    title: z.string().default('项目').meta(m('标题')),
    description: z.string().optional().meta(m('说明')),
    items: z.array(z.strictObject({
      title: z.string().meta(m('名称')),
      url: z.url().meta(m('网址')),
      description: z.string().optional().meta(m('说明')),
      /** Image URL or path under `public/`. */
      icon: z.string().optional().meta(m('图标', '图片网址或 public/ 下的路径')),
      tags: z.array(z.string()).default([]).meta(m('标签')),
      status: z.enum(keysOf(projectStatus)).default('active').meta({ ...m('状态'), 'x-labels': projectStatus }),
      size: z.enum(keysOf(projectSizes)).default('medium')
        .meta({ ...m('大小', '在项目墙上占几格：小的只放图标、名字和状态，大的连说明和标签一起放'), 'x-labels': projectSizes }),
      style: z.enum(keysOf(projectStyles)).default('aurora')
        .meta({ ...m('样式', '极光：几团光慢慢流转；毛玻璃：光斑隔着磨砂玻璃，鼠标放上去才飘；镭射：彩虹箔面跟着鼠标变色，整块跟着倾斜；聚光：深色底上一束光跟着鼠标走；图片：下面那张图铺满，慢慢推近'), 'x-labels': projectStyles }),
      /** The picture of the 图片 style: a `./path` in the project (made smaller at build time), a path under `public/`, or a URL. */
      image: siteImage('图片', '样式选「图片」时铺满整块：项目里的图片写 ./ 开头的路径（构建时压缩，推荐），也可以是 public/ 下的路径或网址').optional(),
      /** Left out, the hue follows from the title (toneOf). */
      hue: hue('颜色', '不选就按名称自动配色；「图片」样式里是字底下那层渐变的颜色').optional(),
    }).refine((p) => p.style !== 'photo' || p.image, { path: ['image'], message: '样式选了「图片」，要放一张图' })).meta(m('项目')),
  }).optional().meta(m('项目页', '项目墙，每个项目一块：大小、样式和颜色各自选；不填就不生成')),
  /**
   * Friend links: a card per site with a screenshot of it, and what everyone wrote lately (their RSS / Atom feeds),
   * both fetched at build time. Rebuild the site on a schedule to keep them fresh (studio/worker.ts).
   */
  friends: z.strictObject({
    path: routePath.default('/friends/').meta(m('页面路径')),
    title: z.string().default('友链').meta(m('标题')),
    description: z.string().optional().meta(m('说明')),
    /**
     * Screenshot service for sites without their own `screenshot`; `{url}` is replaced by the encoded address.
     * The picture is fetched at build time and served from this site. false: no screenshots fetched.
     */
    screenshot: z.union([z.string().includes('{url}'), z.literal(false)]).default('https://v1.screenshot.11ty.dev/{url}/opengraph/')
      .meta(m('截图服务', '没给截图的朋友用它截首页，{url} 换成编码后的网址；构建时取回来放进本站。关掉就不截图')),
    items: z.array(z.strictObject({
      name: z.string().meta(m('名字')),
      url: z.url().meta(m('网址')),
      /** Image URL or path under `public/`. */
      avatar: z.string().optional().meta(m('头像', '图片网址或 public/ 下的路径')),
      description: z.string().optional().meta(m('一句话介绍')),
      /** RSS or Atom; left out, the one the homepage links to (<link rel="alternate">) is used. */
      feed: z.url().optional().meta(m('订阅地址', 'RSS 或 Atom；不填就用对方首页里声明的那个')),
      screenshot: siteImage('截图', '自动截图不好看时（加载动画、人机验证页）换成你自己截的图').optional(),
    })).default([]).meta(m('朋友们')),
  }).optional().meta(m('友链页', '每个朋友一张带网站截图的卡片，下面是大家最近写的文章（构建时读各自的 RSS）。不填就不生成')),
  /** Waline (waline.js.org) gives comments, page views, likes, visitor posts on the moments page and the site's sign-in. */
  waline: z.strictObject({
    server: z.url().meta(m('服务地址', 'Waline 服务端的网址，不带 /ui/')),
    login: z.enum(['enable', 'disable', 'force']).default('enable')
      .meta({ ...m('登录方式'), 'x-labels': { enable: '可以匿名，也可以登录', force: '必须登录才能发言', disable: '只能匿名' } }),
    pageview: z.boolean().default(true).meta(m('浏览量', '文章和页面显示阅读次数')),
  }).optional().meta(m('评论与互动（Waline）', '评论、浏览量、喜欢、动态页的访客发言和站点登录都由 Waline 提供；不填就都没有')),
  analytics: z.strictObject({
    cloudflare: z.string().optional().meta(m('Cloudflare Web Analytics', '站点令牌：在 Cloudflare 后台 Web Analytics 里添加站点后给出的 token')),
    umami: z.strictObject({
      src: z.url().meta(m('脚本地址')),
      id: z.string().meta(m('网站 ID')),
    }).optional().meta(m('Umami')),
  }).optional().meta(m('访问统计', '只在后台记录，不在页面上显示')),
  /** Claiming the RSS feed in Folo (follow.is). */
  follow: z.strictObject({
    feedId: z.string().meta(m('feedId')),
    userId: z.string().meta(m('userId')),
  }).optional().meta(m('Folo 订阅源认证', '在 Folo 里认领这个站的 RSS 时给出的两个 ID')),
  /** A small player in the corner that keeps playing across pages; visitors can hide it in the palette. */
  music: z.strictObject({
    tracks: z.array(z.strictObject({
      title: z.string().meta(m('歌名')),
      artist: z.string().optional().meta(m('歌手')),
      src: z.string().meta(m('音频', 'mp3 / m4a / ogg / opus 的网址或 public/ 下的路径')),
      cover: z.string().optional().meta(m('封面', '图片网址或 public/ 下的路径')),
    })).min(1).meta(m('歌单')),
    volume: z.number().min(0).max(1).default(0.6).meta(m('默认音量', '0 到 1')),
  }).optional().meta(m('背景音乐', '角落里的小播放器，换页时不中断，不会自动播放；访客可以在调色板里隐藏。不填就没有')),
  /** The writing studio at `/studio/`: write posts and change these settings in the browser, and commit them to GitHub. */
  studio: z.strictObject({
    /** GitHub repository of the site, `owner/name`. */
    repo: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'must be "owner/name"').meta(m('仓库', 'GitHub 仓库，写成 owner/name')),
    branch: z.string().default('main').meta(m('分支', '提交到这个分支，构建平台从这里部署')),
    /** Folder of the site inside the repository ("" when the site is the whole repository). */
    root: z.string().regex(/^(?:[\w.-]+(?:\/[\w.-]+)*)?$/, 'a folder like "blog" or "sites/blog", without slashes at the ends').default('')
      .meta(m('站点目录', '站点在仓库里的子目录；站点就是整个仓库时留空')),
    /** Posts folder, relative to the site folder (the base of `postsLoader`). */
    posts: z.string().default('src/content/posts').meta(m('文章目录', '相对站点目录，和 postsLoader 的 base 一致')),
    moments: z.string().default('src/content/moments').meta(m('动态目录', '相对站点目录，和 momentsLoader 的 base 一致')),
    pages: z.string().default('src/content/pages').meta(m('页面目录', '相对站点目录，和 pagesLoader 的 base 一致')),
  }).optional().meta(m('写作室', '生成 /studio/ 写作室：在网页里写文章、改这些设置，登录 GitHub 后直接提交到仓库。不填就不生成')),
});

export type YoakariUserConfig = z.input<typeof configSchema>;
export type YoakariConfig = z.output<typeof configSchema>;

export function parseConfig(input: unknown): YoakariConfig {
  const parsed = configSchema.safeParse(input);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`);
    throw new Error(`yoakari: invalid options\n${lines.join('\n')}`);
  }
  return parsed.data;
}
