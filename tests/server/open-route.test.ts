import { GET } from '@/app/open/route';

const call = (search: string) => GET(new Request(`http://localhost:3000/open${search}`));

test('valid URL redirects to /p/{gid}', async () => {
  const res = await call(
    `?project=${encodeURIComponent('https://app.asana.com/0/1200000000000001/list')}`,
  );
  expect(res.status).toBe(307);
  expect(res.headers.get('location')).toBe('http://localhost:3000/p/1200000000000001');
});

test('raw gid redirects to /p/{gid}', async () => {
  const res = await call('?project=%20123%20');
  expect(res.headers.get('location')).toBe('http://localhost:3000/p/123');
});

test('invalid input redirects to /?error=invalid', async () => {
  const res = await call('?project=garbage');
  expect(res.status).toBe(307);
  expect(res.headers.get('location')).toBe('http://localhost:3000/?error=invalid');
});

test('missing parameter redirects to /?error=invalid', async () => {
  const res = await call('');
  expect(res.headers.get('location')).toBe('http://localhost:3000/?error=invalid');
});
