import { useRef, useState } from 'react';
import { BookOpen, Camera, CameraOff, Hand, Info, ShieldCheck } from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card } from '../components/ui/Primitives';

interface SignEntry {
  id: string;
  word: string;
  category: 'ESSENTIAL' | 'NAVIGATION' | 'EMERGENCY';
  summary: string;
  steps: string[];
  visualCue: string;
}

const SIGN_REFERENCES: SignEntry[] = [
  {
    id: 'help',
    word: 'HELP',
    category: 'ESSENTIAL',
    summary: 'Place closed fist (thumb up) onto open palm and lift both upward.',
    steps: [
      'Hold your non-dominant hand flat, palm facing up.',
      'Make a thumbs-up fist with your dominant hand and rest it on your open palm.',
      'Raise both hands upward together twice to emphasize urgency.',
    ],
    visualCue: 'Fist + Open Palm ↑',
  },
  {
    id: 'hospital',
    word: 'HOSPITAL',
    category: 'EMERGENCY',
    summary: 'Draw a cross shape on your upper non-dominant arm using two extended fingers.',
    steps: [
      'Extend your index and middle fingers together (H-handshape).',
      'Draw a vertical line down your opposite upper arm.',
      'Draw a horizontal line across it to form a medical cross.',
    ],
    visualCue: 'H-Hand Cross on Arm (+)',
  },
  {
    id: 'thank-you',
    word: 'THANK YOU',
    category: 'ESSENTIAL',
    summary: 'Touch fingertips to chin and move hand forward toward the listener.',
    steps: [
      'Keep fingers flat and together.',
      'Touch fingertips lightly to your chin or lips.',
      'Move your hand forward and slightly downward.',
    ],
    visualCue: 'Chin → Forward',
  },
  {
    id: 'stop',
    word: 'STOP / WAIT',
    category: 'NAVIGATION',
    summary: 'Bring the side of one flat hand firmly down onto the open palm of the other.',
    steps: [
      'Hold one hand flat, palm facing upward.',
      'Bring your other flat hand down perpendicular onto the open palm.',
      'Hold steady to indicate stopping movement.',
    ],
    visualCue: 'Flat Edge ⊥ Palm',
  },
  {
    id: 'restroom',
    word: 'RESTROOM',
    category: 'NAVIGATION',
    summary: 'Make a T-handshape (thumb tucked between index & middle finger) and shake side-to-side.',
    steps: [
      'Form a fist with your thumb tucked under your index finger ("T").',
      'Twist or shake your wrist slightly side-to-side twice.',
    ],
    visualCue: 'T-Hand Shake ↔',
  },
  {
    id: 'where',
    word: 'WHERE / DIRECTIONS',
    category: 'NAVIGATION',
    summary: 'Point index finger upward and wave side-to-side with a questioning expression.',
    steps: [
      'Raise your eyebrows slightly (non-manual question marker).',
      'Hold your index finger up and move it gently left and right.',
    ],
    visualCue: 'Index ↑ Wave ↔',
  },
  {
    id: 'emergency',
    word: 'EMERGENCY',
    category: 'EMERGENCY',
    summary: 'Form an E-handshape and shake firmly side-to-side near shoulder height.',
    steps: [
      'Curl fingers down toward thumb to form an "E".',
      'Shake firmly back and forth to signal immediate assistance.',
    ],
    visualCue: 'E-Hand Firm Shake',
  },
  {
    id: 'water',
    word: 'WATER',
    category: 'ESSENTIAL',
    summary: 'Form a W-handshape (3 fingers up) and tap your index finger lightly against your chin.',
    steps: [
      'Hold up index, middle, and ring fingers ("W").',
      'Tap the index finger side lightly on your chin twice.',
    ],
    visualCue: 'W-Hand Tap Chin',
  },
];

function SignIllustration({ cue, word }: { cue: string; word: string }) {
  return (
    <svg
      viewBox="0 0 220 110"
      className="w-full h-28 rounded-xl border border-white/15 shadow-inner"
      role="img"
      aria-label={`Illustrated sign diagram for ${word}`}
    >
      <defs>
        <linearGradient id={`signBg-${word}`} x1="0" y1="0" x2="220" y2="110" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#101B3D" />
          <stop offset="100%" stopColor="#1a2961" />
        </linearGradient>
      </defs>
      <rect width="220" height="110" rx="12" fill={`url(#signBg-${word})`} />
      <circle cx="54" cy="55" r="24" fill="#3867FF" fillOpacity="0.28" stroke="#25C9E8" strokeWidth="2" />
      <path
        d="M44 62 V44 M50 62 V38 M56 62 V38 M62 62 V42 M40 54 L44 48"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <text x="95" y="48" fill="#25C9E8" fontSize="11" fontWeight="700">
        {word}
      </text>
      <text x="95" y="68" fill="#F8FAFC" fontSize="12" fontWeight="600">
        {cue}
      </text>
    </svg>
  );
}

export function SignLanguagePage() {
  const [filter, setFilter] = useState<'ALL' | 'ESSENTIAL' | 'NAVIGATION' | 'EMERGENCY'>('ALL');
  const [cameraActive, setCameraActive] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const visibleSigns =
    filter === 'ALL'
      ? SIGN_REFERENCES
      : SIGN_REFERENCES.filter((s) => s.category === filter);

  async function togglePracticeCamera() {
    if (cameraActive) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setCameraActive(false);
      return;
    }
    setCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Camera API unavailable in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      setCamError(err instanceof Error ? err.message : 'Camera permission denied.');
    }
  }

  return (
    <AppShell
      title="Sign-Language Reference & Learning"
      subtitle="Common communication signs, illustrated references, and optional future-ready camera module."
    >
      <div className="space-y-6">
        {/* Category Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {(['ALL', 'ESSENTIAL', 'NAVIGATION', 'EMERGENCY'] as const).map((cat) => (
              <Button
                key={cat}
                size="sm"
                variant={filter === cat ? 'primary' : 'outline'}
                onClick={() => setFilter(cat)}
              >
                {cat}
              </Button>
            ))}
          </div>
          <Badge tone="cyan">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            {visibleSigns.length} Illustrated Signs
          </Badge>
        </div>

        {/* Illustrated Sign Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {visibleSigns.map((sign) => (
            <Card key={sign.id} variant="elevated" className="space-y-3 flex flex-col justify-between hover:-translate-y-0.5 transition-all">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold tracking-tight">{sign.word}</h2>
                  <Badge
                    tone={
                      sign.category === 'EMERGENCY'
                        ? 'red'
                        : sign.category === 'NAVIGATION'
                          ? 'blue'
                          : 'teal'
                    }
                  >
                    {sign.category}
                  </Badge>
                </div>
                <SignIllustration cue={sign.visualCue} word={sign.word} />
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {sign.summary}
                </p>
                <ol className="text-xs text-[var(--text-secondary)] space-y-1 list-decimal list-inside">
                  {sign.steps.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ol>
              </div>
            </Card>
          ))}
        </div>

        {/* Future-Ready Sign Recognition Module (Honest Disclosure) */}
        <Card variant="elevated" className="space-y-4 border-2 border-[#3867FF]/30">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-xl bg-[#3867FF]/12 text-[#3867FF] flex items-center justify-center">
                  <Hand className="h-4.5 w-4.5" aria-hidden="true" />
                </div>
                <h2 className="text-lg font-bold tracking-tight">
                  Camera Sign-Language Practice &amp; Recognition Slot
                </h2>
                <Badge tone="orange">Model Integration Slot</Badge>
              </div>
              <p className="text-sm text-[var(--text-secondary)]">
                Practice signing in front of your camera or connect a dedicated trained sign-language ONNX/TensorFlow model.
              </p>
            </div>
            <Button
              variant={cameraActive ? 'danger' : 'primary'}
              onClick={togglePracticeCamera}
            >
              {cameraActive ? (
                <>
                  <CameraOff className="h-4 w-4" aria-hidden="true" /> Stop Practice Camera
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" aria-hidden="true" /> Open Practice Camera
                </>
              )}
            </Button>
          </div>

          <div
            role="note"
            className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs flex items-start gap-2.5"
          >
            <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <strong>Transparency Notice:</strong> Generic hand or object detection is <strong>not</strong> accurate sign-language translation. Live sign translation remains disabled until a validated, domain-trained sign-language model (e.g., WLASL / MediaPipe Sign ONNX) is attached to the <code className="font-mono">SignRecognitionAdapter</code>.
            </div>
          </div>

          {camError && (
            <p role="alert" className="text-sm text-red-600 font-medium">
              {camError}
            </p>
          )}

          {cameraActive && (
            <div className="space-y-2">
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full max-w-md rounded-2xl border border-slate-700 bg-black"
              />
              <p className="text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Local mirror preview active — video is never recorded or uploaded.
              </p>
            </div>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
