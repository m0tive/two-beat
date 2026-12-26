import { Navigate, type RouteObject } from 'react-router';
import OldStageLink from './pages/OldStageLink.tsx';
import Layout from './Layout.tsx';
import Landing from './pages/Landing.tsx';
import PhoneCheck from './pages/PhoneCheck.tsx';
import Rehearsal from './pages/Rehearsal.tsx';

/** App routes. Served with a hash router, so GitHub Pages only ever sees index.html. */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/check', element: <PhoneCheck /> },
      // Lazy: PeerJS is only needed on this page, so keep it out of the main bundle.
      {
        path: '/link',
        lazy: async () => ({ Component: (await import('./pages/Link.tsx')).default }),
      },
      { path: '/m0', element: <Rehearsal /> },
      // The game. Lazy: three.js is only needed here, so keep it out of the main bundle.
      {
        path: '/play',
        lazy: async () => ({ Component: (await import('./pages/Play.tsx')).default }),
      },
      // A test page for the word check, linked from nowhere. Lazy: its runtime is large.
      {
        path: '/words',
        lazy: async () => ({ Component: (await import('./pages/Words.tsx')).default }),
      },
      // Where the stage lived while it was a prototype.
      { path: '/m1', element: <OldStageLink /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];
