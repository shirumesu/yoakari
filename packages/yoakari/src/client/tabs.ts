/**
 * The keys of a WAI-ARIA tab list (selection follows focus): the tab ArrowLeft / ArrowRight / Home / End moves to
 * from `tab`, or nothing for any other key. Used by the tabs in posts, the moments page and the Bangumi page.
 */
export function tabFromKey(e: KeyboardEvent, tabs: HTMLElement[], tab: HTMLElement): HTMLElement | undefined {
  const i = tabs.indexOf(tab);
  const to = ({ ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 } as Record<string, number>)[e.key];
  if (to === undefined) return undefined;
  e.preventDefault();
  return tabs[(to + tabs.length) % tabs.length];
}
