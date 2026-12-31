import { checkPrereqs } from './prereq';
import { usualOrder } from './sequence';
import { plain, type Course } from './types';

export type NodeState = 'this' | 'taken' | 'planned' | 'late' | 'needed' | 'open' | 'locked';

export interface GraphNode {
  code: string;
  state: NodeState;
  /** Other courses that would do instead of this one. */
  instead: string[];
  /** For a locked course, what it still needs. */
  needs?: string;
  /** The order is usual rather than an official prerequisite. */
  usual?: boolean;
}

export interface CourseGraph {
  /** Top to bottom: what the prerequisites need, the prerequisites, this course, and what it opens. */
  layers: GraphNode[][];
  edges: { from: string; to: string; usual?: boolean }[];
}

export interface Links {
  opens: Map<string, string[]>;
  usualAfter: Map<string, string[]>;
  usualBefore: Map<string, string[]>;
}

const push = (map: Map<string, string[]>, key: string, value: string) => {
  const list = map.get(key);
  if (!list) map.set(key, [value]);
  else if (!list.includes(value)) list.push(value);
};

/** Look up, for any course, the ones that list it as a prerequisite or usually follow it. */
export function linkCourses(courses: Course[], byCode: Map<string, Course>): Links {
  const links: Links = { opens: new Map(), usualAfter: new Map(), usualBefore: new Map() };
  for (const c of courses) for (const group of c.prereqGroups ?? []) for (const p of group) push(links.opens, plain(p), c.code);
  // An honors version follows the same order as the regular course, so only show the regular one.
  const codes = courses.map((c) => c.code).filter((c) => plain(c) === c || !byCode.has(plain(c)));
  for (const [first, then] of usualOrder(codes, byCode)) {
    if (byCode.get(then)?.prereq) continue;
    push(links.usualAfter, first, then);
    push(links.usualBefore, then, first);
  }
  return links;
}

/** The courses just before and after this one, with what the student has done, planned or still needs. */
export function courseGraph(
  code: string, byCode: Map<string, Course>, links: Links, taken: Set<string>, planned: Map<string, number>,
): CourseGraph {
  const has = (list: Iterable<string>, c: string) => [...list].find((x) => plain(x) === plain(c));
  const when = planned.get(code) ?? Infinity;

  const before = (target: string, by: number): (GraphNode & { usual?: boolean })[] => {
    const course = byCode.get(target);
    const node = (group: string[], usual?: boolean): GraphNode => {
      const done = group.map((c) => has(taken, c)).find(Boolean);
      const soon = done ? undefined : group.map((c) => has(planned.keys(), c)).filter((c): c is string => !!c)
        .sort((a, b) => planned.get(a)! - planned.get(b)!)[0];
      const pick = done ?? soon ?? group.find((c) => byCode.has(c) && !byCode.get(c)!.untitled) ?? group[0];
      const state: NodeState = done ? 'taken' : soon ? (planned.get(soon)! < by ? 'planned' : 'late') : 'needed';
      return { code: pick, state, instead: group.filter((c) => plain(c) !== plain(pick)), usual };
    };
    if (course?.prereqGroups?.length) return course.prereqGroups.map((g) => node(g));
    return (links.usualBefore.get(plain(target)) ?? []).map((c) => node([c], true));
  };
  const unique = (nodes: GraphNode[], seen: Set<string>) => nodes.filter((n) => !seen.has(n.code) && seen.add(n.code));

  const seen = new Set([code]);
  const edges: CourseGraph['edges'] = [];
  const needs = unique(before(code, when), seen);
  needs.forEach((n) => edges.push({ from: n.code, to: code, usual: n.usual }));
  const deeper = unique(needs.flatMap((n) => {
    if (n.state === 'taken') return [];
    const list = before(n.code, planned.get(n.code) ?? Infinity);
    list.forEach((d) => edges.push({ from: d.code, to: n.code, usual: d.usual }));
    return list;
  }), seen);

  const have = [...taken, ...planned.keys(), code];
  const after = unique([
    ...(links.opens.get(plain(code)) ?? []).map((c) => ({ c, usual: false })),
    ...(links.usualAfter.get(plain(code)) ?? []).map((c) => ({ c, usual: true })),
  ].map(({ c, usual }): GraphNode => {
    const base = { code: c, instead: [], usual };
    if (has(taken, c)) return { ...base, state: 'taken' };
    if (planned.has(c)) return { ...base, state: planned.get(c)! > when || when === Infinity ? 'planned' : 'late' };
    const status = checkPrereqs(byCode.get(c)!, have);
    if (status.kind !== 'missing') return { ...base, state: 'open' };
    return { ...base, state: 'locked', needs: status.groups.map((g) => g.slice(0, 2).join(' or ')).join(', and ') };
  }), seen);
  const order: NodeState[] = ['taken', 'planned', 'late', 'open', 'locked'];
  after.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.code.localeCompare(b.code));
  after.forEach((n) => edges.push({ from: code, to: n.code, usual: n.usual }));

  const shown = new Set([code, ...deeper, ...needs, ...after].map((n) => (typeof n === 'string' ? n : n.code)));
  return {
    layers: [deeper, needs, [{ code, state: 'this', instead: [] }], after],
    // Edges inside one layer would cross other nodes, so only draw the ones that go down a layer.
    edges: edges.filter((e) => shown.has(e.from) && shown.has(e.to) && !(needs.some((n) => n.code === e.from) && needs.some((n) => n.code === e.to))
      && !(e.from === code && e.to !== code && !after.some((n) => n.code === e.to))),
  };
}
