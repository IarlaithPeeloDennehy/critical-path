import Link from 'next/link';
import type { LoadError } from '@/server/load-error';

interface Copy {
  headline: string;
  next: string;
}

function retryCopy(retryAfterSeconds: number): string {
  const seconds = Math.ceil(retryAfterSeconds);
  if (seconds <= 0) return 'Try again now.';
  return `Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}.`;
}

/** Ends `text` with a full stop unless it already ends in sentence punctuation. */
function sentence(text: string): string {
  return /[.!?…]$/.test(text.trimEnd()) ? text.trimEnd() : `${text}.`;
}

const RUN_LOCALLY = 'run it locally with your own token';

function copyFor(error: LoadError, isProduction: boolean): Copy {
  switch (error.kind) {
    case 'missing_token':
      if (isProduction) {
        return {
          headline: "Asana projects can't be loaded here",
          next: `This deployment has no Asana connection. Try the demo, or ${RUN_LOCALLY} (see the README).`,
        };
      }
      return {
        headline: 'No Asana token configured',
        next: 'Set ASANA_PAT in .env.local (see .env.example).',
      };
    case 'unauthorized':
      return {
        headline: 'Asana rejected the token',
        next: 'Check ASANA_PAT is current and not revoked.',
      };
    case 'not_found':
    case 'forbidden':
      return {
        headline: 'Project not found',
        next: "Check the project ID, and that this token's user can see it.",
      };
    case 'project_not_allowed':
      if (isProduction) {
        return {
          headline: "This project isn't enabled here",
          next: `This deployment only analyses its example projects. Run it locally with your own token to analyse yours (see the README).`,
        };
      }
      return {
        headline: "This project isn't enabled here",
        next: 'Add its ID to ALLOWED_PROJECT_GIDS.',
      };
    case 'invalid_project_ref':
      return {
        headline: "That doesn't look like an Asana project",
        next: 'Paste a project URL or its numeric ID.',
      };
    case 'payment_required':
      return {
        headline: 'Dependencies need a paid Asana plan',
        next: 'Use a workspace on a paid plan or trial.',
      };
    case 'rate_limited':
      return {
        headline: 'Asana is rate limiting requests',
        next: retryCopy(error.retryAfterSeconds),
      };
    case 'truncated':
      return {
        headline: 'This project is too large for one request',
        next: 'Split it into smaller projects.',
      };
    case 'upstream': {
      const details = [error.status, error.phrase ?? error.message]
        .filter((p) => p !== undefined)
        .join(' ');
      return {
        headline: "Couldn't load from Asana",
        next: `Try again. Details: ${sentence(details)}`,
      };
    }
    case 'network':
      return {
        headline: "Couldn't load from Asana",
        next: `Try again. Details: ${sentence(error.cause)}`,
      };
    case 'invalid_response':
      return {
        headline: "Couldn't load from Asana",
        next: `Try again. Details: ${sentence(error.issues)}`,
      };
  }
}

interface LoadErrorViewProps {
  error: LoadError;
  /**
   * Set by the server page from the config. In production the visitor isn't the operator, so setup errors
   * get visitor-facing copy instead of environment-variable instructions.
   */
  isProduction?: boolean;
}

export function LoadErrorView({ error, isProduction = false }: LoadErrorViewProps) {
  const { headline, next } = copyFor(error, isProduction);
  return (
    <div className="max-w-xl space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight">{headline}</h1>
      <p>{next}</p>
      <p>
        <Link
          href="/"
          className="rounded-sm text-blue-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-blue-300 dark:focus-visible:outline-blue-400"
        >
          Back to home
        </Link>
      </p>
    </div>
  );
}
