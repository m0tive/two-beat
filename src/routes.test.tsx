import { renderToString } from 'react-dom/server';
import { createMemoryRouter, matchRoutes, Navigate, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import Link from './pages/Link.tsx';
import Landing from './pages/Landing.tsx';
import OldStageLink from './pages/OldStageLink.tsx';
import PhoneCheck from './pages/PhoneCheck.tsx';
import { toPlay } from './pages/toPlay.ts';
import { routes } from './routes.tsx';

function leafElement(path: string) {
  const matches = matchRoutes(routes, path);
  return matches?.at(-1)?.route.element;
}

describe('routes', () => {
  it('maps / to the landing page and /check to the phone check', () => {
    expect((leafElement('/') as { type: unknown }).type).toBe(Landing);
    expect((leafElement('/check') as { type: unknown }).type).toBe(PhoneCheck);
  });

  it('lazy-loads the connection test page at /link', async () => {
    const route = matchRoutes(routes, '/link')?.at(-1)?.route;
    expect(typeof route?.lazy).toBe('function');
    const loaded = await (route?.lazy as () => Promise<{ Component: unknown }>)();
    expect(loaded.Component).toBe(Link);
  });

  it('lazy-loads the game at /play and links it from the landing page', () => {
    const route = matchRoutes(routes, '/play')?.at(-1)?.route;
    expect(typeof route?.lazy).toBe('function');
    const router = createMemoryRouter(routes, { initialEntries: ['/'] });
    const html = renderToString(<RouterProvider router={router} />);
    expect(html).toContain('href="/play"');
    expect(html).toContain('href="/m0"');
  });

  it('lazy-loads the word test at /words and links it from nowhere', () => {
    const route = matchRoutes(routes, '/words')?.at(-1)?.route;
    expect(typeof route?.lazy).toBe('function');
    const router = createMemoryRouter(routes, { initialEntries: ['/'] });
    expect(renderToString(<RouterProvider router={router} />)).not.toContain('/words');
  });

  it('sends old /m1 links to the game, query and all', () => {
    expect((leafElement('/m1') as { type: unknown }).type).toBe(OldStageLink);
    const location = { pathname: '/m1', search: '?cast=bear&beam=off', hash: '' };
    expect(toPlay(location)).toEqual({
      pathname: '/play',
      search: '?cast=bear&beam=off',
      hash: '',
    });
  });

  it('redirects unknown paths to the landing page', () => {
    const el = leafElement('/nope') as { type: unknown; props: { to: string } };
    expect(el.type).toBe(Navigate);
    expect(el.props.to).toBe('/');
  });

  it('renders the landing page with a link to the phone check', () => {
    const router = createMemoryRouter(routes, { initialEntries: ['/'] });
    const html = renderToString(<RouterProvider router={router} />);
    expect(html).toContain('Run the phone check');
    expect(html).toContain('href="/check"');
    expect(html).toContain('href="/link"');
  });
});
