import { isProjectAllowed, readConfig } from '@/server/config';

test('token is trimmed; whitespace-only is null', () => {
  expect(readConfig({ ASANA_PAT: ' abc\n' }).token).toBe('abc');
  expect(readConfig({ ASANA_PAT: ' \n' }).token).toBeNull();
  expect(readConfig({}).token).toBeNull();
});

test('allowlist parses comma list, trims, drops empties', () => {
  const config = readConfig({ ALLOWED_PROJECT_GIDS: ' 1, 2 ,,3,  ' });
  expect(config.allowlist).toEqual(new Set(['1', '2', '3']));
});

test('unset or empty allowlist is null', () => {
  expect(readConfig({}).allowlist).toBeNull();
  expect(readConfig({ ALLOWED_PROJECT_GIDS: ' , ' }).allowlist).toBeNull();
});

test('production without allowlist refuses every project', () => {
  const config = readConfig({ NODE_ENV: 'production' });
  expect(config.isProduction).toBe(true);
  expect(isProjectAllowed(config, '123')).toBe(false);
});

test('development without allowlist allows any project', () => {
  const config = readConfig({ NODE_ENV: 'development' });
  expect(config.isProduction).toBe(false);
  expect(isProjectAllowed(config, '123')).toBe(true);
});

test('VERCEL_ENV=production counts as production', () => {
  const config = readConfig({ VERCEL_ENV: 'production', NODE_ENV: 'development' });
  expect(config.isProduction).toBe(true);
  expect(isProjectAllowed(config, '123')).toBe(false);
});

test('VERCEL_ENV=preview without allowlist refuses every project', () => {
  const config = readConfig({ VERCEL_ENV: 'preview', NODE_ENV: 'development' });
  expect(config.isProduction).toBe(true);
  expect(isProjectAllowed(config, '123')).toBe(false);
});

test('local dev (no VERCEL_ENV, NODE_ENV=development) allows any project', () => {
  const config = readConfig({ VERCEL_ENV: '', NODE_ENV: 'development' });
  expect(config.isProduction).toBe(false);
  expect(isProjectAllowed(config, '123')).toBe(true);
});

test('an allowlist restricts to its members, in any environment', () => {
  for (const NODE_ENV of ['production', 'development']) {
    const config = readConfig({ NODE_ENV, ALLOWED_PROJECT_GIDS: '1,2' });
    expect(isProjectAllowed(config, '2')).toBe(true);
    expect(isProjectAllowed(config, '3')).toBe(false);
  }
});

test('VERCEL_ENV=development (vercel env pull / vercel dev) allows any project locally', () => {
  const config = readConfig({ VERCEL_ENV: 'development', NODE_ENV: 'development' });
  expect(config.isProduction).toBe(false);
  expect(isProjectAllowed(config, '123')).toBe(true);
});

test('VERCEL_ENV=development is still production under next start', () => {
  const config = readConfig({ VERCEL_ENV: 'development', NODE_ENV: 'production' });
  expect(config.isProduction).toBe(true);
});

test('an unknown VERCEL_ENV value fails closed', () => {
  const config = readConfig({ VERCEL_ENV: 'staging', NODE_ENV: 'development' });
  expect(config.isProduction).toBe(true);
  expect(isProjectAllowed(config, '123')).toBe(false);
});
