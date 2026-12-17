import { useEffect, useRef, useState } from 'react';
import { Activity, CheckCircle2, Mic, RefreshCw, Square, XCircle } from 'lucide-react';
import {
  acquireAndVerifyMicrophoneStream,
  getMicDiagnosticsSnapshot,
  isSpeechRecognitionSupported,
  releaseMediaStream,
  sampleAudioStreamActivity,
  startVoiceListener,
  subscribeMicDiagnostics,
  type MicrophoneDiagnosticSnapshot,
} from '../../lib/speech';
import type { GeminiHealthStatus } from '../../types';

export interface MicrophoneDiagnosticPanelProps {
  geminiHealth: GeminiHealthStatus | null;
  lastRequestResult: string | null;
  language?: string;
  onRefreshGemini?: () => void;
  onBeforeAudioCapture?: () => void;
  onAfterAudioCapture?: () => void;
}

type TestPhase = 'idle' | 'requesting_stream' | 'measuring_audio' | 'listening_speech' | 'passed' | 'failed';

export function isDevDiagnosticsAvailable(): boolean {
  if (import.meta.env.DEV) return true;
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('naviguide_dev_diagnostics') === '1') {
      return true;
    }
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('devMic') === '1') return true;
    }
  } catch {
    // ignore storage/search errors
  }
  return false;
}

export function MicrophoneDiagnosticPanel({
  geminiHealth,
  lastRequestResult,
  language = 'en-US',
  onRefreshGemini,
  onBeforeAudioCapture,
  onAfterAudioCapture,
}: MicrophoneDiagnosticPanelProps) {
  const [diag, setDiag] = useState<MicrophoneDiagnosticSnapshot>(() => getMicDiagnosticsSnapshot());
  const [phase, setPhase] = useState<TestPhase>('idle');
  const [instruction, setInstruction] = useState<string>(
    'Click "Test Microphone" to verify real browser audio capture and speech recognition.'
  );
  const [capturedTranscript, setCapturedTranscript] = useState<string>('');
  const [peakRms, setPeakRms] = useState<number>(0);
  const [liveRms, setLiveRms] = useState<number>(0);
  const [trackVerified, setTrackVerified] = useState<boolean>(false);
  const [testError, setTestError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const stopLevelSamplerRef = useRef<(() => void) | null>(null);
  const stopSpeechTestRef = useRef<(() => void) | null>(null);
  const phaseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const unsubscribe = subscribeMicDiagnostics((snap) => {
      if (mountedRef.current) {
        setDiag(snap);
      }
    });
    return () => {
      mountedRef.current = false;
      unsubscribe();
      if (phaseTimerRef.current !== null) {
        window.clearTimeout(phaseTimerRef.current);
        phaseTimerRef.current = null;
      }
      stopSpeechTestRef.current?.();
      stopSpeechTestRef.current = null;
      stopLevelSamplerRef.current?.();
      stopLevelSamplerRef.current = null;
      if (activeStreamRef.current) {
        releaseMediaStream(activeStreamRef.current);
        activeStreamRef.current = null;
      }
    };
  }, []);

  const cleanupCaptureResources = () => {
    if (phaseTimerRef.current !== null) {
      window.clearTimeout(phaseTimerRef.current);
      phaseTimerRef.current = null;
    }
    stopSpeechTestRef.current?.();
    stopSpeechTestRef.current = null;
    stopLevelSamplerRef.current?.();
    stopLevelSamplerRef.current = null;
    if (activeStreamRef.current) {
      releaseMediaStream(activeStreamRef.current);
      activeStreamRef.current = null;
    }
  };

  const stopTest = () => {
    cleanupCaptureResources();
    if (!mountedRef.current) return;
    setPhase('idle');
    setInstruction('Microphone test stopped by developer.');
    onAfterAudioCapture?.();
  };

  const runMicrophoneTest = async () => {
    cleanupCaptureResources();
    onBeforeAudioCapture?.();

    setPhase('requesting_stream');
    setTestError(null);
    setCapturedTranscript('');
    setPeakRms(0);
    setLiveRms(0);
    setTrackVerified(false);
    setInstruction('1/3 Requesting microphone permission via getUserMedia()...');

    const streamRes = await acquireAndVerifyMicrophoneStream();
    if (!mountedRef.current) {
      if (streamRes.stream) releaseMediaStream(streamRes.stream);
      return;
    }

    if (!streamRes.ok || !streamRes.stream) {
      const msg = streamRes.error ?? 'Could not open an active audio stream.';
      setPhase('failed');
      setTestError(msg);
      setInstruction(`Failed: ${msg}`);
      onAfterAudioCapture?.();
      return;
    }

    activeStreamRef.current = streamRes.stream;
    setTrackVerified(true);
    setPhase('measuring_audio');
    setInstruction(
      `2/3 Audio track LIVE (${streamRes.trackLabel ?? 'Default Mic'}). Verifying input signal...`
    );

    let maxObservedRms = 0;
    const stopSampler = sampleAudioStreamActivity(streamRes.stream, (rms, peak) => {
      if (!mountedRef.current) return;
      maxObservedRms = Math.max(maxObservedRms, peak);
      setLiveRms(rms);
      setPeakRms(maxObservedRms);
    });
    stopLevelSamplerRef.current = stopSampler;

    // Sample audio level briefly (~650ms) then release raw stream before opening SpeechRecognition
    await new Promise<void>((resolve) => {
      phaseTimerRef.current = window.setTimeout(() => {
        phaseTimerRef.current = null;
        resolve();
      }, 650);
    });

    if (!mountedRef.current) return;

    stopLevelSamplerRef.current?.();
    stopLevelSamplerRef.current = null;
    if (activeStreamRef.current) {
      releaseMediaStream(activeStreamRef.current);
      activeStreamRef.current = null;
    }

    if (!isSpeechRecognitionSupported()) {
      const msg =
        'Audio track opened live, but Web SpeechRecognition API is unavailable in this browser so speech-to-text cannot be verified here.';
      setPhase('failed');
      setTestError(msg);
      setInstruction(msg);
      onAfterAudioCapture?.();
      return;
    }

    setPhase('listening_speech');
    setInstruction('3/3 Speak a short sentence now (e.g. "Open navigation")...');

    let settled = false;
    const stopRec = startVoiceListener({
      lang: language,
      onInterim: (partial) => {
        if (!mountedRef.current) return;
        setCapturedTranscript(partial);
      },
      onResult: (finalText) => {
        if (!mountedRef.current) return;
        settled = true;
        setCapturedTranscript(finalText);
        setPhase('passed');
        setTestError(null);
        setInstruction(`PASSED: Audio track verified & recognized "${finalText}".`);
        onAfterAudioCapture?.();
      },
      onNoSpeech: () => {
        if (!mountedRef.current || settled) return;
        settled = true;
        const msg =
          maxObservedRms < 0.002
            ? 'No speech recognized and no audio signal reached the microphone (input silent or muted).'
            : 'Audio signal detected, but no speech transcript was recognized. Speak clearly and retry.';
        setPhase('failed');
        setTestError(msg);
        setInstruction(`FAILED: ${msg}`);
        onAfterAudioCapture?.();
      },
      onError: (msg) => {
        if (!mountedRef.current || settled) return;
        settled = true;
        setPhase('failed');
        setTestError(msg);
        setInstruction(`FAILED: ${msg}`);
        onAfterAudioCapture?.();
      },
      onEnd: () => {
        if (!mountedRef.current) return;
        stopSpeechTestRef.current = null;
      },
    });

    if (!stopRec) {
      const msg = 'Audio stream worked, but SpeechRecognition session failed to start.';
      setPhase('failed');
      setTestError(msg);
      setInstruction(`FAILED: ${msg}`);
      onAfterAudioCapture?.();
      return;
    }

    stopSpeechTestRef.current = stopRec;
  };

  const running =
    phase === 'requesting_stream' || phase === 'measuring_audio' || phase === 'listening_speech';
  const meterPct = Math.min(100, Math.round(Math.max(liveRms, peakRms) * 250));

  return (
    <section
      aria-label="Developer Microphone Diagnostic Panel"
      data-testid="mic-diagnostic-panel"
      className="mx-3 mb-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/90 p-3 text-[11px] text-slate-900 dark:text-slate-100 space-y-2 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-extrabold uppercase tracking-wide text-slate-700 dark:text-slate-200">
          <Activity className="h-3.5 w-3.5 text-[#1D4ED8]" aria-hidden="true" />
          <span>Dev Mic Diagnostics</span>
        </div>
        <div className="flex items-center gap-1.5">
          {onRefreshGemini && (
            <button
              type="button"
              onClick={onRefreshGemini}
              title="Re-check Gemini health"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1 font-semibold hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Gemini
            </button>
          )}
          {running ? (
            <button
              type="button"
              onClick={stopTest}
              className="inline-flex items-center gap-1 rounded-lg bg-red-600 text-white px-2.5 py-1 font-bold hover:bg-red-700 cursor-pointer"
            >
              <Square className="h-3 w-3" aria-hidden="true" />
              Stop Test
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void runMicrophoneTest()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#1D4ED8] text-white px-2.5 py-1 font-bold hover:bg-[#1E40AF] cursor-pointer"
            >
              <Mic className="h-3 w-3" aria-hidden="true" />
              Test Microphone
            </button>
          )}
        </div>
      </div>

      {/* Technical telemetry grid */}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/70 p-2 font-mono text-[10px]">
        <div>
          <dt className="text-slate-500">Browser Mic API</dt>
          <dd className="font-bold">
            {diag.browserMicSupported ? 'Supported' : 'Unavailable'} (
            {diag.secureContext ? 'Secure' : 'Insecure'})
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Permission</dt>
          <dd className="font-bold uppercase">{diag.permissionStatus}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Audio Stream</dt>
          <dd className="font-bold uppercase">{diag.audioStreamStatus}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Audio Track</dt>
          <dd className="font-bold truncate" title={diag.audioTrackLabel ?? 'none'}>
            {diag.audioTrackState.toUpperCase()}
            {diag.audioTrackLabel ? ` (${diag.audioTrackLabel})` : ''}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">SpeechRecognition</dt>
          <dd className="font-bold">
            {diag.speechRecognitionSupported ? 'Available' : 'Unsupported'}
          </dd>
        </div>
        <div>
          <dt className="text-slate-500">Recognition Session</dt>
          <dd className="font-bold uppercase">{diag.recognitionSessionStatus}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-slate-500">Gemini Status</dt>
          <dd className="font-bold">
            {geminiHealth ? `${geminiHealth.status} (${geminiHealth.model})` : 'Checking...'}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-slate-500">Last Transcript</dt>
          <dd className="font-semibold break-words">
            {capturedTranscript || diag.lastTranscript || '—'}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-slate-500">Last Request Result</dt>
          <dd className="font-semibold break-words">{lastRequestResult || '—'}</dd>
        </div>
        {(testError || diag.lastError) && (
          <div className="col-span-2 text-red-700 dark:text-red-300">
            <dt className="font-bold">Last Error</dt>
            <dd className="break-words">{testError || diag.lastError}</dd>
          </div>
        )}
      </dl>

      {/* Self-test status & RMS signal bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
          <span className="flex items-center gap-1">
            {phase === 'passed' && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />}
            {phase === 'failed' && <XCircle className="h-3.5 w-3.5 text-red-600" />}
            <span>
              {phase === 'passed'
                ? 'SELF-TEST PASSED'
                : phase === 'failed'
                  ? 'SELF-TEST FAILED'
                  : running
                    ? 'TESTING...'
                    : 'READY'}
            </span>
          </span>
          <span>
            Track Verified: {trackVerified ? 'YES' : 'NO'} • Peak Signal: {meterPct}%
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-150"
            style={{ width: `${meterPct}%` }}
          />
        </div>
        <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300" role="status">
          {instruction}
        </p>
      </div>
    </section>
  );
}
