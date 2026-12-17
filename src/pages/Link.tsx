import { useEffect } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router';
import BuildTag from '../BuildTag.tsx';
import {
  BeatCard,
  ClockCard,
  ConnectionCard,
  ProbeCard,
  InviteCard,
  LinkReportCard,
  ReturnCard,
  StartCard,
  TalkCard,
} from '../net/cards.tsx';
import { parseOptions } from '../net/options.ts';
import { link } from '../net/session.ts';
import { useLink } from '../net/useLink.ts';

/** Step 0b: a self-guided two-phone connectivity test. */
export default function Link() {
  const [params] = useSearchParams();
  const s = useLink();
  const joinCode = parseOptions(params).join;
  useEffect(() => {
    const off = link.attachLifecycle();
    return () => {
      off();
      link.destroy();
    };
  }, []);
  const showStart = s.stage === 'idle' || s.stage === 'failed' || s.stage === 'closed';
  return (
    <>
      <title>Two Beat: link test</title>
      <main className="page">
        <nav className="crumbs">
          <RouterLink to="/">← Two Beat</RouterLink>
        </nav>
        <header className="masthead">
          <h1>Two Beat: link test</h1>
          <p>Two phones, one connection. Takes about 5 minutes.</p>
        </header>
        <BuildTag />
        {showStart && <StartCard params={params} joinCode={s.role === 'host' ? null : joinCode} />}
        <InviteCard params={params} />
        <ConnectionCard params={params} />
        <ProbeCard />
        <ClockCard />
        <BeatCard />
        <TalkCard />
        <ReturnCard />
        <LinkReportCard />
      </main>
    </>
  );
}
