/**
 * Who a visitor is to `limit`. An IPv6 connection has at least a /64 to itself, so single addresses there would be endless
 * new visitors. A `count` of 3 is the /48 that some have, with 65,536 of those in it.
 */
export function visitor(address: string | null, count: 3 | 4 = 4): string {
  if (!address?.includes(':')) return address ?? 'unknown';
  const [head, tail] = address.split('::').map((part) => part.split(':').filter(Boolean));
  const groups = tail ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return groups.slice(0, count).join(':');
}
