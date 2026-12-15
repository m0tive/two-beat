import { Outlet, ScrollRestoration } from 'react-router';

export default function Layout() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  );
}
