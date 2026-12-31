import assert from 'node:assert/strict';
import test from 'node:test';
import { visitor } from '../visitor.ts';

test('an IPv6 connection is one visitor, whichever of its addresses it uses', () => {
  const one = visitor('2001:db8:1:2:3:4:5:6');
  for (const same of ['2001:db8:1:2::', '2001:db8:1:2::9', '2001:db8:1:2:ffff:ffff:ffff:ffff']) assert.equal(visitor(same), one);
  for (const other of ['2001:db8:1:3::9', '2001:db8:1::2', '2001:db8::1:2:9']) assert.notEqual(visitor(other), one);
  assert.equal(visitor('2001:db8::1'), visitor('2001:db8:0:0:1::'));
  assert.equal(visitor('192.0.2.7'), '192.0.2.7');
  assert.equal(visitor(null), 'unknown');
});
