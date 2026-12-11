import config from 'virtual:yoakari/config';
import type { TabWidget } from '../config.ts';
import { categoriesOf, countBy, getPosts, tagsOf } from './posts.ts';

/** A sidebar card's heading: its title on the card, its short name on a tab of the tabbed card, and its icon. */
export const widgetHeads: Record<TabWidget, { title: string; tab: string; icon: string }> = {
  notice: { title: '公告', tab: '公告', icon: 'megaphone' },
  stats: { title: '站点统计', tab: '统计', icon: 'flower' },
  recent: { title: '最近文章', tab: '文章', icon: 'clock' },
  categories: { title: '分类', tab: '分类', icon: 'folder' },
  tags: { title: '标签', tab: '标签', icon: 'tag' },
  calendar: { title: '发文日历', tab: '日历', icon: 'calendar' },
  comments: { title: '最新评论', tab: '评论', icon: 'chat' },
};

/** Whether a card has anything to show: a notice without text, a tag cloud without tags and the like are left out
 *  (and so are their tabs). */
export async function hasContent(name: TabWidget): Promise<boolean> {
  const posts = await getPosts();
  switch (name) {
    case 'notice': return Boolean(config.notice);
    case 'recent': return posts.length > 0;
    case 'categories': return countBy(posts, categoriesOf).size > 0;
    case 'tags': return countBy(posts, tagsOf).size > 0;
    case 'comments': return Boolean(config.waline);
    case 'stats':
    case 'calendar': return true;
  }
}
