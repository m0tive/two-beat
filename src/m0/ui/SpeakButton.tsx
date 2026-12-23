import { useEffect, useRef, useState } from 'react';
import { useNoTouchGestures } from '../../ui/useNoTouchGestures.ts';

/**
 * Hold-to-speak. Pointer events with capture (pointercancel counts as release), plus Space on
 * desktop. Reports raw event timestamps (performance.now() ms); the parent maps them to audio time.
 */
export function SpeakButton({
  onPress,
  onRelease,
  keyboardEnabled,
  className = 'm0-speak',
  label = 'Hold to speak',
}: {
  onPress: (perfMs: number) => void;
  onRelease: (perfMs: number) => void;
  keyboardEnabled: boolean;
  /** The game dresses the same button differently. */
  className?: string;
  label?: string;
}) {
  const [pressed, setPressed] = useState(false);
  const downRef = useRef(false);
  const pointerId = useRef<number | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  // iOS cancels the press when a second finger swishes elsewhere; see useNoTouchGestures.
  useNoTouchGestures(button);
  const cbs = useRef({ onPress, onRelease });
  useEffect(() => {
    cbs.current = { onPress, onRelease };
  });

  const press = (t: number) => {
    if (downRef.current) return;
    downRef.current = true;
    setPressed(true);
    cbs.current.onPress(t);
  };
  const release = (t: number) => {
    if (!downRef.current) return;
    downRef.current = false;
    pointerId.current = null;
    setPressed(false);
    cbs.current.onRelease(t);
  };

  // Unmounting while pressed (the results panel replaces the controls) sends no pointerup: release.
  useEffect(
    () => () => {
      if (downRef.current) {
        downRef.current = false;
        cbs.current.onRelease(performance.now());
      }
    },
    [],
  );

  useEffect(() => {
    const isSpace = (e: KeyboardEvent) => e.code === 'Space' || e.key === ' ';
    const down = (e: KeyboardEvent) => {
      if (!keyboardEnabled || !isSpace(e)) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      if (!e.repeat) press(e.timeStamp);
    };
    const up = (e: KeyboardEvent) => {
      if (!isSpace(e)) return;
      e.preventDefault();
      release(e.timeStamp);
    };
    const away = () => release(performance.now());
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', away);
    document.addEventListener('visibilitychange', away);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', away);
      document.removeEventListener('visibilitychange', away);
    };
  }, [keyboardEnabled]);

  return (
    <button
      ref={button}
      type="button"
      className={`${className}${pressed ? ' on' : ''}`}
      aria-pressed={pressed}
      onPointerDown={(e) => {
        e.preventDefault();
        if (pointerId.current !== null) return;
        pointerId.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        press(e.timeStamp);
      }}
      onPointerUp={(e) => {
        if (e.pointerId === pointerId.current) release(e.timeStamp);
      }}
      onPointerCancel={(e) => {
        if (e.pointerId === pointerId.current) release(e.timeStamp);
      }}
      onLostPointerCapture={(e) => {
        if (e.pointerId === pointerId.current) release(e.timeStamp);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {pressed ? 'Speaking…' : label}
    </button>
  );
}
