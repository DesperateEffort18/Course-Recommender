import { inject, pageview } from '@vercel/analytics';

/** The steps worth counting. Only that they happened, never which programs or courses were involved. */
type Step = 'tried-example' | 'built-plan' | 'downloaded-pdf' | 'copied-share-link' | 'opened-shared-plan';

// Skip local copies and automated browsers, so the numbers are people.
const on = () => import.meta.env.PROD && !['localhost', '127.0.0.1'].includes(location.hostname) && !navigator.webdriver;
const counted = new Set<string>();

/** Counts visits with Vercel Web Analytics, which uses no cookies. */
export function countVisits() {
  if (!on()) return;
  inject({
    mode: 'production',
    disableAutoTrack: true,
    // A share link holds the student's plan after the #, so only the page's own address is ever sent.
    beforeSend: (event) => {
      const { origin, pathname } = new URL(event.url);
      return { ...event, url: origin + pathname };
    },
  });
  pageview({ route: '/', path: '/' });
}

/** Counts a step once per visit. It shows up as a page, because Vercel's free plan has no custom events. */
export function countStep(step: Step) {
  if (!on() || counted.has(step)) return;
  counted.add(step);
  pageview({ route: `/${step}`, path: `/${step}` });
}
