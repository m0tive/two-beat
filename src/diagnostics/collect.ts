// Plain data collectors for the automatic tests. No React in here.

type Loose = Record<string, unknown>;

export function collectDeviceInfo(): Loose {
  const nav = navigator as Navigator & {
    userAgentData?: {
      brands?: unknown;
      mobile?: boolean;
      platform?: string;
    };
    standalone?: boolean;
    audioSession?: unknown;
    wakeLock?: unknown;
  };
  const w = window as unknown as Loose;
  return {
    userAgent: nav.userAgent,
    userAgentData: nav.userAgentData
      ? {
          brands: nav.userAgentData.brands,
          mobile: nav.userAgentData.mobile,
          platform: nav.userAgentData.platform,
        }
      : null,
    platform: nav.platform,
    language: nav.language,
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: (nav as unknown as Loose)['deviceMemory'] ?? null,
    screen: {
      width: screen.width,
      height: screen.height,
      availWidth: screen.availWidth,
      availHeight: screen.availHeight,
    },
    devicePixelRatio: window.devicePixelRatio,
    viewport: { innerWidth: window.innerWidth, innerHeight: window.innerHeight },
    orientation: screen.orientation?.type ?? null,
    isSecureContext: window.isSecureContext,
    standalone: window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
    support: {
      audioContext: 'AudioContext' in w || 'webkitAudioContext' in w,
      audioWorklet: typeof AudioWorkletNode !== 'undefined',
      getUserMedia: !!navigator.mediaDevices?.getUserMedia,
      mediaRecorder: typeof MediaRecorder !== 'undefined',
      wakeLock: 'wakeLock' in navigator,
      speechSynthesis: 'speechSynthesis' in window,
      vibrate: 'vibrate' in navigator,
      webShare: typeof navigator.share === 'function',
      webShareFiles: typeof navigator.canShare === 'function',
      getOutputTimestamp:
        typeof AudioContext !== 'undefined' && 'getOutputTimestamp' in AudioContext.prototype,
      audioSession: 'audioSession' in navigator,
      pointerEvents: 'PointerEvent' in window,
      visualViewport: 'visualViewport' in window,
    },
  };
}

export function readSafeAreaInsets(): { top: number; right: number; bottom: number; left: number } {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;top:0;left:0;' +
    'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const px = (v: string) => Math.round(parseFloat(v) || 0);
  const out = {
    top: px(cs.paddingTop),
    right: px(cs.paddingRight),
    bottom: px(cs.paddingBottom),
    left: px(cs.paddingLeft),
  };
  probe.remove();
  return out;
}

function unitHeight(unit: string): number | null {
  const probe = document.createElement('div');
  probe.style.cssText = `position:fixed;visibility:hidden;pointer-events:none;top:0;left:0;width:1px;height:100${unit}`;
  document.body.appendChild(probe);
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  return h > 0 ? Math.round(h) : null;
}

export function collectLayout() {
  const vv = window.visualViewport;
  return {
    safeArea: readSafeAreaInsets(),
    visualViewport: vv
      ? {
          width: Math.round(vv.width),
          height: Math.round(vv.height),
          scale: vv.scale,
          offsetTop: Math.round(vv.offsetTop),
          offsetLeft: Math.round(vv.offsetLeft),
        }
      : null,
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    clientHeight: document.documentElement.clientHeight,
    heights: {
      vh: unitHeight('vh'),
      dvh: unitHeight('dvh'),
      svh: unitHeight('svh'),
      lvh: unitHeight('lvh'),
    },
    orientation: screen.orientation?.type ?? null,
  };
}

export const RECORDER_TYPES = [
  'audio/webm;codecs=opus',
  'audio/mp4',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/ogg;codecs=opus',
  'video/webm;codecs=vp8,opus',
  'video/mp4',
];

export interface VoiceInfo {
  name: string;
  lang: string;
  localService: boolean;
}

export async function collectVoices(timeoutMs = 2000): Promise<VoiceInfo[] | null> {
  if (!('speechSynthesis' in window)) return null;
  const synth = window.speechSynthesis;
  const read = () =>
    synth.getVoices().map((v) => ({ name: v.name, lang: v.lang, localService: v.localService }));
  const now = read();
  if (now.length > 0) return now;
  await new Promise<void>((resolve) => {
    const done = () => {
      synth.removeEventListener('voiceschanged', done);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    synth.addEventListener('voiceschanged', done);
  });
  return read();
}

export async function collectCapabilities() {
  const recorder: Record<string, boolean> | null =
    typeof MediaRecorder === 'undefined'
      ? null
      : Object.fromEntries(RECORDER_TYPES.map((t) => [t, MediaRecorder.isTypeSupported(t)]));
  const voices = await collectVoices();
  return { mediaRecorder: recorder, voices };
}
