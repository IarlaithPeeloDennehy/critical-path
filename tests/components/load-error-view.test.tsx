// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { runAxe } from './axe';
import { LoadErrorView } from '@/components/load-error-view';
import type { LoadError } from '@/server/load-error';

const cases: Array<[LoadError, string, string]> = [
  [
    { kind: 'missing_token' },
    'No Asana token configured',
    'Set ASANA_PAT in .env.local (see .env.example).',
  ],
  [
    { kind: 'unauthorized' },
    'Asana rejected the token',
    'Check ASANA_PAT is current and not revoked.',
  ],
  [
    { kind: 'not_found' },
    'Project not found',
    "Check the project ID, and that this token's user can see it.",
  ],
  [
    { kind: 'forbidden' },
    'Project not found',
    "Check the project ID, and that this token's user can see it.",
  ],
  [
    { kind: 'project_not_allowed' },
    "This project isn't enabled here",
    'Add its ID to ALLOWED_PROJECT_GIDS.',
  ],
  [
    { kind: 'invalid_project_ref' },
    "That doesn't look like an Asana project",
    'Paste a project URL or its numeric ID.',
  ],
  [
    { kind: 'payment_required' },
    'Dependencies need a paid Asana plan',
    'Use a workspace on a paid plan or trial.',
  ],
  [
    { kind: 'rate_limited', retryAfterSeconds: 30 },
    'Asana is rate limiting requests',
    'Try again in 30 seconds.',
  ],
  [
    { kind: 'truncated' },
    'This project is too large for one request',
    'Split it into smaller projects.',
  ],
  [
    { kind: 'upstream', status: 503, phrase: 'Service Unavailable' },
    "Couldn't load from Asana",
    'Try again. Details: 503 Service Unavailable.',
  ],
  [{ kind: 'upstream', status: 500 }, "Couldn't load from Asana", 'Try again. Details: 500.'],
  [
    { kind: 'network', cause: 'ECONNRESET' },
    "Couldn't load from Asana",
    'Try again. Details: ECONNRESET.',
  ],
  [
    { kind: 'invalid_response', issues: 'data.name: expected string' },
    "Couldn't load from Asana",
    'Try again. Details: data.name: expected string.',
  ],
];

test.each(cases)('%j renders its headline and next step', (error, headline, next) => {
  render(<LoadErrorView error={error} />);
  expect(screen.getByRole('heading', { level: 1, name: headline })).toBeInTheDocument();
  expect(screen.getByText(next)).toBeInTheDocument();
});

test.each([
  [1, 'Try again in 1 second.'],
  [2, 'Try again in 2 seconds.'],
  [1.2, 'Try again in 2 seconds.'],
  [0.4, 'Try again in 1 second.'],
  [0, 'Try again now.'],
])('rate limit of %s s reads "%s"', (retryAfterSeconds, text) => {
  render(<LoadErrorView error={{ kind: 'rate_limited', retryAfterSeconds }} />);
  expect(screen.getByText(text)).toBeInTheDocument();
});

test('links back to the home page', () => {
  render(<LoadErrorView error={{ kind: 'truncated' }} />);
  expect(screen.getByRole('link', { name: /Back to home/ })).toHaveAttribute('href', '/');
});

test('has no axe violations', async () => {
  const { container } = render(
    <LoadErrorView error={{ kind: 'rate_limited', retryAfterSeconds: 5 }} />,
  );
  expect((await runAxe(container)).violations).toEqual([]);
});
