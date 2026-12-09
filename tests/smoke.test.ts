import { ok, err } from '@/lib/result';

test('ok and err discriminate', () => {
  expect(ok(1)).toEqual({ ok: true, value: 1 });
  expect(err('x')).toEqual({ ok: false, error: 'x' });
});
