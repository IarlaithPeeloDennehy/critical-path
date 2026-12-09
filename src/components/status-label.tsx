import type { Completion, RowStatus } from '@/domain/graph';

interface StatusLabelProps {
  status: RowStatus;
  depth: number | null;
  completed: Completion;
}

const STYLES: Record<RowStatus, string> = {
  complete: 'text-emerald-800 dark:text-emerald-300',
  ready: 'text-sky-800 dark:text-sky-300',
  blocked: 'text-amber-800 dark:text-amber-300',
  deadlocked: 'text-red-800 dark:text-red-300',
};

function Icon({ status }: { status: RowStatus }) {
  const common = {
    width: 14,
    height: 14,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    focusable: false,
    className: 'shrink-0',
  };
  switch (status) {
    case 'complete':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="6.25" />
          <path d="M5 8.2l2.1 2.1L11 6.2" />
        </svg>
      );
    case 'ready':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="6.25" />
          <path d="M6.5 5.2l4 2.8-4 2.8z" />
        </svg>
      );
    case 'blocked':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="6.25" />
          <path d="M3.8 12.2l8.4-8.4" />
        </svg>
      );
    case 'deadlocked':
      return (
        <svg {...common}>
          <path d="M8 1.75l6.25 11.5H1.75z" />
          <path d="M8 6.5v3M8 11.5v.01" />
        </svg>
      );
  }
}

export function statusText(status: RowStatus, depth: number | null): string {
  switch (status) {
    case 'complete':
      return 'Done';
    case 'ready':
      return 'Ready';
    case 'blocked':
      return depth === null ? 'Blocked' : `Blocked (depth ${depth})`;
    case 'deadlocked':
      return 'Deadlocked';
  }
}

export function StatusLabel({ status, depth, completed }: StatusLabelProps) {
  return (
    <span className={`inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${STYLES[status]}`}>
      <span className="inline-flex items-center gap-1.5">
        <Icon status={status} />
        <span>{statusText(status, depth)}</span>
      </span>
      {completed === 'unknown' && (
        <span className="text-zinc-600 dark:text-zinc-400">(status unknown)</span>
      )}
    </span>
  );
}
