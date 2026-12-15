import { renderToString } from 'react-dom/server';
import { createMemoryRouter, matchRoutes, Navigate, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import Landing from './pages/Landing.tsx';
import PhoneCheck from './pages/PhoneCheck.tsx';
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
  });
});
