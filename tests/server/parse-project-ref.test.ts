import { parseProjectRef } from '@/server/parse-project-ref';

test.each([
  ['1204567890123456', '1204567890123456'],
  ['  1204567890123456 ', '1204567890123456'],
  ['https://app.asana.com/0/1204567890123456/list', '1204567890123456'],
  ['https://app.asana.com/0/1204567890123456/1209999999999999', '1204567890123456'],
  ['https://app.asana.com/1/1100000000000000/project/1204567890123456/list', '1204567890123456'],
  [
    'https://app.asana.com/1/1100000000000000/project/1204567890123456/list?foo=bar#x',
    '1204567890123456',
  ],
  ['http://app.asana.com/0/1204567890123456/list', '1204567890123456'],
  ['https://example.com/0/123/list', null],
  ['https://app.asana.com.evil.com/0/123/list', null],
  ['evil.com/app.asana.com/0/123/list', null],
  ['https://evil.com/app.asana.com/0/123/list', null],
  ['ftp://app.asana.com/0/123/list', null],
  ['https://app.asana.com/0/abc/list', null],
  ['12a4', null],
  ['not a project', null],
  ['', null],
])('parseProjectRef(%j) → %j', (input, expected) => expect(parseProjectRef(input)).toBe(expected));
