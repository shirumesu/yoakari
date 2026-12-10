# yoakari

柔和的樱色 Astro 博客主题，以 **Astro 集成** 的形式安装：主题是一个 npm 包，文章留在你自己的站点仓库里，升级主题只需要升级依赖。

- 配色全部用 OKLCH，一个色相（`hue`）推出整站颜色，浅色 / 深色两套；访客可以在顶栏的调色板里换主题色、字号、文章列表样式、动效强度
- 斜切封面卡片、胶囊导航、波浪横幅（可轮播、可放视频）、樱花飘落、会开花的目录；点开文章时，卡片上的封面放大成文章的横幅
- 写作组件：提示块、标签页、步骤、时间线、文件树、折叠块、链接卡片、GitHub 卡片、B 站视频、图片组和大图查看、侧边脚注；中文排版（标点挤压、中西文间距）
- 系列文章、相关文章、过时提醒、代码块行号与长代码折叠
- 可选页面：动态、项目、友链、书签、Bangumi 番组计划，以及用 Markdown 写的独立页面（关于、此刻…）
- 可选的 Waline：动态页上访客可以发言，文章的浏览量和喜欢，顶栏登录；评论默认只在动态页
- 每篇文章自动生成分享图，全文 RSS（浏览器里打开是排好版的订阅页）、Sitemap（带文章的更新时间）、robots.txt、JSON-LD
- Pagefind 站内搜索，Astro ClientRouter 页面切换
- 图片按屏幕宽度生成多个尺寸（横幅和封面出 AVIF），加载完之前先显示图片自己的颜色；字体按页面裁剪、随站点部署，不连 Google；`/_astro/` 下的文件长期缓存
- 可选的写作室 `/studio/`：在浏览器里写文章、动态和页面，改主题设置，登录 GitHub 后直接提交到仓库

示例站点：<https://yoakari-demo.konataizumi.com>

## 使用

```bash
pnpm add astro-yoakari astro svelte @astrojs/svelte sharp
```

`astro.config.mjs`：

```js
import { defineConfig } from 'astro/config';
import yoakari from 'astro-yoakari';

export default defineConfig({
  site: 'https://example.com',
  integrations: [yoakari()],
});
```

主题的选项写在 `astro.config.mjs` 旁边的 `yoakari.config.json` 里（写作室的设置页改的就是这个文件）：

```json
{
  "$schema": "./.astro/yoakari.schema.json",
  "title": "我的博客",
  "author": { "name": "我" }
}
```

`$schema` 指向构建时生成的 JSON Schema，编辑器里会有补全和说明。拼错或不存在的选项会让构建直接报错，而不是悄悄不生效。也可以把选项直接写成 `yoakari({ title: '我的博客', … })`，这时设置页只能看、不能改。全部配置项见 [`packages/yoakari/src/config.ts`](https://github.com/shirumesu/yoakari/blob/main/packages/yoakari/src/config.ts)，每一项都有中文说明。

`src/content.config.ts`（`moments` 和 `pages` 用不到就不写）：

```ts
import { defineCollection } from 'astro:content';
import { momentsLoader, pagesLoader, postsLoader } from 'astro-yoakari/loaders';
import { momentsSchema, pagesSchema, postsSchema } from 'astro-yoakari/schema';

export const collections = {
  posts: defineCollection({ loader: postsLoader(), schema: postsSchema }),
  moments: defineCollection({ loader: momentsLoader(), schema: momentsSchema }),
  pages: defineCollection({ loader: pagesLoader(), schema: pagesSchema }),
};
```

站点自己在 `src/pages/` 里写了同一路由的页面时（比如自己的首页），或者在 `public/` 里放了同名文件时（比如自己的 `robots.txt`），会用站点的，主题不再注入。

### 文章

文章放在 `src/content/posts/`，frontmatter 字段与 Firefly / Fuwari 一致（`title`、`published`、`updated`、`description`、`image`、`tags`、`category`、`pinned`、`draft`、`lang`），另外还有：

| 字段 | 作用 |
| --- | --- |
| `series` | 系列名。同系列的文章在文末列出目录，并有上一篇 / 下一篇；`/series/<名字>/` 是系列页 |
| `seriesOrder` | 在系列里的顺序（数字小的在前）；不写就按发布时间 |
| `timely` | 有时效性。最后更新超过 `outdatedAfter` 天（默认 365）后，开头提示内容可能过时 |
| `comments` | 这篇文章开评论（需要 Waline）。默认不开，评论集中在动态页 |

文末会按标签和分类推荐几篇相关文章。

### 写作语法

```md
:::tip[标题]
提示块，还有 :::note、:::warning，也认 GitHub 的 > [!NOTE]
:::

:spoiler[黑幕]　:ruby[漢字]{rt="かんじ"}　:mark[高亮]　:button[按钮]{href="/archive/"}

::link{url="https://astro.build"}
::github{repo="withastro/astro"}
::bilibili{id="BV1xx411c7mD"}

正文里的脚注[^1]在宽屏上显示在旁边。

[^1]: 脚注内容。
```

- `::::tabs` 里放几个 `:::tab[名字]` 是标签页；`:::steps` 包一个有序列表是步骤；`:::timeline` 包一个每项以粗体日期开头的列表是时间线；`:::filetree` 包一个嵌套列表是文件树；`:::fold[标题]` 是折叠块。
- 链接卡片和 GitHub 卡片在构建时取标题、简介、图片和星标数，取不到就按 Markdown 里写的显示，构建照常进行。在 CI 里设 `GITHUB_TOKEN` 可以避开 GitHub 每小时 60 次的限额。
- B 站视频在访客点击之前只是一张封面，不会向 B 站发出请求。
- 一个段落里只放两张以上图片，就排成图片组；正文图片点开是大图，可以左右翻。
- 公式用 KaTeX（`$…$`、`$$…$$`），` ```mermaid ` 代码块在浏览器里画成图。
- 代码块用 Expressive Code，带行号（`code.lineNumbers`），超过 `code.maxLines` 行（默认 24）的先收起。

示例站点的[《写文章时能用的几个组件》](https://yoakari-demo.konataizumi.com/posts/markdown-components/)把每种组件都演示了一遍。

### 图片与字体

- 横幅 `hero.image` 和头像 `author.avatar` 写成 `./src/assets/hero.webp` 这样以 `./` 开头、相对项目根目录的路径时，构建时会压成合适的尺寸（横幅按屏幕宽度生成多档，头像按显示的尺寸生成 1–3 倍）。写成 `/hero.webp`（`public/` 下的文件）或网址就原样使用。
- 文章封面（frontmatter 里的 `image: ./cover.webp`）和正文里 `![](./photo.jpg)` 这样的相对路径图片，也按版面宽度生成多档尺寸，并在加载完之前用图片自己的颜色铺底：构建时把图片缩到 2×2 像素，取色做成一条渐变。带透明部分的图片不铺底。
- 横幅和文章封面同时生成 AVIF 和 WebP：浏览器支持 AVIF 就用它（同样的观感大约只有 WebP 一半大），旧的应用内浏览器和 WebView 用 WebP。AVIF 编码比较慢，第一次构建会多花些时间，之后用 `node_modules/.astro/` 里的缓存。
- `webFonts`（默认开）：正文用[资源圆体](https://github.com/CyanoHao/Resource-Han-Rounded)（中文字形的圆体，SIL OFL 1.1，完整字体随主题包附带）。构建结束时会扫一遍所有页面，把字体裁成只含站点用到的字，每个字重分两部分：大多数页面都用到的字（顶栏、侧栏、页脚和常用字）是全站共用的一个文件，八十 KB 左右，浏览器缓存一次、换页时不再下载；每页剩下的字各自一个小文件，通常十几 KB，只给这一页用。所以第一次打开一篇文章只需要下载共用的那份和这一页的那份，不会随着文章变多越来越大。换页时会先把下一页的那份下好再切过去。代码用 JetBrains Mono。字体都随站点一起部署，构建和访问时都不连 Google 或任何 CDN。`astro dev` 时直接用完整字体。页面加载后才出现的字（比如番组计划从接口取回的标题）不在裁好的字体里，会用系统字体显示。设成 `false` 就全部用系统字体。
- 构建时在输出目录里写一份 `_headers`（Cloudflare Workers / Pages 和 Netlify 都认这个文件）：`/_astro/` 下的文件名带内容哈希，让浏览器缓存一年、不再回来验证（Cloudflare 默认每次访问都要验证一遍）。站点自己的 `public/_headers` 会接在主题的规则后面。

### 首页与侧栏

- `hero.slides` 放几张图，首页横幅就在它们和 `hero.image` 之间轮流淡入淡出（`interval` 秒数，`shuffle` 随机开场）；`hero.video` 是静音循环的背景视频，`hero.image` 是它的封面。访客减少动效时只显示图片。
- `listStyle` 是首页文章列表的默认样式：交错卡片、网格或瀑布流。
- `sidebar` 按顺序列出侧栏卡片：资料卡、导航、公告、站点统计、最近文章、分类、标签云、发文日历、最新评论（需要 Waline）。文章页的侧栏是目录。
- 找不到的页面是主题自己的 404 页，会给一篇随机文章。

### 访客的调色板

顶栏的调色板里，访客可以选浅色 / 深色 / 跟随系统、主题色（站点默认、`seasons` 里的四季色、跟着季节变，或者自己拖色相）、字号、首页列表样式、完整或减少的动效，并关掉樱花飘落、点击花瓣、离开时换标题和背景音乐这些特效。选择存在访客自己的浏览器里，站点的选项只是默认值。

### 页面

`src/content/pages/` 里的 Markdown 文件各自是一个页面：`now.md` 就是 `/now/`。frontmatter 有 `title`、`chip`（标题上方的小字）、`description` 和 `updated`。

要写组件或别的逻辑时，用主题的 `Page` 布局在 `src/pages/` 里写一个 `.astro` 页面：

```astro
---
// src/pages/about.astro
import Page from 'astro-yoakari/components/Page.astro';
import { Content } from '../content/about.md';
---
<Page title="关于" chip="ABOUT" text="一句副标题"><Content /></Page>
```

### 可选页面

在配置里写上就会生成对应的页面，不写就没有：

```json
{
  "moments": { "path": "/moments/" },
  "projects": {
    "items": [{ "title": "yoakari", "url": "https://github.com/shirumesu/yoakari", "description": "这个主题", "tags": ["Astro"], "status": "active" }]
  },
  "friends": {
    "items": [{ "name": "朋友的站", "url": "https://example.org/", "avatar": "https://example.org/avatar.png", "description": "一句话介绍" }]
  },
  "bookmarks": {
    "groups": [{ "name": "常用", "icon": "code", "items": [{ "title": "Astro", "url": "https://astro.build/", "description": "Web 框架" }] }]
  },
  "bangumi": { "user": "你的 Bangumi 用户名", "types": ["anime", "book", "game"] }
}
```

- **动态**：短短的几句话，可以带图，放在 `src/content/moments/`，在写作室里写最方便。配了 Waline 时多一个「大家说」，访客在这里发言，每条动态也可以单独点赞、评论。
- **项目**：每个项目一张卡片，带状态（在做、维护中、暂停、已归档）和标签。
- **友链**：每个朋友一张卡片，上面是对方网站的截图，下面是他最新的一篇文章；再往下是「大家最近在写」，把所有人的文章按时间排在一起；最后是本站自己的信息，方便别人复制。这些都在构建时取回来：
  - 文章来自对方的 RSS 或 Atom。没写 `feed` 时，用对方首页 `<link rel="alternate">` 声明的那个。
  - 截图默认用 [11ty 的截图服务](https://www.11ty.dev/docs/services/screenshots/)，取回来转成 WebP，和站点放在一起，访客不会去连截图服务。有的网站截出来是加载动画或人机验证页，这时给那位朋友填 `screenshot`，换成你自己截的图（写作室里可以直接上传）。`friends.screenshot` 换成别的服务的网址模板，或设成 `false` 不截图。
  - 取不到的部分会在构建日志里给出警告，卡片照常显示，只是少了截图或文章。
  - 构建之间不会自己更新，想让「大家最近在写」跟上，见下面的[定时重新构建](#定时重新构建)。
- **书签**：没写 `icon` 的链接通过 `favicon` 指定的服务取网站图标（默认 `a.favicon.im`），设成 `false` 就只显示首字。
- **番组计划**：构建时先取每类最近的 30 部，页面一打开就有内容，其余的在访客的浏览器里从 `api.bgm.tv` 补全，所以总是最新的。

### 评论与互动（Waline）

[Waline](https://waline.js.org/) 的服务端需要自己部署（可以放在 Cloudflare Workers + D1 上），然后：

```json
{ "waline": { "server": "https://waline.example.com" } }
```

就会有：动态页的「大家说」和每条动态的点赞、评论；文章的浏览量和「喜欢」；顶栏的登录按钮；侧栏可以放最新评论。文章默认没有评论区，单篇在 frontmatter 写 `comments: true`（写作室里是「开启评论」开关）。`login` 控制能不能匿名发言，`pageview: false` 不统计浏览量。

### 分享、订阅与统计

- 每篇文章构建时生成一张 1200×630 的分享图（封面、标题、作者），其他页面用站点的那张；页面带 Open Graph、Twitter Card 和 JSON-LD。
- `/sitemap-index.xml` 列出全部页面（不含写作室），文章带最后更新时间（`updated`，没有就用 `published`）；`/robots.txt` 允许抓取并指向它。404 页不进搜索结果。标签、分类、系列、归档和分页页面各有自己的描述（说明加上文章标题），不和首页重复。
- `/rss.xml` 是全文 RSS。在浏览器里直接打开时显示成排好版的订阅页（不支持 XSLT 的浏览器也有一份纯 CSS 的样式）。`follow` 填上 Folo 认领订阅源时给的 `feedId` 和 `userId`。
- `analytics.cloudflare` 填 Cloudflare Web Analytics 的站点 token，或者 `analytics.umami` 填 Umami 的脚本地址和网站 ID。
- `music.tracks` 放几首歌，角落里就有一个小播放器，换页不中断，不会自动播放。

## 写作室

在选项里加上 `studio` 就会生成 `/studio/`。它不进 sitemap 和站内搜索，也不让搜索引擎收录：

```json
{
  "studio": { "repo": "you/blog", "root": "", "branch": "main" }
}
```

`root` 是站点在仓库里的子目录（站点就是整个仓库时留空）；`posts`、`moments`、`pages` 是文章、动态和页面的目录（默认 `src/content/…`，和对应 loader 的 `base` 一致）。

- 不登录也能写：草稿存在这个浏览器里（IndexedDB），关掉标签页也不丢，可以下载成 Markdown（带图片时是 zip）。
- 登录 GitHub 后会列出仓库里的文章、动态和页面。图片拖进编辑器就行，提交时和文字合成一个 commit；提交后跟踪这次提交的构建状态（GitHub 的 Checks 和 commit statuses）。如果你打开之后，别处又改过这个文件或同名图片，提交会被拦下，由你选择是否覆盖。
- 「设置」是 `yoakari.config.json` 的表单，提交后站点按新设置重新构建。第一次登录时会有一个快速设置向导，分几步填站点、作者、首页横幅、颜色和要开的页面；设置页里随时可以重新走一遍。
- 同一时间只能在一个标签页里编辑，另一个标签页可以接手。

### 登录是怎么做到的

写作室在浏览器里直接调用 GitHub API。只有「用登录码换 token」这一步要用到 GitHub App 的 client secret，不能放进网页，所以交给站点上的一个很小的函数：它只处理 `/studio/auth/*`，其余请求照旧是静态文件。token 8 小时过期、到期自动续期，存在浏览器的 localStorage 里。

不想配 App 的话，也可以在写作室里贴一个 fine-grained token：只选这个仓库，权限给 Contents 读写；要看构建状态，再加 Checks 和 Commit statuses 只读。

### 配置 GitHub App

1. GitHub → Settings → Developer settings → GitHub Apps → New GitHub App：
   - Callback URL：`https://你的域名/studio/auth/callback`。站点有多个域名（比如带不带 `www`）就每个都加；本地开发再加 `http://localhost:4321/studio/auth/callback`。
   - 保持勾选 Expire user authorization tokens。
   - Webhook：取消 Active。
   - Repository permissions：Contents 读写；Checks、Commit statuses 只读。
   - Where can this GitHub App be installed：Only on this account。
2. 建好后到 App 的 Credentials 页：在 Key pairs 里生成一把私钥（GitHub 要求有私钥才能安装 App；写作室用不到它，下载下来的 `.pem` 可以删），在 Client secrets 里生成 client secret。
3. Install App，只选站点所在的仓库。

### 部署（Cloudflare Workers 静态资源）

站点目录里的 `worker.ts`：

```ts
export { default } from 'astro-yoakari/studio/worker';
```

`wrangler.jsonc`：

```jsonc
{
  "main": "./worker.ts",
  "vars": { "GITHUB_CLIENT_ID": "<App 的 Client ID>" },
  "assets": { "directory": "./dist", "binding": "ASSETS", "run_worker_first": ["/studio/auth/*"] }
}
```

client secret 存成 Worker 的 secret：`npx wrangler secret put GITHUB_CLIENT_SECRET`（或者在 Cloudflare 后台 Worker → Settings → Variables and Secrets 里加）。`GITHUB_CLIENT_ID` 要写在 `wrangler.jsonc` 里，因为 `wrangler deploy` 会覆盖在后台设置的普通变量。

本地 `astro dev` 时没有 Worker，开发服务器自己处理 `/studio/auth/*`，读取站点目录 `.env` 里的 `GITHUB_CLIENT_ID` 和 `GITHUB_CLIENT_SECRET`（别忘了把 `.env` 加进 `.gitignore`）。

部署在别的平台上时，用 `astro-yoakari/studio/auth.ts` 里的 `handleAuth(request, env)` 接一个处理 `/studio/auth/*` 的函数即可。

### 定时重新构建

友链的文章和截图、番组计划的快照、GitHub 卡片的星标数都是构建时取的。用 Workers Builds 部署时，同一个 Worker 可以定时触发重新构建：

1. Cloudflare 后台 → 这个 Worker → Settings → Builds → Deploy Hooks，建一个构建生产分支的 hook，复制它的网址。
2. 存成 secret：`npx wrangler secret put DEPLOY_HOOK_URL`。
3. `wrangler.jsonc` 里加上触发时间，比如每 6 小时一次：`"triggers": { "crons": ["0 */6 * * *"] }`。

取回来的数据缓存在 `node_modules/.astro/` 里（Workers Builds 打开 Build cache 后会在构建之间保留）：订阅一小时、链接卡片一天、截图一周，所以定时构建只会重新取过期的部分。

## 仓库结构

- `packages/yoakari` — 主题包
- `examples/demo` — 示例站点（`pnpm dev` / `pnpm build`）

## 致谢

- 视觉方向参考了 [astro-koharu](https://github.com/cosZone/astro-koharu)（AGPL-3.0，仅参考设计，未使用其代码）
- 主题包的分发方式参考了 [Shirone](https://github.com/LyraVoid/Shirone) 与 [Starlight](https://github.com/withastro/starlight)
- 文章字段沿用 [Fuwari](https://github.com/saicaca/fuwari) / [Firefly](https://github.com/CuteLeaf/Firefly) 的约定，方便迁移
- 图片加载前的取色占位和构建时裁剪字体参考了 Firefly 和 [cosine 的博客](https://blog.cosine.ren/post/astro-lqip-implementation)
- 友链截图来自 [Eleventy 的截图服务](https://www.11ty.dev/docs/services/screenshots/)
- 正文字体是 Cyano Hao 的[资源圆体](https://github.com/CyanoHao/Resource-Han-Rounded)（SIL OFL 1.1，许可见 `packages/yoakari/fonts/OFL.txt`）

## License

MIT
