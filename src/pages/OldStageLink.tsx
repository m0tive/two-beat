import { Navigate, useLocation } from 'react-router';
import { toPlay } from './toPlay.ts';

export default function OldStageLink() {
  return <Navigate to={toPlay(useLocation())} replace />;
}
