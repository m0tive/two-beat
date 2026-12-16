import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import BuildTag from '../BuildTag.tsx';
import type { AudioEngine } from '../audio/api.ts';
import { MicResumePrompt } from '../diagnostics/MicResumePrompt.tsx';
import { browserName } from '../diagnostics/util.ts';
import type { Calibration } from '../m0/types.ts';
import { RehearsalScreen } from '../m0/ui/RehearsalScreen.tsx';
import { loadCalibration, saveCalibration } from '../m0/ui/settings.ts';
import { CalibrationStep, QuietStep, StartStep } from '../m0/ui/SetupSteps.tsx';

type Step =
  | { name: 'start' }
  | { name: 'quiet'; engine: AudioEngine; recalibrate: boolean }
  | { name: 'calibrate'; engine: AudioEngine; floorDb: number }
  | { name: 'play'; engine: AudioEngine; floorDb: number; calibration: Calibration };

export default function Rehearsal() {
  const [step, setStep] = useState<Step>({ name: 'start' });
  const browser = browserName(navigator.userAgent);
  const stepEngine = step.name === 'start' ? null : step.engine;
  // Bumped each time the mic comes back after being released, so a setup step that was cut short
  // (noise floor, clap test) starts over instead of waiting on a dead mic.
  const [resumes, setResumes] = useState(0);
  useEffect(() => {
    if (!stepEngine) return;
    let paused = false;
    return stepEngine.onStateChange((st) => {
      if (st === 'released') paused = true;
      else if (paused && (st === 'live' || st === 'off')) {
        paused = false;
        setResumes((n) => n + 1);
      }
    });
  }, [stepEngine]);

  if (step.name === 'play') {
    return (
      <>
        <title>Two Beat: rehearsal</title>
        <RehearsalScreen
          engine={step.engine}
          calibration={step.calibration}
          floorDb={step.floorDb}
          onRecalibrate={() =>
            setStep({ name: 'calibrate', engine: step.engine, floorDb: step.floorDb })
          }
        />
      </>
    );
  }

  return (
    <main className="page">
      <title>Two Beat: rehearsal</title>
      <nav className="crumbs">
        <Link to="/">← Two Beat</Link>
      </nav>
      <header className="masthead">
        <h1>Two Beat: rehearsal</h1>
        <p>Prototype M0: read the line in time with the words.</p>
      </header>
      <BuildTag />
      {step.name === 'start' && (
        <StartStep onStarted={(engine) => setStep({ name: 'quiet', engine, recalibrate: false })} />
      )}
      {step.name === 'quiet' && (
        <QuietStep
          key={resumes}
          engine={step.engine}
          onDone={(floorDb) => {
            const stored = loadCalibration(browser);
            setStep(
              stored
                ? {
                    name: 'play',
                    engine: step.engine,
                    floorDb,
                    calibration: { ...stored, floorDb },
                  }
                : { name: 'calibrate', engine: step.engine, floorDb },
            );
          }}
        />
      )}
      {step.name === 'calibrate' && (
        <CalibrationStep
          key={resumes}
          engine={step.engine}
          floorDb={step.floorDb}
          browser={browser}
          onDone={(calibration) => {
            saveCalibration(calibration);
            setStep({
              name: 'play',
              engine: step.engine,
              floorDb: step.floorDb,
              calibration,
            });
          }}
        />
      )}
      {step.name === 'quiet' && <MicResumePrompt engine={step.engine} actionLabel="Continue" />}
      {step.name === 'calibrate' && (
        // The calibration buttons open the mic themselves, so continuing just clears the pause.
        <MicResumePrompt
          engine={step.engine}
          actionLabel="Continue"
          onResume={() => step.engine.stop()}
        />
      )}
    </main>
  );
}
