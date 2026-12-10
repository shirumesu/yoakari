// A line diff for the commit dialog's 查看改动: what a document or the settings file looks like in the repository
// against what the commit will write.

export type DiffLine = { op: ' ' | '+' | '-'; text: string };
export type Hunk = DiffLine | { op: '…'; n: number };

/** Lines compared at most (after the common start and end are taken off); past it the diff is not worked out. */
const LIMIT = 4_000_000;

/** The lines of `before` and `after`, each kept, removed or added (longest common subsequence); null when too big. */
export function lineDiff(before: string, after: string): DiffLine[] | null {
  const a = before.split('\n');
  const b = after.split('\n');
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const x = a.slice(pre, a.length - suf);
  const y = b.slice(pre, b.length - suf);
  const n = x.length;
  const m = y.length;
  if (n * m > LIMIT) return null;
  // lcs[i][j]: length of the longest common subsequence of x[i..] and y[j..]
  const w = m + 1;
  const lcs = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) lcs[i * w + j] = x[i] === y[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
  }
  const out: DiffLine[] = a.slice(0, pre).map((text) => ({ op: ' ', text }));
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[i] === y[j]) {
      out.push({ op: ' ', text: x[i++] });
      j++;
    } else if (lcs[(i + 1) * w + j] >= lcs[i * w + j + 1]) out.push({ op: '-', text: x[i++] });
    else out.push({ op: '+', text: y[j++] });
  }
  while (i < n) out.push({ op: '-', text: x[i++] });
  while (j < m) out.push({ op: '+', text: y[j++] });
  for (const text of a.slice(a.length - suf)) out.push({ op: ' ', text });
  return out;
}

/** The changed lines with `context` unchanged lines around them; longer unchanged runs are folded into a count. */
export function hunks(lines: DiffLine[], context = 2): Hunk[] {
  const near = lines.map(() => false);
  lines.forEach((l, i) => {
    if (l.op === ' ') return;
    for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k++) near[k] = true;
  });
  const out: Hunk[] = [];
  let folded = 0;
  lines.forEach((l, i) => {
    if (near[i]) {
      if (folded) out.push({ op: '…', n: folded });
      folded = 0;
      out.push(l);
    } else folded++;
  });
  if (folded) out.push({ op: '…', n: folded });
  return out;
}
