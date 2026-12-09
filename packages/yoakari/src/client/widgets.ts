// Sidebar cards drawn in the browser: the posting calendar (the visitor's current month).

type Day = { d: string; t: string; u: string };

export function calendar() {
  const boxes = [...document.querySelectorAll<HTMLElement>('[data-yk-calendar]')];
  if (!boxes.length) return () => {};
  const stops = boxes.map((box) => {
    const byDay = new Map<string, Day[]>();
    for (const day of JSON.parse(box.dataset.ykCalendar!) as Day[]) byDay.set(day.d, [...(byDay.get(day.d) ?? []), day]);
    const now = new Date();
    let year = now.getFullYear();
    let month = now.getMonth();
    const today = `${year}-${String(month + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const grid = box.querySelector<HTMLElement>('.cal-grid')!;
    const label = box.querySelector<HTMLElement>('.cal-month')!;
    const draw = () => {
      label.textContent = `${year} 年 ${month + 1} 月`;
      const first = new Date(year, month, 1).getDay(); // 0 = Sunday
      const lead = (first + 6) % 7; // weeks start on Monday
      const total = new Date(year, month + 1, 0).getDate();
      const cells: Node[] = ['一', '二', '三', '四', '五', '六', '日'].map((w) => Object.assign(document.createElement('span'), { className: 'wd', textContent: w }));
      for (let i = 0; i < lead; i++) cells.push(document.createElement('span'));
      for (let d = 1; d <= total; d++) {
        const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const posts = byDay.get(key);
        const cell = posts ? document.createElement('a') : document.createElement('span');
        cell.textContent = String(d);
        if (posts) {
          (cell as HTMLAnchorElement).href = posts[0].u;
          cell.title = posts.map((p) => p.t).join('\n');
          cell.classList.add('has');
        }
        if (key === today) cell.classList.add('today');
        cells.push(cell);
      }
      grid.replaceChildren(...cells);
    };
    const onClick = (e: Event) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('[data-cal]');
      if (!b) return;
      month += Number(b.dataset.cal);
      if (month < 0) [month, year] = [11, year - 1];
      if (month > 11) [month, year] = [0, year + 1];
      draw();
    };
    box.addEventListener('click', onClick);
    draw();
    return () => box.removeEventListener('click', onClick);
  });
  return () => stops.forEach((s) => s());
}
