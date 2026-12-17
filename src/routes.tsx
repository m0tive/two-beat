import { Navigate, type RouteObject } from 'react-router';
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
      // Lazy: three.js is only needed on the stage page, so keep it out of the main bundle.
      {
        path: '/m1',
        lazy: async () => ({ Component: (await import('./pages/Stage.tsx')).default }),
      },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];
