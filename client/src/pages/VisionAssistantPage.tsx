import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Scan,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card, EmptyState } from '../components/ui/Primitives';
import { useAccessibility, useAccessibilityConfig } from '../contexts/AccessibilityContext';
import { api } from '../lib/api';
import {
  detectWithCocoSsd,
  generateSimulatedDemoDetections,
  loadCocoSsdDetector,
  scanSpecializedGroundHazards,
  type DetectedObstacle,
  type VisionModelStatus,
} from '../lib/visionAdapter';
import {
  buildPersonalizedAlert,
  type PersonalizedAlert,
} from '../lib/alertEngine';
import { speakText } from '../lib/speech';

export function VisionAssistantPage() {
  const [searchParams] = useSearchParams();
  const { preferences, resolvedExperience, pushVisualAlert, announce } = useAccessibility();
  const config = useAccessibilityConfig();
  const queryClient = useQueryClient();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const lastSpokenRef = useRef<{ msg: string; ts: number }>({ msg: '', ts: 0 });

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [voiceAlerts, setVoiceAlerts] = useState(config.spokenAlerts !== 'disabled');
  const [specializedScan, setSpecializedScan] = useState(true);
  const [continuousScan, setContinuousScan] = useState(false);
  const [latestAlert, setLatestAlert] = useState<PersonalizedAlert | null>(null);
  const [modelStatus, setModelStatus] = useState<VisionModelStatus>({
    state: 'IDLE',
    message: 'AI model loads when camera starts.',
  });
  const [detectorModel, setDetectorModel] = useState<Awaited<
    ReturnType<typeof loadCocoSsdDetector>
  >['model']>(null);
  const [detections, setDetections] = useState<DetectedObstacle[]>([]);
  const [capturedSnapshot, setCapturedSnapshot] = useState<string | null>(null);

  const historyQuery = useQuery({
    queryKey: ['detections'],
    queryFn: () => api.detections.list(),
  });

  useEffect(() => {
    if (searchParams.get('autostart') === '1') {
      void startCamera();
    }
    return () => {
      stopCamera();
    };
  }, []);

  function drawOverlay(items: DetectedObstacle[], width: number, height: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, width, height);
    for (const det of items) {
      const [x, y, w, h] = det.bbox;
      const isSimulated = det.source === 'SIMULATED_DEMO';
      ctx.strokeStyle = isSimulated ? '#F59E0B' : '#3B82F6';
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, w, h);

      const labelText = `${det.label} (${Math.round(det.confidence * 100)}%) • ${det.position}`;
      ctx.font = 'bold 14px Inter, sans-serif';
      const textWidth = ctx.measureText(labelText).width;
      ctx.fillStyle = isSimulated ? '#B45309' : '#0A1628';
      ctx.fillRect(x, Math.max(0, y - 24), textWidth + 14, 24);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(labelText, x + 7, Math.max(16, y - 7));
    }
  }

  async function startCamera() {
    setCameraError(null);
    setDemoMode(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      const msg =
        'Camera API is not available in this browser or context. You can use Simulated Demo Mode below.';
      setCameraError(msg);
      if (config.isBlind) announce(msg, { speak: true });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
      setModelStatus({ state: 'LOADING', message: 'Loading TensorFlow.js COCO-SSD model...' });
      if (config.isBlind) {
        announce('Camera active. Loading AI obstacle detection model.', { speak: true });
      }
      const loaded = await loadCocoSsdDetector();
      setDetectorModel(loaded.model);
      setModelStatus(loaded.status);
      if (config.isBlind) {
        announce(loaded.status.message, { speak: true });
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Camera access unavailable: ${err.message}. You can activate Simulated Demo Mode.`
          : 'Camera permission denied or no camera device found.';
      setCameraError(msg);
      if (config.isBlind) announce(msg, { speak: true });
    }
  }

  function stopCamera() {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    setContinuousScan(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setDemoMode(false);
    setDetections([]);
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  async function runSingleScan() {
    let found: DetectedObstacle[] = [];
    if (demoMode) {
      const w = canvasRef.current?.parentElement?.clientWidth || 640;
      const h = 360;
      found = generateSimulatedDemoDetections(w, h);
      drawOverlay(found, w, h);
    } else if (cameraActive && videoRef.current && detectorModel) {
      const video = videoRef.current;
      const cocoDetections = await detectWithCocoSsd(detectorModel, video);
      const groundHazards = specializedScan ? scanSpecializedGroundHazards(video) : [];
      found = [...cocoDetections, ...groundHazards];
      drawOverlay(found, video.videoWidth || 640, video.videoHeight || 360);
    } else if (cameraActive && !detectorModel) {
      setCameraError('AI detection model unavailable. Switch to Simulated Demo Mode to preview UI alerts.');
      return;
    }

    setDetections(found);
    if (found.length === 0 && config.isBlind && !continuousScan) {
      speakText('No obstacles detected in the current camera frame.', {
        volume: preferences.alertVolume,
        lang: preferences.preferredLanguage,
      });
    }
    if (found.length > 0) {
      const primary = found[0];
      const personalized = buildPersonalizedAlert(primary, {
        ...preferences,
        voiceInstructions: voiceAlerts,
      });
      setLatestAlert(personalized);
      const now = Date.now();
      if (
        primary.alertMessage !== lastSpokenRef.current.msg ||
        now - lastSpokenRef.current.ts > 3500
      ) {
        pushVisualAlert(personalized);
        lastSpokenRef.current = { msg: primary.alertMessage, ts: now };
      }

      // Persist top detection to backend history (SIMULATED_DEMO or TFJS_COCO_SSD)
      const persistedSource: 'TFJS_COCO_SSD' | 'SIMULATED_DEMO' =
        primary.source === 'SIMULATED_DEMO' ? 'SIMULATED_DEMO' : 'TFJS_COCO_SSD';
      try {
        await api.detections.create({
          label: primary.label,
          confidence: primary.confidence,
          position: primary.position,
          source: persistedSource,
          snapshotNote: primary.alertMessage,
        });
        void queryClient.invalidateQueries({ queryKey: ['detections'] });
      } catch {
        // non-blocking if offline
      }
    }
  }

  useEffect(() => {
    if (!continuousScan) {
      if (scanTimerRef.current) {
        window.clearInterval(scanTimerRef.current);
        scanTimerRef.current = null;
      }
      return;
    }
    void runSingleScan();
    scanTimerRef.current = window.setInterval(() => {
      void runSingleScan();
    }, 1800);
    return () => {
      if (scanTimerRef.current) {
        window.clearInterval(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [continuousScan, demoMode, cameraActive, detectorModel, voiceAlerts]);

  function handleCaptureImage() {
    if (!videoRef.current || !cameraActive) return;
    const video = videoRef.current;
    const snap = document.createElement('canvas');
    snap.width = video.videoWidth || 640;
    snap.height = video.videoHeight || 360;
    const ctx = snap.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, snap.width, snap.height);
      if (canvasRef.current) {
        ctx.drawImage(canvasRef.current, 0, 0, snap.width, snap.height);
      }
      setCapturedSnapshot(snap.toDataURL('image/jpeg', 0.85));
      void runSingleScan();
    }
  }

  function enableSimulatedDemo() {
    stopCamera();
    setCameraError(null);
    setDemoMode(true);
    const w = 640;
    const h = 360;
    const sim = generateSimulatedDemoDetections(w, h);
    setDetections(sim);
    drawOverlay(sim, w, h);
    if (sim[0]) {
      const alert = buildPersonalizedAlert(sim[0], {
        ...preferences,
        voiceInstructions: voiceAlerts,
      });
      setLatestAlert(alert);
      pushVisualAlert(alert);
    }
  }

  return (
    <AppShell
      title="AI Vision Assistant"
      subtitle="On-device camera obstacle detection with spatial position cues and voice alerts."
    >
      <div className="space-y-6">
        {/* Uncertainty & Safety Disclosure */}
        <div
          className="rounded-2xl border border-[#3867FF]/30 bg-[#3867FF]/8 p-4 text-sm flex items-start gap-3"
          role="note"
        >
          <div className="h-9 w-9 shrink-0 rounded-xl bg-[#3867FF]/15 text-[#3867FF] flex items-center justify-center">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="text-xs sm:text-sm leading-relaxed">
            <strong>Honest AI Capability Notice ({resolvedExperience} Alert Engine):</strong> Detections show object class, model confidence, and relative frame position (left, center, right). Specialized ground-hazard checks are labeled <code className="font-mono">HEURISTIC_HAZARD</code>, and demo previews are labeled <code className="font-mono">SIMULATED_DEMO</code>. Physical distance in meters is <strong>not</strong> claimed without depth sensors.
          </div>
        </div>

        {latestAlert && (
          <div
            role="alert"
            className="rounded-2xl border-2 border-[#FF9B54] bg-[#FF9B54]/14 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm"
          >
            <div>
              <p className="text-base font-extrabold">{latestAlert.title}</p>
              <p className="text-sm text-[var(--text-secondary)]">{latestAlert.message}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {latestAlert.channels.map((ch) => (
                <Badge key={ch} tone="purple">
                  {ch} ALERT
                </Badge>
              ))}
            </div>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Camera Viewport */}
          <Card variant="elevated" data-navi-section="vision-viewport" className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={cameraActive ? 'teal' : demoMode ? 'orange' : 'slate'}>
                  {cameraActive
                    ? 'LIVE CAMERA'
                    : demoMode
                      ? 'SIMULATED DEMO MODE — NOT REAL AI PREDICTIONS'
                      : 'CAMERA IDLE'}
                </Badge>
                {continuousScan && (cameraActive || demoMode) && (
                  <Badge tone="cyan">AUTO-SCANNING</Badge>
                )}
                <span className="text-xs text-[var(--text-secondary)]">
                  {modelStatus.message}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant={specializedScan ? 'secondary' : 'outline'}
                  size="sm"
                  onClick={() => setSpecializedScan((s) => !s)}
                  aria-pressed={specializedScan}
                >
                  Hazard Edge Scan: {specializedScan ? 'ON' : 'OFF'}
                </Button>
                <Button
                  variant={voiceAlerts ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => setVoiceAlerts((v) => !v)}
                  aria-pressed={voiceAlerts}
                >
                  {voiceAlerts ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                  {voiceAlerts ? 'Voice Alerts ON' : 'Voice Alerts OFF'}
                </Button>
              </div>
            </div>

            {cameraError && (
              <div
                role="alert"
                className="rounded-xl bg-amber-500/12 border border-amber-500/25 px-4 py-3 text-sm text-amber-800 dark:text-amber-200"
              >
                {cameraError}
              </div>
            )}

            <div className="relative w-full h-[330px] sm:h-[420px] rounded-2xl overflow-hidden bg-[#101B3D] border border-white/15 flex items-center justify-center shadow-inner">
              {/* Futuristic HUD corner brackets */}
              <span className="pointer-events-none absolute top-3 left-3 h-5 w-5 border-t-2 border-l-2 border-[#25C9E8]/80 rounded-tl-md z-10" aria-hidden="true" />
              <span className="pointer-events-none absolute top-3 right-3 h-5 w-5 border-t-2 border-r-2 border-[#25C9E8]/80 rounded-tr-md z-10" aria-hidden="true" />
              <span className="pointer-events-none absolute bottom-3 left-3 h-5 w-5 border-b-2 border-l-2 border-[#25C9E8]/80 rounded-bl-md z-10" aria-hidden="true" />
              <span className="pointer-events-none absolute bottom-3 right-3 h-5 w-5 border-b-2 border-r-2 border-[#25C9E8]/80 rounded-br-md z-10" aria-hidden="true" />

              {/* Animated scan sweep beam while camera/demo is active */}
              {(cameraActive || demoMode) && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-[#25C9E8] to-transparent opacity-80 animate-scan-sweep z-10"
                />
              )}

              <video
                ref={videoRef}
                playsInline
                muted
                className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
              />
              {demoMode && !cameraActive && (
                <div className="absolute inset-0 hero-mesh-bg flex flex-col items-center justify-center text-white p-6 text-center">
                  <Sparkles className="h-10 w-10 text-[#FF9B54] mb-2" aria-hidden="true" />
                  <p className="font-bold text-[#FF9B54]">
                    SIMULATED DEMO PREVIEW (NOT LIVE CAMERA AI)
                  </p>
                  <p className="text-xs text-slate-200 max-w-md mt-1">
                    Showing labeled simulated bounding boxes because camera or live inference is in demo mode.
                  </p>
                </div>
              )}
              {!cameraActive && !demoMode && (
                <div className="text-center text-slate-200 p-6 space-y-3">
                  <div className="h-14 w-14 mx-auto rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center">
                    <Camera className="h-7 w-7 text-[#25C9E8]" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-medium max-w-sm">
                    Press &ldquo;Start Camera&rdquo; to scan your surroundings with on-device TensorFlow.js.
                  </p>
                </div>
              )}
              <canvas
                ref={canvasRef}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              />
            </div>

            {/* Camera Controls */}
            <div className="flex flex-wrap gap-2.5">
              {!cameraActive ? (
                <Button size="md" onClick={startCamera}>
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  Start Camera
                </Button>
              ) : (
                <Button size="md" variant="danger" onClick={stopCamera}>
                  <CameraOff className="h-4 w-4" aria-hidden="true" />
                  Stop Camera
                </Button>
              )}

              <Button
                size="md"
                variant="outline"
                disabled={!cameraActive && !demoMode}
                onClick={runSingleScan}
              >
                <Scan className="h-4 w-4" aria-hidden="true" />
                Scan Surroundings
              </Button>

              <Button
                size="md"
                variant={continuousScan ? 'secondary' : 'outline'}
                disabled={!cameraActive && !demoMode}
                onClick={() => setContinuousScan((v) => !v)}
              >
                {continuousScan ? 'Stop Continuous Scan' : 'Auto-Scan Loop'}
              </Button>

              <Button
                size="md"
                variant="outline"
                disabled={!cameraActive}
                onClick={handleCaptureImage}
              >
                Capture Image
              </Button>

              <Button size="md" variant="outline" onClick={enableSimulatedDemo}>
                <Sparkles className="h-4 w-4 text-[#FF9B54]" aria-hidden="true" />
                Demo Mode (Simulated)
              </Button>
            </div>

            {capturedSnapshot && (
              <div className="space-y-2 pt-2">
                <p className="text-xs font-semibold text-[var(--text-secondary)]">
                  Captured Snapshot
                </p>
                <img
                  src={capturedSnapshot}
                  alt="Captured obstacle detection snapshot"
                  className="max-h-48 rounded-xl border border-[var(--border-subtle)]"
                />
              </div>
            )}
          </Card>

          {/* Live Detections & History */}
          <div data-navi-section="vision-detections" className="lg:col-span-4 space-y-5">
            <Card variant="elevated" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold tracking-tight">Current Frame Detections</h2>
                <Badge tone="purple">{detections.length} objects</Badge>
              </div>
              {detections.length === 0 ? (
                <EmptyState
                  className="py-6 px-4"
                  icon={<Scan className="h-5 w-5" />}
                  title="No obstacles detected yet"
                  description="Start the camera or activate Demo Mode to see live confidence meters."
                />
              ) : (
                <ul className="space-y-2.5">
                  {detections.map((d) => {
                    const confPct = Math.round(d.confidence * 100);
                    return (
                      <li
                        key={d.id}
                        className="elevated-card rounded-xl p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <strong className="text-sm capitalize">{d.label}</strong>
                          <Badge tone={d.source === 'SIMULATED_DEMO' ? 'orange' : 'cyan'}>
                            {confPct}% &bull; {d.position}
                          </Badge>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--border-subtle)] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              d.source === 'SIMULATED_DEMO'
                                ? 'bg-[#FF9B54]'
                                : 'bg-gradient-to-r from-[#3867FF] to-[#25C9E8]'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(8, confPct))}%` }}
                          />
                        </div>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {d.alertMessage}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <Card variant="elevated" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold tracking-tight">Detection History</h2>
                <Badge tone="blue">{historyQuery.data?.detections?.length ?? 0}</Badge>
              </div>
              <div className="max-h-72 overflow-y-auto space-y-2">
                {(historyQuery.data?.detections ?? []).slice(0, 10).map((item) => (
                  <div
                    key={item.id}
                    className="elevated-card rounded-xl p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <strong className="capitalize">{item.label}</strong>
                      <Badge tone={item.source === 'SIMULATED_DEMO' ? 'orange' : 'teal'}>
                        {item.source === 'SIMULATED_DEMO' ? 'Simulated' : 'TF.js'}
                      </Badge>
                    </div>
                    <p className="text-[var(--text-secondary)]">
                      {item.position} &bull; {Math.round(item.confidence * 100)}% &bull;{' '}
                      {new Date(item.createdAt).toLocaleTimeString()}
                    </p>
                  </div>
                ))}
                {(historyQuery.data?.detections?.length ?? 0) === 0 && (
                  <p className="text-xs text-[var(--text-secondary)] py-3 text-center">
                    No detection events logged yet.
                  </p>
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
