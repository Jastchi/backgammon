import { HttpError } from './http';

/** Names differing only in case are the same name. */
export const nameKey = (name: string) => name.normalize('NFC').toLowerCase();

/** Letters of these look alike, so a name mixing them could pass for somebody else's. Others mix by custom, as in Japanese. */
const ALIKE = [/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u];

/** For new names only; older ones may break the later rules and still have to be found. */
export function parseName(input: unknown): string {
  const name = typeof input === 'string' ? input.trim().normalize('NFC') : '';
  if (!/^[\p{L}\p{N}_-]{2,16}$/u.test(name)) throw new HttpError(400, 'Names have 2 to 16 letters, digits, _ or -.');
  // Fancy and full-width letters look like plain ones and are not the same.
  if (name.normalize('NFKC') !== name) throw new HttpError(400, 'Use plain letters and digits.');
  // Some letters are drawn as nothing at all.
  if (/\p{Default_Ignorable_Code_Point}/u.test(name)) throw new HttpError(400, 'That name has invisible characters in it. Type it again.');
  if (ALIKE.filter((script) => script.test(name)).length > 1) throw new HttpError(400, 'Use letters of one alphabet only.');
  return name;
}
