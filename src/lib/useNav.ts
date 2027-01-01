import { useCallback, useEffect, useRef, useState } from 'react';

export type View = 'plan' | 'requirements' | 'courses' | 'profile';
export interface Nav {
  view: View;
  /** Courses opened one from another, so Back works. The last one is showing. */
  trail: string[];
  /** Whether the course search is open. */
  finding: boolean;
}

/** Where the student is, kept in the browser's history so its Back button works like they expect. */
export function useNav(first: View) {
  const [nav, setNav] = useState<Nav>({ view: first, trail: [], finding: false });
  const now = useRef(nav);
  const show = useCallback((next: Nav) => { now.current = next; setNav(next); }, []);

  useEffect(() => {
    history.replaceState(now.current, '');
    const onPop = (e: PopStateEvent) => { if (e.state?.view) show(e.state as Nav); };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, [show]);

  const push = useCallback((change: Partial<Nav>) => {
    const next = { ...now.current, ...change };
    if (JSON.stringify(next) === JSON.stringify(now.current)) return;
    history.pushState(next, '');
    show(next);
  }, [show]);
  const replace = useCallback((change: Partial<Nav>) => {
    const next = { ...now.current, ...change };
    history.replaceState(next, '');
    show(next);
  }, [show]);
  /** Close the course drawer, however many courses deep it is. */
  const closeCourse = useCallback(() => {
    const steps = now.current.trail.length;
    // Show it at once. The history catches up a moment later with the same state.
    show({ ...now.current, trail: [] });
    if (steps) history.go(-steps);
  }, [show]);
  return { ...nav, push, replace, closeCourse, back: () => history.back() };
}
