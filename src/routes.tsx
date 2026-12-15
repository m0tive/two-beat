import { Navigate, type RouteObject } from 'react-router';
import Layout from './Layout.tsx';
import Landing from './pages/Landing.tsx';
import PhoneCheck from './pages/PhoneCheck.tsx';

/** App routes. Served with a hash router, so GitHub Pages only ever sees index.html. */
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Landing /> },
      { path: '/check', element: <PhoneCheck /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
];
