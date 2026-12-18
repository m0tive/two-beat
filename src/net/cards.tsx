import { useMemo, useRef, useState, type ReactNode } from 'react';
import { copyText, canShareText, downloadText, shareText } from '../report/actions.ts';
import { relayLine } from './iceConfig.ts';
import { PATH_TEXT, type PathKind } from './iceStats.ts';
import { inviteUrl, sharedParams } from './options.ts';
import { NETWORK_ANSWERS } from './protocol.ts';
import { PROBES, probesVerdict, type ProbeSide } from './probes.ts';
import { combineReports } from './reportShare.ts';
import { digest, linkReportToJson, type PathSummary } from './report.ts';
import { qrSvg } from './qr.ts';
import { link, type LinkState } from './session.ts';
import { useLink } from './useLink.ts';

const ms = (n: number | null | undefined, digits = 0): string =>
  n === null || n === undefined ? 'n/a' : `${n.toFixed(digits)} ms`;

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="kv">
      <dt>{k}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function Choice({ qkey, text, options }: { qkey: string; text: string; options: string[] }) {
  const s = useLink();
  const current = s.answers[qkey];
  return (
    <fieldset className="question">
      <legend>{text}</legend>
      <div className="choices">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            className={`btn choice${current === o ? ' chosen' : ''}`}
            aria-pressed={current === o}
            onClick={() => link.setAnswer(qkey, o)}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const statusClass = (ok: boolean | null): string =>
  ok === null ? '' : ok ? ' status-pass' : ' status-fail';

// ---- 1. Start ----------------------------------------------------------------------------------

export function StartCard({
  params,
  joinCode,
}: {
  params: URLSearchParams;
  joinCode: string | null;
}) {
  const s = useLink();
  const [code, setCode] = useState(joinCode ?? '');
  const retry = s.stage === 'failed' || s.stage === 'closed';
  return (
    <section className="card">
      <h2>{retry ? 'Start again' : 'Start'}</h2>
      {s.error && (
        <p className="summary link-error" role="alert">
          {s.error}
        </p>
      )}
      <label className="field">
        Your name (shown when you talk)
        <input
          value={s.name}
          maxLength={14}
          placeholder="Name"
          autoComplete="off"
          onChange={(e) => link.setName(e.target.value)}
        />
      </label>
      <Choice qkey="network" text="Which network is THIS phone on?" options={NETWORK_ANSWERS} />
      <label className="check">
        <input
          type="checkbox"
          checked={s.shareMic}
          onChange={(e) => link.setShareMic(e.target.checked)}
        />
        Use the mic while connecting (helps phones on the same Wi-Fi find each other; it is open for
        a few seconds during set-up, then released)
      </label>
      {joinCode ? (
        <p className="instruction">You were invited. Tap Join when you are both ready.</p>
      ) : (
        <p className="instruction">
          One of you taps Host and sends the other the invite link. The other opens it and taps
          Join.
        </p>
      )}
      {!joinCode && (
        <button type="button" className="btn big primary" onClick={() => link.host(params)}>
          Host
        </button>
      )}
      <label className="field">
        Room code
        <input
          value={code}
          placeholder="e.g. k4m9q"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setCode(e.target.value)}
        />
      </label>
      <button
        type="button"
        className={`btn big${joinCode ? ' primary' : ''}`}
        disabled={code.trim() === ''}
        onClick={() => link.join(code, params)}
      >
        Join
      </button>
    </section>
  );
}

// ---- 2. Invite ---------------------------------------------------------------------------------

function QrCode({ text }: { text: string }) {
  const { size, path } = useMemo(() => qrSvg(text), [text]);
  return (
    <figure className="qr">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label="QR code for the invite link"
        shapeRendering="crispEdges"
      >
        <rect width={size} height={size} fill="#fff" />
        <path d={path} fill="#000" />
      </svg>
      <figcaption>Scan with the other phone</figcaption>
    </figure>
  );
}

export function InviteCard({ params }: { params: URLSearchParams }) {
  const s = useLink();
  const [msg, setMsg] = useState('');
  if (s.role !== 'host' || !s.room) return null;
  const url = inviteUrl(window.location.href, s.room, sharedParams(params));
  return (
    <section className="card">
      <h2>Invite</h2>
      <p className="instruction">
        {s.stage === 'connected'
          ? 'Connected. The other phone is in.'
          : s.stage === 'waiting'
            ? 'Waiting for the other phone. Send this link, or tell them the code.'
            : s.stage === 'starting'
              ? 'Contacting the signalling server…'
              : 'Connecting…'}
      </p>
      <p className="link-room" aria-label={`Room code ${s.room}`}>
        {s.room}
      </p>
      <p className="mono link-url">{url}</p>
      <QrCode text={url} />
      <div className="report-buttons">
        <button
          type="button"
          className="btn primary"
          onClick={() =>
            void copyText(url).then((ok) =>
              setMsg(ok ? 'Link copied.' : 'Copy failed. Select it above.'),
            )
          }
        >
          Copy link
        </button>
        {canShareText() && (
          <button
            type="button"
            className="btn"
            onClick={() =>
              void shareText('Two Beat link test', 'Join my Two Beat link test:', url).then((ok) =>
                setMsg(ok ? 'Shared.' : 'Share was cancelled.'),
              )
            }
          >
            Share link
          </button>
        )}
      </div>
      {msg && (
        <p className="summary" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}

// ---- 3. Connection -----------------------------------------------------------------------------

function pathLine(p: PathSummary): string {
  if (!p.pair) return `${PATH_TEXT[p.path]}`;
  const { local, remote } = p.pair;
  return `${PATH_TEXT[p.path]}: ${local.type} to ${remote.type}, ${local.protocol}${local.networkType ? `, ${local.networkType}` : ''}`;
}

const pathOk = (k: PathKind): boolean | null =>
  k === 'unknown' ? null : k === 'relayed' ? false : true;

export function ConnectionCard({ params }: { params: URLSearchParams }) {
  const s = useLink();
  void params;
  if (s.stage === 'idle') return null;
  const data = s.paths.find((p) => p.channel === 'data');
  const audio = s.paths.find((p) => p.channel === 'audio');
  const ok =
    s.stage === 'connected' ? pathOk(data?.path ?? 'unknown') : s.stage === 'failed' ? false : null;
  const pill =
    s.stage === 'connected'
      ? 'Connected'
      : s.stage === 'failed'
        ? 'Failed'
        : s.stage === 'closed'
          ? 'Closed'
          : 'Working';
  return (
    <section className={`card${statusClass(ok)}`}>
      <header className="card-head">
        <h2>Connection</h2>
        <span
          className={`pill pill-${s.stage === 'connected' ? 'pass' : s.stage === 'failed' ? 'fail' : 'running'}`}
        >
          {pill}
        </span>
      </header>
      {s.error && (
        <p className="summary link-error" role="alert">
          {s.error}
        </p>
      )}
      {s.micOpen && (
        <p className="summary" role="status">
          Mic open while connecting…
        </p>
      )}
      {s.waitingForHost && (
        <p className="summary" role="status">
          The host is not reachable yet. Waiting for them, no attempt used.
        </p>
      )}
      {s.mainAttempt > 0 && (
        <p className="summary" role="status">
          Connecting, attempt {s.mainAttempt} of 2 (direct if possible, relay if not)…
        </p>
      )}
      <dl className="kvs">
        <Row k="You">
          {s.name || s.role}
          {s.peerName ? ` with ${s.peerName}` : ''}
        </Row>
        <Row k="Relay">{relayLine(s.iceSource)}</Row>
        <Row k="Signalling open">{ms(s.timings.signallingOpenMs)}</Row>
        <Row k="Data channel open">{ms(s.timings.dataOpenMs)}</Row>
        <Row k="Audio call open">{ms(s.timings.audioCallOpenMs)}</Row>
        {data && <Row k="Route">{pathLine(data)}</Row>}
        {data?.pair?.currentRttMs !== undefined && (
          <Row k="Route round trip">{ms(data.pair.currentRttMs, 1)}</Row>
        )}
        {data && (
          <Row k="Candidates found">
            host {data.gathered['host'] ?? 0}, srflx {data.gathered['srflx'] ?? 0}, relay{' '}
            {data.gathered['relay'] ?? 0}
          </Row>
        )}
        {audio && <Row k="Audio route">{pathLine(audio)}</Row>}
        {Object.entries(s.iceStates).map(([k, v]) => (
          <Row key={k} k={`${k} ICE`}>
            {v.ice ?? '?'} / {v.connection ?? '?'}
          </Row>
        ))}
      </dl>
      {data && data.gathered['srflx'] === 0 && data.gathered['host'] !== undefined && (
        <p className="summary">
          No public (srflx) address was found, so STUN did not answer. Phones on different networks
          cannot connect in that case.
        </p>
      )}
      {s.diagnosis && s.stage !== 'connected' && (
        <p className="summary">Likely reason: {s.diagnosis}.</p>
      )}
      {(s.stage === 'failed' || s.stage === 'closed') && s.room && (
        <div className="report-buttons">
          <button type="button" className="btn primary" onClick={() => link.reconnect()}>
            {s.stage === 'failed' ? 'Try again' : 'Reconnect'}
          </button>
        </div>
      )}

      <Choice qkey="network" text="Which network is THIS phone on?" options={NETWORK_ANSWERS} />
      {s.peerAnswers['network'] && (
        <p className="instruction">The other phone says: {s.peerAnswers['network']}.</p>
      )}
    </section>
  );
}

// ---- 3b. Connection probes ---------------------------------------------------------------------

const pairText = (p: ProbeSide['selectedPair']): string =>
  p ? `${p.local.type} to ${p.remote.type}, ${p.local.cls}/${p.remote.cls}` : 'no route';

function sideText(r: ProbeSide | null): string {
  if (!r) return 'no report yet';
  return r.outcome === 'connected'
    ? `worked in ${ms(r.ms)} (${pairText(r.selectedPair)})${r.rttMs !== null ? `, round trip ${ms(r.rttMs, 1)}` : ''}`
    : `failed: ${r.reason ?? 'no route'}`;
}

export function ProbeCard() {
  const s = useLink();
  if (s.stage !== 'connected' && s.probes.records.length === 0) return null;
  const { probes } = s;
  return (
    <section className="card">
      <header className="card-head">
        <h2>Connection tests</h2>
        <span className={`pill pill-${probes.running ? 'running' : 'pass'}`}>
          {probes.running ? 'Running' : probes.records.length > 0 ? 'Done' : 'Waiting'}
        </span>
      </header>
      {s.micOpen && s.probes.running && (
        <p className="summary" role="status">
          Mic open while testing connection…
        </p>
      )}
      <p className="instruction">
        {probes.running
          ? `Trying other ways to connect while the main link stays up${probes.current ? ` (test ${probes.current} of ${PROBES.length})` : ''}. You can carry on with the other tests.`
          : s.role === 'host'
            ? 'These start by themselves after the clock test. They show which routes work on this network.'
            : 'The host starts these by themselves after the clock test.'}
      </p>
      {probes.records.length > 0 && (
        <dl className="kvs">
          {probes.records.map((r) => (
            <Row key={r.n} k={r.label}>
              This phone {sideText(r)}. Other phone: {sideText(r.peerView)}.
            </Row>
          ))}
        </dl>
      )}
      {probes.records.length > 0 && !probes.running && (
        <p className="summary">{probesVerdict(probes.records, [])}.</p>
      )}
      {s.stage === 'connected' && !probes.running && (
        <button type="button" className="btn" onClick={() => link.runProbes()}>
          Run connection probes again
        </button>
      )}
    </section>
  );
}

// ---- 4. Clock ----------------------------------------------------------------------------------

export function ClockCard() {
  const s = useLink();
  if (s.stage !== 'connected' && s.clock.phase === 'idle') return null;
  const { clock } = s;
  const sum = clock.summary;
  const guest = s.role === 'guest';
  const vText = { good: 'Good', ok: 'Usable', poor: 'Poor', unknown: 'Measuring' }[sum.verdict];
  return (
    <section
      className={`card${statusClass(sum.verdict === 'unknown' ? null : sum.verdict !== 'poor')}`}
    >
      <header className="card-head">
        <h2>Round trip and clock</h2>
        <span
          className={`pill pill-${sum.verdict === 'good' || sum.verdict === 'ok' ? 'pass' : sum.verdict === 'poor' ? 'fail' : 'running'}`}
        >
          {vText}
        </span>
      </header>
      <p className="instruction">
        {clock.phase === 'running'
          ? `Pinging the other phone: ${clock.sent} of ${clock.total}. Keep this page open for about 35 s.`
          : clock.phase === 'done'
            ? 'Done.'
            : 'Starts when the data channel opens.'}
      </p>
      <progress className="link-progress" max={clock.total || 1} value={clock.sent} />
      {sum.rtt && (
        <dl className="kvs">
          <Row k="Round trip min">{ms(sum.rtt.minMs, 1)}</Row>
          <Row k="median">{ms(sum.rtt.medianMs, 1)}</Row>
          <Row k="95th percentile">{ms(sum.rtt.p95Ms, 1)}</Row>
          {sum.offset && (
            <>
              <Row k={guest ? 'Clock offset (host - you)' : 'Clock offset (guest - you)'}>
                {ms(sum.offset.offsetMs, 1)} ± {ms(sum.offset.boundMs, 1)}
              </Row>
              <Row k="Good samples disagree by">{ms(sum.offset.spreadMs, 2)}</Row>
            </>
          )}
          {sum.stability && (
            <>
              <Row k="Offset moved by">
                {ms(sum.stability.rangeMs, 2)} in {(sum.stability.spanMs / 1000).toFixed(0)} s
              </Row>
              <Row k="Drift">{sum.stability.driftPpm.toFixed(0)} ppm</Row>
            </>
          )}
          {sum.audioClock && (
            <Row k="This phone's audio delay">
              {ms(sum.audioClock.outputLatencyMs, 0)} (output),{' '}
              {ms(sum.audioClock.baseLatencyMs, 0)} (base)
            </Row>
          )}
        </dl>
      )}
      {!guest && (
        <p className="instruction">
          The host is the reference clock. The joiner&apos;s page shows the offset that matters.
        </p>
      )}
    </section>
  );
}

// ---- 5. Beat -----------------------------------------------------------------------------------

export function BeatCard() {
  const s = useLink();
  if (s.stage !== 'connected') return null;
  const { beat } = s;
  const last = beat.runs.at(-1);
  const active = beat.active;
  const ready = s.role === 'host' || s.clock.ready;
  const m = last?.misalignment ?? null;
  return (
    <section className="card">
      <h2>Beat flash</h2>
      <p className="instruction">
        Put the two phones side by side, screens up.{' '}
        {s.role === 'host' ? 'Tap Start' : 'The host taps Start'}. Eight flashes at 90 beats a
        minute, about two seconds after the tap.
      </p>
      <div
        className={`beat-flash${active?.lit ? ' on' : ''}`}
        role="img"
        aria-label={active?.lit ? 'Flash' : 'Waiting for the beat'}
      >
        {active
          ? active.beat === 0
            ? 'Get ready…'
            : `Beat ${active.beat} of ${active.count}`
          : last
            ? 'Done'
            : 'Waiting'}
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={beat.beep}
          onChange={(e) => link.setBeep(e.target.checked)}
        />
        Beep on each beat
      </label>
      {s.role === 'host' && (
        <button
          type="button"
          className="btn big primary"
          disabled={!ready || active !== null}
          onClick={() => link.startBeat()}
        >
          {last ? 'Run again' : 'Start the beat'}
        </button>
      )}
      {s.role === 'guest' && !ready && <p className="instruction">Waiting for the clock sync.</p>}
      {m && (
        <p className="summary" role="status">
          Measured: this phone flashed{' '}
          {Math.abs(m.medianMs) < 0.5
            ? 'at the same time as the other'
            : `${Math.abs(m.medianMs).toFixed(0)} ms ${m.medianMs > 0 ? 'later' : 'earlier'} than the other`}{' '}
          (median of {m.paired}; worst {m.maxAbsMs.toFixed(0)} ms). One 60 Hz frame is 17 ms.
        </p>
      )}
      {last && (
        <Choice
          qkey="beatAligned"
          text="Did the flashes line up?"
          options={['together', 'slightly off', 'clearly off']}
        />
      )}
    </section>
  );
}

// ---- 6. Push to talk ---------------------------------------------------------------------------

export function TalkCard() {
  const s = useLink();
  const ref = useRef<HTMLButtonElement>(null);
  if (s.stage !== 'connected') return null;
  const { ptt } = s;
  const m = ptt.machine;
  const sent = ptt.presses.filter((p) => p.direction === 'sent');
  const lastSent = sent.at(-1);
  const talking = m.held ? `${s.name || 'You'}` : ptt.remoteTalking;
  const release = (): void => link.pressUp();
  return (
    <section className="card">
      <h2>Push to talk</h2>
      <p className="instruction">
        Hold the button and speak. Your voice is sent only while you hold, and you cannot hear the
        other phone while you talk. Try each mic mode a few times.
      </p>
      <fieldset className="question">
        <legend>Microphone mode</legend>
        <div className="choices">
          {(
            [
              ['open-on-press', 'Open on press'],
              ['keep-open', 'Keep open'],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              className={`btn choice${m.strategy === v ? ' chosen' : ''}`}
              aria-pressed={m.strategy === v}
              disabled={m.held}
              onClick={() => link.setStrategy(v)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="instruction">
          {m.strategy === 'open-on-press'
            ? 'Mic opens when you press and stops when you let go (the game plan).'
            : 'Mic stays open between presses; only its sound is switched on and off.'}
        </p>
      </fieldset>
      <label className="check">
        <input
          type="checkbox"
          checked={ptt.processing}
          disabled={m.held}
          onChange={(e) => link.setProcessing(e.target.checked)}
        />
        Voice processing (echo cancel, noise, gain)
      </label>
      {ptt.needsSoundTap && (
        <button type="button" className="btn primary" onClick={() => void link.enableSound()}>
          Tap to turn on sound
        </button>
      )}
      <button
        ref={ref}
        type="button"
        className={`ptt-btn${m.held ? ' on' : ''}`}
        aria-pressed={m.held}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          link.pressDown(e.nativeEvent.timeStamp);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={(e) => {
          if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
            e.preventDefault();
            link.pressDown(e.nativeEvent.timeStamp);
          }
        }}
        onKeyUp={(e) => {
          if (e.key === ' ' || e.key === 'Enter') release();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {m.held ? (m.sending ? 'Talking…' : 'Opening mic…') : 'Hold to talk'}
      </button>
      <p className={`talking${talking ? ' on' : ''}`} role="status">
        {talking ? `🎙 ${talking} is talking` : 'Nobody is talking'}
        {m.muteIncoming ? ' (you are muted to them)' : ''}
      </p>
      {m.error && (
        <p className="summary link-error" role="alert">
          Mic problem: {m.error}
        </p>
      )}
      <dl className="kvs">
        <Row k="Incoming level">
          {ptt.incomingDb === null ? 'no audio stream yet' : `${ptt.incomingDb} dBFS`}
        </Row>
        {lastSent && (
          <>
            <Row k="Last press: mic ready after">{ms(lastSent.micReadyMs, 0)}</Row>
            <Row k="Far side heard it after">
              {lastSent.heardAfterMs === undefined
                ? 'waiting…'
                : lastSent.heardAfterMs === null
                  ? (lastSent.heardNote ?? 'never heard')
                  : ms(lastSent.heardAfterMs, 0)}
            </Row>
          </>
        )}
        <Row k="Presses">{sent.length}</Row>
      </dl>
      <Choice
        qkey="pttClear"
        text="Could you hear the other phone clearly?"
        options={['clearly', 'with glitches', 'not at all']}
      />
      <Choice
        qkey="pttQuiet"
        text="Was the other phone's voice quiet (as if from the earpiece)?"
        options={['normal volume', 'quiet', 'very quiet']}
      />
      <Choice
        qkey="pttQuietAfter"
        text="After you let go, did other sounds (the beep) return to normal volume?"
        options={['yes', 'no', "didn't try"]}
      />
    </section>
  );
}

// ---- 7. Lifecycle ------------------------------------------------------------------------------

export function ReturnCard() {
  const s = useLink();
  if (s.stage === 'idle') return null;
  const { life } = s;
  return (
    <section className="card">
      <h2>Leaving the page</h2>
      <p className="instruction">
        Optional: switch to another app or lock the screen for 10 to 30 seconds, then come back.
        This page checks whether the connection survived. The mic is released when the page is
        hidden.
      </p>
      <dl className="kvs">
        <Row k="Times hidden">{life.hiddenCount}</Row>
        <Row k="Visible now">{life.visible ? 'yes' : 'no'}</Row>
        {life.lastReturn && (
          <>
            <Row k="Away for">{(life.lastReturn.awayMs / 1000).toFixed(1)} s</Row>
            {life.lastReturn.offsetShiftMs !== undefined &&
              life.lastReturn.offsetShiftMs !== null && (
                <Row k="Clock moved by">{ms(life.lastReturn.offsetShiftMs, 1)}</Row>
              )}
            <Row k="On return">
              {life.lastReturn.note}
              {life.lastReturn.rttMs !== null ? ` Round trip ${ms(life.lastReturn.rttMs, 0)}.` : ''}
            </Row>
          </>
        )}
      </dl>
      {life.lastReturn && !life.lastReturn.alive && (
        <button type="button" className="btn primary" onClick={() => link.reconnect()}>
          Reconnect
        </button>
      )}
      {s.stage === 'connected' && (
        <button type="button" className="link" onClick={() => link.reconnect()}>
          Force a reconnect
        </button>
      )}
    </section>
  );
}

// ---- 8. Report ---------------------------------------------------------------------------------

export function LinkReportCard() {
  const s: LinkState = useLink();
  const [msg, setMsg] = useState('');
  const [manual, setManual] = useState<string | null>(null);
  const [summary, setSummary] = useState<string[]>([]);
  if (s.stage === 'idle') return null;
  const make = async (): Promise<string> => {
    const r = await link.buildReport();
    setSummary(digest(r));
    return linkReportToJson(r);
  };
  return (
    <section className="card report">
      <h2>Send your report</h2>
      <p className="instruction">
        Each phone makes its own report. Both of you send yours, along with which networks you were
        on.
      </p>
      <div className="report-buttons">
        <button
          type="button"
          className="btn primary"
          onClick={() =>
            void make().then((text) =>
              copyText(text).then((ok) => {
                setMsg(
                  ok ? 'Copied. Paste it into a message.' : 'Copy failed. Select the text below.',
                );
                setManual(ok ? null : text);
              }),
            )
          }
        >
          Copy report
        </button>
        {canShareText() && (
          <button
            type="button"
            className="btn"
            onClick={() =>
              void make().then((text) =>
                shareText('Two Beat link report', text).then((ok) =>
                  setMsg(ok ? 'Shared.' : 'Share was cancelled.'),
                ),
              )
            }
          >
            Share report
          </button>
        )}
        <button
          type="button"
          className="btn"
          onClick={() => void make().then((text) => downloadText(text, 'link-report.json'))}
        >
          Download link-report.json
        </button>
      </div>
      {s.role === 'host' && (
        <PeerReportControls make={make} setMsg={setMsg} setManual={setManual} />
      )}
      {s.role === 'guest' && s.peerReport.sentAt !== null && (
        <p className="summary">
          Report sent to the host at {new Date(s.peerReport.sentAt).toLocaleTimeString()}.
        </p>
      )}
      {msg && (
        <p className="summary" role="status">
          {msg}
        </p>
      )}
      {summary.length > 0 && (
        <ul className="link-digest">
          {summary.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      {manual && (
        <textarea
          className="mono"
          readOnly
          rows={8}
          value={manual}
          onFocus={(e) => e.target.select()}
        />
      )}
      <p className="build">
        Build {__COMMIT__} · {__BUILD_TIME__}
      </p>
    </section>
  );
}

/** Host only: pull the guest's report over the data channel, then copy or share both together. */
function PeerReportControls({
  make,
  setMsg,
  setManual,
}: {
  make: () => Promise<string>;
  setMsg: (m: string) => void;
  setManual: (t: string | null) => void;
}) {
  const s: LinkState = useLink();
  const pr = s.peerReport;
  const connected = s.stage === 'connected';
  const both = async (): Promise<string> =>
    combineReports(JSON.parse(await make()), pr.text ? JSON.parse(pr.text) : null);
  const copy = (getText: () => Promise<string>, what: string): void =>
    void getText().then((text) =>
      copyText(text).then((ok) => {
        setMsg(
          ok ? `Copied ${what}. Paste it into a message.` : 'Copy failed. Select the text below.',
        );
        setManual(ok ? null : text);
      }),
    );
  return (
    <div className="peer-report">
      <div className="report-buttons">
        <button
          type="button"
          className="btn primary"
          disabled={!connected || pr.status === 'waiting'}
          onClick={() => link.requestPeerReport()}
        >
          {pr.status === 'received' ? "Refresh guest's report" : "Get guest's report"}
        </button>
        {pr.status === 'received' && (
          <>
            <button type="button" className="btn" onClick={() => copy(both, 'both reports')}>
              Copy both reports
            </button>
            {canShareText() && (
              <button
                type="button"
                className="btn"
                onClick={() =>
                  void both().then((text) =>
                    shareText('Two Beat link reports (both phones)', text).then((ok) =>
                      setMsg(ok ? 'Shared.' : 'Share was cancelled.'),
                    ),
                  )
                }
              >
                Share both reports
              </button>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => void both().then((text) => downloadText(text, 'link-reports.json'))}
            >
              Download link-reports.json
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => copy(() => Promise.resolve(pr.text ?? ''), "the guest's report")}
            >
              Copy guest only
            </button>
          </>
        )}
      </div>
      <p className="summary" role="status">
        {pr.status === 'idle' && "The guest's report can be fetched over the connection."}
        {pr.status === 'waiting' && "Waiting for the guest's report..."}
        {pr.status === 'received' &&
          `Guest's report received at ${new Date(pr.at ?? 0).toLocaleTimeString()}.`}
        {pr.status === 'failed' && `Could not get the guest's report: ${pr.error ?? 'failed'}.`}
      </p>
    </div>
  );
}
