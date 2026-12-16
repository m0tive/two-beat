import { useEffect, useState } from 'react';
import { reportStore } from '../report/store.ts';
import { collectCapabilities, collectDeviceInfo, collectLayout } from './collect.ts';
import { Card, Question, RunButton } from './ui.tsx';

export function DeviceInfoCard() {
  const run = () => {
    const info = collectDeviceInfo();
    const support = info['support'] as Record<string, boolean>;
    const missing = Object.entries(support)
      .filter(([, v]) => !v)
      .map(([k]) => k);
    reportStore.update('device-info', {
      status: info['isSecureContext'] && !missing.includes('audioWorklet') ? 'pass' : 'warn',
      summary: `${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}x. ${
        missing.length ? `Not supported: ${missing.join(', ')}.` : 'All features supported.'
      }`,
      data: info,
    });
    return Promise.resolve();
  };
  useEffect(() => {
    void run();
  }, []);
  return (
    <Card
      id="device-info"
      n={1}
      title="About your phone"
      instruction="This one runs by itself. Nothing to do."
      skippable={false}
    >
      <RunButton id="device-info" label="Check again" onRun={run} />
    </Card>
  );
}

export function LayoutCard() {
  return (
    <Card
      id="layout"
      n={15}
      title="Screen edges"
      instruction="Look at the top and bottom of this page while the test runs."
    >
      <RunButton
        id="layout"
        onRun={() => {
          const data = collectLayout();
          const sa = data.safeArea;
          reportStore.update('layout', {
            status: 'warn',
            summary: `Safe area T${sa.top} R${sa.right} B${sa.bottom} L${sa.left}px. Viewport ${data.innerWidth}x${data.innerHeight}, dvh ${data.heights.dvh ?? 'n/a'}.`,
            data,
          });
          return Promise.resolve();
        }}
      />
      <Question
        id="layout"
        qkey="cutOff"
        text="Is anything cut off or hidden behind the notch or bars?"
        options={['Yes', 'No']}
        judge={(a) =>
          a['cutOff'] === 'Yes'
            ? { status: 'warn' }
            : a['cutOff'] === 'No'
              ? { status: 'pass' }
              : null
        }
      />
    </Card>
  );
}

export function CapabilitiesCard() {
  const run = async () => {
    const data = await collectCapabilities();
    const rec = data.mediaRecorder
      ? Object.entries(data.mediaRecorder)
          .filter(([, v]) => v)
          .map(([k]) => k)
      : [];
    reportStore.update('capabilities', {
      status: 'pass',
      summary: `Recorder formats: ${rec.length ? rec.join(', ') : 'none'}. Voices: ${data.voices?.length ?? 'n/a'}.`,
      data,
    });
  };
  useEffect(() => {
    void (async () => {
      reportStore.update('capabilities', { status: 'running', summary: '' });
      await run();
    })();
  }, []);
  return (
    <Card
      id="capabilities"
      n={18}
      title="Recording and voices"
      instruction="This one runs by itself. It may take a couple of seconds."
      skippable={false}
    >
      <RunButton id="capabilities" label="Check again" onRun={run} />
    </Card>
  );
}

export function NotesCard() {
  const [model, setModel] = useState('');
  const [notes, setNotes] = useState('');
  const save = (m: string, n: string) => {
    reportStore.update('notes', {
      status: m.trim() ? 'pass' : 'idle',
      summary: m.trim() ? `Phone: ${m.trim()}` : '',
      data: { phoneModel: m, notes: n },
    });
  };
  return (
    <Card
      id="notes"
      n={19}
      title="Your notes"
      instruction="Tell us your phone model (we can't always tell from the browser) and anything odd."
      skippable={false}
    >
      <label className="field">
        Phone model
        <input
          type="text"
          value={model}
          placeholder="e.g. Pixel 8, iPhone 13"
          autoComplete="off"
          onChange={(e) => {
            setModel(e.target.value);
            save(e.target.value, notes);
          }}
        />
      </label>
      <label className="field">
        Anything else you noticed?
        <textarea
          rows={4}
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            save(model, e.target.value);
          }}
        />
      </label>
    </Card>
  );
}
