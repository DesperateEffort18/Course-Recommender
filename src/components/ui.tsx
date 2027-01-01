import { AnimatePresence, motion, PresenceContext, useIsPresent, useReducedMotion, type HTMLMotionProps } from 'framer-motion';
import { ChevronDown, X } from 'lucide-react';
import { useContext, useEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const cn = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');
export const SPRING = { type: 'spring', stiffness: 480, damping: 40 } as const;
/** For everything that opens, closes or makes room: quick at first, then settling. */
export const EASE = { duration: 0.22, ease: [0.22, 1, 0.36, 1] } as const;
/** For rows that should glide when something above them changes size. Only the position, so text is never stretched. */
export const GLIDE = { layout: 'position', transition: EASE } as const;
/** EASE, or no movement at all for people who ask their device for less. */
const useEase = () => (useReducedMotion() ? { duration: 0 } : EASE);

const BUTTONS = {
  primary: 'bg-accent text-white hover:bg-accent-hover disabled:bg-sunken disabled:text-soft',
  outline: 'border border-line bg-surface text-ink hover:bg-sunken disabled:text-soft',
  ghost: 'text-soft hover:bg-sunken hover:text-ink disabled:opacity-50',
  link: 'text-ink underline decoration-edge underline-offset-3 hover:decoration-ink !p-0 !h-auto',
};

export function Button({ look = 'outline', icon, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof BUTTONS; icon?: ReactNode }) {
  return (
    <button
      type="button" {...rest}
      className={cn(
        'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg text-[13px] font-medium whitespace-nowrap transition-colors',
        children ? 'px-3' : 'w-8', BUTTONS[look], className,
      )}
    >
      {icon}{children}
    </button>
  );
}

const TONES = {
  plain: 'bg-sunken text-body',
  warn: 'bg-warn-soft text-warn',
};

export function Badge({ tone = 'plain', icon, title, children }: { tone?: keyof typeof TONES; icon?: ReactNode; title?: string; children: ReactNode }) {
  return (
    <span title={title} className={cn('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] leading-4 font-medium', TONES[tone])}>
      {icon}{children}
    </span>
  );
}

export const Code = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cn('font-mono text-[12.5px] font-semibold tracking-tight', className)}>{children}</span>
);

/** What's finished in maroon, and what the plan would add in gray. */
export function Bar({ taken, filled, need, label }: { taken: number; filled: number; need: number; label: string }) {
  const width = (n: number) => `${need ? Math.min(100, (100 * n) / need) : 0}%`;
  return (
    <span className="relative block h-1.5 overflow-hidden rounded-full bg-sunken" role="img" aria-label={label}>
      <motion.span className="absolute inset-y-0 left-0 rounded-full bg-edge/35" initial={false} animate={{ width: width(filled) }} transition={SPRING} />
      <motion.span className="absolute inset-y-0 left-0 rounded-full bg-bar" initial={false} animate={{ width: width(taken) }} transition={SPRING} />
    </span>
  );
}

/** Two arcs: what's finished, and what the plan would add. */
export function Ring({ taken, filled, need, size = 44, label }: { taken: number; filled: number; need: number; size?: number; label: string }) {
  const r = size / 2 - 3;
  const share = (n: number) => (need ? Math.min(1, n / need) : 0);
  const arc = (n: number, color: string) => (
    <motion.circle
      cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={4} strokeLinecap="round" stroke={color}
      initial={false} animate={{ pathLength: share(n), opacity: n ? 1 : 0 }} transition={{ type: 'spring', stiffness: 120, damping: 24 }}
    />
  );
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={4} stroke="var(--sunken)" />
        {arc(filled, 'color-mix(in srgb, var(--edge) 35%, var(--surface))')}
        {arc(taken, 'var(--bar)')}
      </svg>
      <span className="absolute font-mono text-[10.5px] font-semibold" aria-hidden="true">{Math.round(100 * share(taken))}%</span>
    </span>
  );
}

/** Grows from nothing to its full height, and back. Goes inside an AnimatePresence. */
export function Collapse({ as = 'div', className, children }: { as?: 'div' | 'li'; className?: string; children: ReactNode }) {
  const present = useIsPresent();
  const ease = useEase();
  const Tag = as === 'li' ? motion.li : motion.div;
  // Clipped only while it moves, so menus and focus rings can reach past the edge once it's open.
  const [still, setStill] = useState(useContext(PresenceContext)?.initial === false);
  return (
    <Tag
      inert={!present} className={cn('shrink-0', !(present && still) && 'overflow-hidden')}
      initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={ease}
      onAnimationStart={() => setStill(false)} onAnimationComplete={() => setStill(true)}
    >
      <motion.div className={cn('flow-root origin-top', className)} initial={{ scale: 0.98 }} animate={{ scale: 1 }} exit={{ scale: 0.98 }} transition={ease}>{children}</motion.div>
    </Tag>
  );
}

export const Expand = ({ open, className, children }: { open: boolean; className?: string; children: ReactNode }) => (
  <AnimatePresence initial={false}>{open && <Collapse className={className}>{children}</Collapse>}</AnimatePresence>
);

/** A menu that unrolls over the page. */
function DropPanel({ className, inner, children }: { className?: string; inner?: HTMLMotionProps<'div'>; children: ReactNode }) {
  const present = useIsPresent();
  const ease = useEase();
  return (
    <motion.div
      inert={!present} className={cn('absolute z-30 mt-1 overflow-hidden rounded-xl border border-line bg-surface shadow-xl', className)}
      initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={ease}
    >
      <motion.div {...inner} className={cn('origin-top p-1', inner?.className)} initial={{ scale: 0.98 }} animate={{ scale: 1 }} exit={{ scale: 0.98 }} transition={ease}>{children}</motion.div>
    </motion.div>
  );
}

export const Drop = ({ open, ...panel }: { open: boolean } & Parameters<typeof DropPanel>[0]) => (
  <AnimatePresence initial={false}>{open && <DropPanel {...panel} />}</AnimatePresence>
);

export const Chevron = ({ open, size = 16 }: { open: boolean; size?: number }) => (
  <motion.span className="flex shrink-0 text-soft" initial={false} animate={{ rotate: open ? 180 : 0 }} transition={EASE} aria-hidden="true"><ChevronDown size={size} /></motion.span>
);

/** A small link that unfolds more below it. */
export function Disclosure({ label, className, onOpen, children }: { label: string; className?: string; onOpen?: () => void; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className}>
      <button type="button" aria-expanded={open} className="flex items-center gap-1 rounded text-[12.5px] font-medium text-ink" onClick={() => { if (!open) onOpen?.(); setOpen(!open); }}>
        {label}<Chevron open={open} size={13} />
      </button>
      <Expand open={open}>{children}</Expand>
    </div>
  );
}

/** Scroll to a section once it has finished opening, since until then there may be nothing to scroll to. */
export const reveal = (id: string) => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const timer = setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }), 1000 * EASE.duration + 30);
  return () => clearTimeout(timer);
};

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([hidden]), select, textarea, summary, [tabindex="0"]';

/** A panel over the page: sliding in from a side, or floating in the middle. Keeps focus inside while it's open. */
export function Sheet({ open, onClose, side, label, className, children }: {
  open: boolean; onClose: () => void; side: 'left' | 'right' | 'center'; label: string; className?: string; children: ReactNode;
}) {
  const away = side === 'center' ? { opacity: 0, y: -12, scale: 0.98 } : { x: side === 'left' ? '-100%' : '100%' };
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(back)) panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // A course opened from the search panel sits on top of it, and only the top one should react.
      if ([...document.querySelectorAll('[role="dialog"]')].at(-1) !== panel.current) return;
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent);
      const at = items.indexOf(document.activeElement as HTMLElement);
      if (!items.length || (e.shiftKey ? at > 0 : at >= 0 && at < items.length - 1)) return;
      e.preventDefault();
      items[e.shiftKey ? items.length - 1 : 0].focus();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (back?.isConnected) back.focus({ preventScroll: true });
    };
  }, [open]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-40">
          <motion.div
            className="absolute inset-0 bg-black/25" onClick={onClose}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          />
          <motion.div
            ref={panel} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}
            className={cn(
              'absolute flex max-w-full flex-col bg-surface shadow-2xl outline-none',
              side === 'center' ? 'inset-0 overflow-hidden sm:inset-x-0 sm:top-[12vh] sm:bottom-auto sm:mx-auto sm:max-h-[72vh] sm:max-w-xl sm:rounded-2xl sm:border sm:border-line' : side === 'left' ? 'inset-y-0 left-0' : 'inset-y-0 right-0',
              className,
            )}
            initial={away} animate={side === 'center' ? { opacity: 1, y: 0, scale: 1 } : { x: 0 }} exit={{ ...away, transition: { duration: 0.15, ease: 'easeIn' } }}
            transition={{ type: 'spring', stiffness: 420, damping: 42 }}
          >
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export const CloseButton = ({ onClick, label = 'Close' }: { onClick: () => void; label?: string }) => (
  <Button look="ghost" icon={<X size={16} />} aria-label={label} onClick={onClick} />
);

export const Bone = ({ className }: { className?: string }) => <span className={cn('block animate-pulse rounded-md bg-sunken', className)} />;

/** Course cards that haven't arrived yet. */
export const ResultBones = ({ count = 5 }: { count?: number }) => (
  <div className="grid gap-2" aria-hidden="true">
    {Array.from({ length: count }, (_, i) => (
      <div key={i} className="grid gap-2 rounded-xl border border-line bg-surface p-3">
        <div className="flex justify-between"><Bone className="h-4 w-24" /><Bone className="h-4 w-12" /></div>
        <Bone className="h-4 w-4/5" />
        <Bone className="h-3 w-2/5" />
      </div>
    ))}
  </div>
);

export function Toast({ text, onUndo }: { text: string; onUndo?: () => void }) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-5 z-50 flex justify-center px-4">
      <AnimatePresence>
        {text && (
          <motion.p
            key={text} className="pointer-events-auto flex items-center gap-3 rounded-lg bg-ink px-3.5 py-2 text-[13px] font-medium text-canvas shadow-lg"
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.18 }}
          >
            {text}{onUndo && <button onClick={onUndo} className="-my-1 -mr-1.5 rounded-md px-1.5 py-1 font-semibold underline underline-offset-3">Undo</button>}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Whether a media query matches, kept up to date. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = matchMedia(query);
      list.addEventListener('change', changed);
      return () => list.removeEventListener('change', changed);
    },
    () => matchMedia(query).matches,
  );
}
