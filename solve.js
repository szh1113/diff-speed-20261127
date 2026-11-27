// solve.js — a faster drop-in for makefun-diff 1.0.0.
//
// run(input) returns exactly makefun-diff 1.0.0's answer for { old, new }: make.fun's own
// patch of the two texts, as one JSON string. Written from scratch to the rule the house
// baseline's index.js states in its header (common prefix, then common suffix, then Myers's
// greedy search with the deletion winning ties, then hunks of up to 3 kept lines either side).
//
// How it is faster than the reference: the reference builds a fresh linked-list path object
// for every candidate of its search (and compares line strings on every snake step). This
// module instead interns every distinct line to one small integer (a Map per case, so equal
// lines compare as one integer compare), and runs Myers over Int32Arrays: one V array per
// edit distance d, kept in a trace for the backtrack, with no allocation inside the search
// loop at all, and the both-ends check hoisted out of the inner loop (only diagonal
// k = n - m can reach both ends, so it is the only one that needs it).
// The backtrack replays the reference's exact choice at every step — the candidate further
// into the old text, the deletion when both reach one point — so the script it returns is
// the reference's script, not merely an equally short one.

/** The run kinds, as the patch writes them. */
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** One run of the edit script: { kind, count }, kinds alternating, in order. */
function pushRun(runs, kind, count) {
  if (count <= 0) return;
  const last = runs[runs.length - 1];
  if (last !== undefined && last.kind === kind) last.count += count;
  else runs.push({ kind, count });
}

/**
 * The runs of the edit script of a[a0..a1) into b[b0..b1): [{ kind, count }], in order.
 * Myers's greedy search, the reference's rule: for d = 0, 1, 2, ... and each diagonal
 * k = x - y from -d to d in steps of 2, the furthest point a path of d edits reaches on k
 * is one old line past the furthest (d-1)-point on k - 1 (a deletion) or one new line past
 * the furthest (d-1)-point on k + 1 (an insertion), whichever lies further into the old
 * text, and the deletion when both reach the same point; a move past the end of either
 * text is no candidate; no edge diagonal is pruned; from that point the path follows every
 * run of lines equal in both as far as it goes; the first path to reach both ends is the
 * script, and the backtrack replays the same choice at every step.
 */
function editRuns(a, b, a0, a1, b0, b1) {
  const aa = a.subarray(a0, a1);
  const bb = b.subarray(b0, b1);
  const n = aa.length;
  const m = bb.length;
  if (n === 0 && m === 0) return [];
  if (n === 0) return [{ kind: INSERT, count: m }];
  if (m === 0) return [{ kind: DELETE, count: n }];
  const k0 = n - m;
  // trace[d] is the V array after d edits: trace[d][k + d] is the old lines consumed on
  // diagonal k, or -1 when no path of d edits reaches k. Sum of lengths is (D + 1)^2.
  const trace = [];
  let v0 = new Int32Array(1);
  let x = 0;
  while (x < n && x < m && aa[x] === bb[x]) x++;
  v0[0] = x;
  trace.push(v0);
  if (x >= n && x >= m) return [{ kind: KEEP, count: x }];
  let D = -1;
  for (let d = 1; ; d++) {
    const vPrev = trace[d - 1];
    const off = d - 1;
    const vd = new Int32Array(2 * d + 1);
    for (let k = -d; k <= d; k += 2) {
      // The (d-1)-points on k - 1 (deletion's) and k + 1 (insertion's), -1 when none.
      const delPrev = k - 1 >= -off && k - 1 <= off ? vPrev[k - 1 + off] : -1;
      const insPrev = k + 1 >= -off && k + 1 <= off ? vPrev[k + 1 + off] : -1;
      // A deletion needs an old line left; an insertion needs a new line left.
      const delValid = delPrev >= 0 && delPrev < n;
      const insValid = insPrev >= 0 && insPrev <= m + k;
      if (!delValid && !insValid) {
        vd[k + d] = -1;
        continue;
      }
      // The deletion's point lies one old line past delPrev, the insertion's at insPrev;
      // the further into the old text wins, the deletion on a tie.
      let xx = delValid && (!insValid || delPrev >= insPrev - 1) ? delPrev + 1 : insPrev;
      let yy = xx - k;
      while (xx < n && yy < m && aa[xx] === bb[yy]) {
        xx++;
        yy++;
      }
      vd[k + d] = xx;
    }
    trace.push(vd);
    // Only diagonal k0 = n - m can reach both ends, so only it needs the check.
    if (k0 >= -d && k0 <= d && vd[k0 + d] === n) {
      D = d;
      break;
    }
  }
  // Backtrack from the first path to reach both ends, replaying the same choice.
  const revRuns = [];
  x = n;
  let k = k0;
  for (let d = D; d >= 1; d--) {
    const vPrev = trace[d - 1];
    const off = d - 1;
    const delPrev = k - 1 >= -off && k - 1 <= off ? vPrev[k - 1 + off] : -1;
    const insPrev = k + 1 >= -off && k + 1 <= off ? vPrev[k + 1 + off] : -1;
    const delValid = delPrev >= 0 && delPrev < n;
    const insValid = insPrev >= 0 && insPrev <= m + k;
    let kind;
    let prevK;
    let prevX;
    let postX;
    if (delValid && (!insValid || delPrev >= insPrev - 1)) {
      kind = DELETE;
      prevK = k - 1;
      prevX = delPrev;
      postX = delPrev + 1;
    } else {
      kind = INSERT;
      prevK = k + 1;
      prevX = insPrev;
      postX = insPrev;
    }
    pushRun(revRuns, KEEP, x - postX);
    pushRun(revRuns, kind, 1);
    x = prevX;
    k = prevK;
  }
  pushRun(revRuns, KEEP, x);
  revRuns.reverse();
  return revRuns;
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, part, hasNL) {
  return hasNL ? `${op}${part}\n` : `${op}${part}\n%\n`;
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const oldText = input.old;
  const newText = input.new;
  // Lines, each with its "\n" (the last one without, when the text does not end in one).
  // A line is its part plus whether it had a newline; interning the part once per case
  // gives every distinct line one small id, so two lines are equal exactly when their
  // ids are equal, and no line string is ever compared twice.
  const intern = new Map();
  let nextId = 0;
  const oldParts = oldText.split('\n');
  const newParts = newText.split('\n');
  const oldLast = oldParts.length - 1;
  const newLast = newParts.length - 1;
  const n = oldParts[oldLast] === '' ? oldLast : oldLast + 1;
  const m = newParts[newLast] === '' ? newLast : newLast + 1;
  const a = new Int32Array(n);
  const b = new Int32Array(m);
  for (let i = 0; i < n; i++) {
    const part = oldParts[i];
    let id = intern.get(part);
    if (id === undefined) {
      id = nextId++;
      intern.set(part, id);
    }
    a[i] = (id << 1) | (i < oldLast ? 1 : 0);
  }
  for (let i = 0; i < m; i++) {
    const part = newParts[i];
    let id = intern.get(part);
    if (id === undefined) {
      id = nextId++;
      intern.set(part, id);
    }
    b[i] = (id << 1) | (i < newLast ? 1 : 0);
  }
  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  runs.push(...editRuns(a, b, prefix, n - suffix, prefix, m - suffix));
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DELETE) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * 3 kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }
  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', oldParts[at], at < oldLast));
      for (let i = 0; i < c.dels; i++) out.push(written('-', oldParts[c.o + i], c.o + i < oldLast));
      for (let i = 0; i < c.ins; i++) out.push(written('+', newParts[c.p + i], c.p + i < newLast));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', oldParts[at], at < oldLast));
  }
  return out.join('');
}
