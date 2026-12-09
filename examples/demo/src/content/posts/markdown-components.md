---
title: 写文章时能用的几个组件
published: 2026-12-08
description: 标签页、折叠块、步骤、时间线、文件树、链接卡片和 GitHub 卡片：用 Markdown 的指令语法写，构建时变成组件。
tags: [博客, Markdown]
category: 工具
---

:::note
这是一篇示例文章，用来检查主题提供的 Markdown 组件。它们都是 `remark-directive` 的指令语法：`:` 开头的写在行内，`::` 开头的独占一行，`:::` 开头的包住一段内容。
:::

写博客时总有些内容用普通段落讲不清楚：同一件事有好几种做法，一串要按顺序做的步骤，或者一个目录结构。下面把能用的组件过一遍[^why]。

[^why]: 这些组件全都在构建时生成 HTML，访客那边只多一点点脚本：切换标签页、展开长代码、弹出脚注和看大图。

## 标签页

同一件事的几种做法，放进标签页里只显示一种。方向键可以在标签之间切换；没有脚本时所有面板依次排开。

::::tabs
:::tab[pnpm]
```bash
pnpm add astro-yoakari
```
:::
:::tab[npm]
```bash
npm install astro-yoakari
```
:::
:::tab[yarn]
```bash
yarn add astro-yoakari
```
:::
::::

## 步骤

:::steps
1. 装好主题，在 `astro.config.mjs` 里加上 `yoakari()`
2. 在 `yoakari.config.json` 里写站点名称和作者
3. 把文章放进 `src/content/posts/`，运行 `pnpm build`
:::

## 文件树

名字后面跟着斜杠、或者底下还有子项的是文件夹；加粗的会被标出来，名字后面的字是注释。

:::filetree
- src/
  - content/
    - posts/
      - **markdown-components.md** 就是这篇
  - content.config.ts
- astro.config.mjs
- yoakari.config.json 主题设置
:::

## 时间线

:::timeline
- **2024-09** 博客开张，用的是 Firefly
- **2025-11** 开始自己写主题
- **2026-12** 加上了这些组件
:::

## 折叠块

:::fold[为什么不用 MDX？]
MDX 当然也能做到，但一篇文章为了一个组件就得换成 `.mdx`，还要在开头 import。指令语法写在普通 Markdown 里就行，在写作室里也能直接预览。
:::

## 链接卡片和 GitHub 卡片

链接卡片的标题、描述和图片在构建时从网页里读出来，也可以自己写 `title`、`desc`、`image` 覆盖。GitHub 卡片会读出仓库的星标数、语言和许可证。读过的结果缓存一天。

::link{url="https://astro.build"}

::github{repo="withastro/astro"}

正文里需要一个显眼的入口时，可以用按钮：:button[查看文档]{href="https://docs.astro.build"}

## 长代码

超过 24 行的代码块会先收起来，点一下展开全部。单行代码和终端命令不显示行号。

```ts title="src/utils/timing.ts"
/** Runs `fn` once things have been quiet for `wait` ms. */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, wait: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: A) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

/** Runs `fn` at most once every `wait` ms, with the latest arguments. */
export function throttle<A extends unknown[]>(fn: (...args: A) => void, wait: number) {
  let last = 0;
  let pending: A | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    last = Date.now();
    timer = undefined;
    fn(...pending!);
  };
  return (...args: A) => {
    pending = args;
    if (timer) return;
    const left = wait - (Date.now() - last);
    if (left <= 0) run();
    else timer = setTimeout(run, left);
  };
}

/** Resolves after `ms` milliseconds. */
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The next animation frame, as a promise. */
export const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));
```

## B 站视频

```md
::bilibili{id="BV1xx411c7mD" page="2"}
```

视频在访客点击之前只是一张封面，不会向 B 站发出任何请求。
