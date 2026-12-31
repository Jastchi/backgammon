// What a chat app shows for a link. The plain tags are in app/public/index.html; links from a person get that person's name.
import { settingsText } from '../app/src/format';
import { findPerson } from './friends';
import { HttpError, type Context } from './http';
import { previewInvite } from './invites';
import { limitPublic } from './limits';

interface Preview { title: string; description: string }

/** Null when the link does not work (any more): the plain preview is right then. */
async function previewOf(c: Context, req: Request): Promise<Preview | null> {
  const [, area, code = ''] = new URL(req.url).pathname.split('/');
  try {
    await limitPublic(c, req);
    if (area === 'j') {
      const { from, settings, status } = await previewInvite(c, code);
      return status === 'open' ? { title: `${from.name} invites you to play backgammon`, description: settingsText(settings) } : null;
    }
    const { name } = await findPerson(c, code);
    return { title: `${name} wants to play backgammon with you`, description: 'As friends you can challenge each other and see your record.' };
  } catch (e) {
    if (!(e instanceof HttpError)) console.error(e); // the page must open all the same
    return null;
  }
}

/** The app's page for /j/<code> and /add/<friendCode>. */
export async function linkPage(req: Request, c: Context): Promise<Response> {
  const [page, preview] = await Promise.all([c.env.ASSETS.fetch(req), previewOf(c, req)]);
  if (!preview) return page;
  const content = (text: string) => ({ element: (tag: Element) => { tag.setAttribute('content', text); } });
  return new HTMLRewriter()
    .on('meta[property="og:title"]', content(preview.title))
    .on('meta[property="og:description"]', content(preview.description))
    .transform(page);
}
