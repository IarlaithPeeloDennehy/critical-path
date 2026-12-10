import Link from 'next/link';
import type { ReactNode } from 'react';

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400';

interface Props {
  invalid?: boolean;
  /** Rendered between the form and the demo link: the enabled projects, if any. */
  projects?: ReactNode;
}

/** Plain GET form: works without JavaScript via the /open redirect. */
export function HomeForm({ invalid = false, projects }: Props) {
  return (
    <div className="max-w-xl space-y-8">
      <form action="/open" method="get" className="space-y-3">
        <div className="space-y-1.5">
          <label htmlFor="project" className="block text-sm font-medium">
            Asana project URL or ID
          </label>
          <input
            id="project"
            name="project"
            type="text"
            required
            autoComplete="off"
            spellCheck={false}
            placeholder="https://app.asana.com/0/1200000000000000/list"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? 'project-error' : undefined}
            className={`w-full rounded-md border bg-transparent px-3 py-2 text-sm ${focusRing} ${
              invalid
                ? 'border-red-700 dark:border-red-400'
                : 'border-zinc-300 dark:border-zinc-700'
            }`}
          />
          {invalid && (
            <p id="project-error" className="text-sm text-red-800 dark:text-red-300">
              That doesn&apos;t look like an Asana project. Paste a project URL or its numeric ID.
            </p>
          )}
        </div>
        <button
          type="submit"
          className={`rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300 ${focusRing}`}
        >
          Analyse project
        </button>
      </form>

      {projects}

      <p className="text-sm">
        No Asana access?{' '}
        <Link
          href="/demo"
          className={`rounded-sm text-blue-800 underline underline-offset-2 dark:text-blue-300 ${focusRing}`}
        >
          Try the demo project
        </Link>
        .
      </p>
    </div>
  );
}

/** Links to the projects this deployment allows. */
export function EnabledProjects({ projects }: { projects: Array<{ gid: string; name: string }> }) {
  if (projects.length === 0) return null;
  return (
    <section aria-labelledby="allowed-heading" className="space-y-2">
      <h2 id="allowed-heading" className="text-sm font-semibold">
        Enabled projects
      </h2>
      <ul className="space-y-1 text-sm">
        {projects.map(({ gid, name }) => (
          <li key={gid}>
            <Link
              href={`/p/${gid}`}
              className={`rounded-sm text-blue-800 underline underline-offset-2 dark:text-blue-300 ${focusRing}`}
            >
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
