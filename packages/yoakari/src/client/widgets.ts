// Sidebar cards in the browser: the posting calendar (the visitor's current month; a day with one post links to it,
// a day with several lists them under the month) and the tabbed card.

import { motionReduced } from './palette.ts';
import { tabFromKey } from './tabs.ts';

type Day = { d: string; t: string; u: string };

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const ymd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export function calendar() {
  const boxes = [...document.querySelectorAll<HTMLElement>('[data-yk-calendar]')];
  if (!boxes.length) return () => {};
  const stops = boxes.map((box) => {
    const byDay = new Map<string, Day[]>();
    for (const day of JSON.parse(box.dataset.ykCalendar!) as Day[]) byDay.set(day.d, [...(byDay.get(day.d) ?? []), day]);
    const now = new Date();
    let year = now.getFullYear();
    let month = now.getMonth();
    const today = ymd(year, month, now.getDate());
    const grid = box.querySelector<HTMLElement>('.cal-grid')!;
    const label = box.querySelector<HTMLElement>('.cal-month')!;
    const dayList = box.querySelector<HTMLUListElement>('.cal-day')!;
    const draw = () => {
      label.textContent = `${year} 年 ${month + 1} 月`;
      dayList.hidden = true;
      const first = new Date(year, month, 1).getDay(); // 0 = Sunday
      const lead = (first + 6) % 7; // weeks start on Monday
      const total = new Date(year, month + 1, 0).getDate();
      const cells: Node[] = WEEKDAYS.map((w) => Object.assign(document.createElement('span'), { className: 'wd', textContent: w, ariaHidden: 'true' }));
      for (let i = 0; i < lead; i++) cells.push(document.createElement('span'));
      for (let d = 1; d <= total; d++) {
        const key = ymd(year, month, d);
        const posts = byDay.get(key);
        let cell: HTMLElement;
        if (!posts) cell = document.createElement('span');
        else if (posts.length === 1) cell = Object.assign(document.createElement('a'), { href: posts[0].u, title: posts[0].t });
        else {
          cell = Object.assign(document.createElement('button'), { type: 'button', title: posts.map((p) => p.t).join('\n') });
          cell.dataset.day = key;
          cell.setAttribute('aria-expanded', 'false');
        }
        cell.textContent = String(d);
        if (posts) {
          cell.classList.add('has');
          cell.setAttribute('aria-label', `${month + 1} 月 ${d} 日：${posts.length > 1 ? `${posts.length} 篇文章` : posts[0].t}`);
        }
        if (key === today) cell.classList.add('today');
        cells.push(cell);
      }
      grid.replaceChildren(...cells);
    };
    const showDay = (b: HTMLButtonElement) => {
      const open = b.getAttribute('aria-expanded') !== 'true';
      for (const other of grid.querySelectorAll('[data-day]')) other.setAttribute('aria-expanded', 'false');
      b.setAttribute('aria-expanded', String(open));
      dayList.hidden = !open;
      if (open) {
        dayList.replaceChildren(...byDay.get(b.dataset.day!)!.map((p) => {
          const li = document.createElement('li');
          li.append(Object.assign(document.createElement('a'), { href: p.u, textContent: p.t }));
          return li;
        }));
      }
    };
    const onClick = (e: Event) => {
      const t = e.target as Element;
      const day = t.closest<HTMLButtonElement>('[data-day]');
      if (day) return showDay(day);
      const b = t.closest<HTMLButtonElement>('[data-cal]');
      if (!b) return;
      const dir = Number(b.dataset.cal);
      month += dir;
      if (month < 0) [month, year] = [11, year - 1];
      if (month > 11) [month, year] = [0, year + 1];
      draw();
      // the new month slides in from the side it was asked for
      if (!motionReduced()) grid.animate({ opacity: [0, 1], translate: [`${dir * 14}px 0`, '0 0'] }, { duration: 320, easing: 'cubic-bezier(.25,1,.5,1)' });
    };
    box.addEventListener('click', onClick);
    draw();
    return () => box.removeEventListener('click', onClick);
  });
  return () => stops.forEach((s) => s());
}

/* ---------- the tabbed card: the tabs on top show one of its cards at a time ---------- */
// The tab picked last stays picked for the rest of the visit: it is put on each next page before that page shows
// (astro:before-swap), and on the drawer's copy of the card as well as the sidebar's.
const SIDE_TAB = 'yoakari-side-tab';

function storedSideTab() {
  try {
    return sessionStorage.getItem(SIDE_TAB);
  } catch {
    // storage blocked: every page starts on the first tab
    return null;
  }
}

/** Picks the tab `name` in every tabbed card of `doc`; a name none of them has changes nothing. */
function pickSideTab(doc: Document, name: string) {
  const tabs = [...doc.querySelectorAll<HTMLElement>('[data-yk-side-tabs] [role="tab"]')];
  if (!tabs.some((t) => t.dataset.tab === name)) return;
  for (const tab of tabs) {
    const on = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    doc.getElementById(tab.getAttribute('aria-controls')!)!.hidden = !on;
  }
}

document.addEventListener('astro:before-swap', (e) => {
  const name = storedSideTab();
  if (name) pickSideTab(e.newDocument, name);
});

export function sideTabs() {
  const cards = [...document.querySelectorAll<HTMLElement>('[data-yk-side-tabs]')];
  if (!cards.length) return () => {};
  const name = storedSideTab();
  if (name) pickSideTab(document, name);
  const choose = (tab: HTMLElement) => {
    pickSideTab(document, tab.dataset.tab!);
    try {
      sessionStorage.setItem(SIDE_TAB, tab.dataset.tab!);
    } catch {
      // storage blocked: the choice lasts until the next page
    }
  };
  const onClick = (e: Event) => {
    const tab = (e.target as Element).closest<HTMLElement>('[role="tab"]');
    if (tab) choose(tab);
  };
  const onKey = (e: KeyboardEvent) => {
    const tab = (e.target as Element).closest<HTMLElement>('[role="tab"]');
    if (!tab) return;
    const next = tabFromKey(e, [...tab.parentElement!.querySelectorAll<HTMLElement>('[role="tab"]')], tab);
    if (!next) return;
    choose(next);
    next.focus();
  };
  for (const c of cards) {
    c.addEventListener('click', onClick);
    c.addEventListener('keydown', onKey);
  }
  return () => {
    for (const c of cards) {
      c.removeEventListener('click', onClick);
      c.removeEventListener('keydown', onKey);
    }
  };
}
