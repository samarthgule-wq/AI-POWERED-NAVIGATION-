import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Bot,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '../../contexts/AuthContext';
import {
  useAccessibility,
  useAccessibilityConfig,
} from '../../contexts/AccessibilityContext';
import { ApiError, api } from '../../lib/api';
import { triggerDeviceVibration, VIBRATION_PATTERNS } from '../../lib/alertEngine';
import { getGeolocationPermissionState } from '../../lib/geo';
import {
  getPageInfo,
  resolveSafeOfflineAssistantCommand,
  validateClientRouteTarget,
} from '../../lib/pageRegistry';
import {
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  speakText,
  startVoiceListener,
  stopSpeaking,
} from '../../lib/speech';
import { Badge, Button } from '../ui/Primitives';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  targetUrl?: string | null;
  targetLabel?: string | null;
  requiresSignIn?: boolean;
  suggestions?: string[];
  timestamp: string;
}

const DEFAULT_PROMPTS_BY_PROFILE = {
  NON_SPEAKING: [
    'Explain what this page does',
    'Open routes',
    'Show nearby hospitals',
    'Go to my settings',
  ],
  BLIND: [
    'Explain this page',
    'How do I find my destination?',
    'Show nearby hospitals',
    'Open camera',
  ],
  DEAF: [
    'Explain what this page does',
    'Take me to navigation',
    'Show nearby hospitals',
    'Change my accessibility preference',
  ],
  STANDARD: [
    'Explain what this page does',
    'Open routes',
    'Show nearby hospitals',
    'Go to my settings',
  ],
};

function AssistantOrb({
  state,
  size = 'md',
}: {
  state: 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';
  size?: 'sm' | 'md';
}) {
  const dim = size === 'sm' ? 'h-9 w-9' : 'h-11 w-11';
  const ringColor =
    state === 'listening'
      ? 'from-[#FF9B54] via-[#f59e0b] to-[#ef4444]'
      : state === 'speaking'
        ? 'from-[#12BFA5] via-[#25C9E8] to-[#3867FF]'
        : state === 'thinking'
          ? 'from-[#8057F5] via-[#3867FF] to-[#25C9E8]'
          : state === 'error'
            ? 'from-[#DC2626] to-[#E11D48]'
            : 'from-[#3867FF] via-[#8057F5] to-[#25C9E8]';

  return (
    <span
      className={clsx(
        'relative inline-flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md',
        dim,
        ringColor,
        state === 'listening' || state === 'thinking' || state === 'speaking'
          ? 'animate-pulse'
          : ''
      )}
      aria-hidden="true"
    >
      <Bot className={size === 'sm' ? 'h-4.5 w-4.5' : 'h-5.5 w-5.5'} />
      <span
        className={clsx(
          'absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-[#101B3D]',
          state === 'listening'
            ? 'bg-[#FF9B54]'
            : state === 'speaking'
              ? 'bg-[#12BFA5]'
              : state === 'thinking'
                ? 'bg-[#25C9E8]'
                : state === 'error'
                  ? 'bg-red-500'
                  : 'bg-emerald-400'
        )}
      />
    </span>
  );
}

export function AiAssistantWidget() {
  const { user } = useAuth();
  const { preferences, announce } = useAccessibility();
  const config = useAccessibilityConfig();
  const navigate = useNavigate();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorRetryable, setErrorRetryable] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatTurn[]>([]);

  const stopMicRef = useRef<(() => void) | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const speechRecSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();
  const currentPage = useMemo(
    () => getPageInfo(location.pathname),
    [location.pathname]
  );

  // Stop active listening cleanly if panel closes or component unmounts
  useEffect(() => {
    return () => {
      stopMicRef.current?.();
      stopMicRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, thinking, isOpen]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) {
        stopMicRef.current?.();
        setListening(false);
        setIsOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const quickStarters = config.isNonSpeaking
    ? DEFAULT_PROMPTS_BY_PROFILE.NON_SPEAKING
    : config.isBlind
      ? DEFAULT_PROMPTS_BY_PROFILE.BLIND
      : config.isDeaf
        ? DEFAULT_PROMPTS_BY_PROFILE.DEAF
        : DEFAULT_PROMPTS_BY_PROFILE.STANDARD;

  function speakAssistantReply(text: string, forceSpeak = false) {
    if (!ttsSupported) return;
    const autoSpeakAllowed =
      forceSpeak ||
      (!config.isDeaf &&
        (config.isBlind ||
          (preferences.voiceInstructions &&
            preferences.alertSettings?.audioAlerts !== false)));
    if (!autoSpeakAllowed) return;

    speakText(text, {
      volume: preferences.alertVolume,
      lang: preferences.preferredLanguage,
      rate: preferences.communicationPreferences?.speechRate ?? 0.98,
      voiceName: preferences.communicationPreferences?.voiceName,
      interrupt: true,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
    });
  }

  function handleStopSpeaking() {
    stopSpeaking();
    setSpeaking(false);
  }

  function executeSafeNavigate(rawTargetUrl: string) {
    const check = validateClientRouteTarget(rawTargetUrl, {
      isAuthenticated: Boolean(user),
      role: user?.role ?? null,
    });
    if (!check.valid || !check.navigateTo) {
      if (check.reason) {
        setErrorMsg(check.reason);
      }
      return;
    }
    if (check.navigateTo === '/auth' && !user) {
      navigate('/auth', { state: { from: location.pathname } });
      return;
    }
    navigate(check.navigateTo);
    if (config.isBlind) {
      const targetPage = getPageInfo(check.navigateTo);
      announce(`Navigated to ${targetPage?.title ?? check.navigateTo}.`, {
        speak: false,
      });
    }
  }

  async function submitPrompt(rawText: string) {
    const clean = rawText.trim();
    if (!clean || thinking) return;

    setErrorMsg(null);
    setErrorRetryable(false);
    setLastFailedPrompt(null);
    setInput('');

    const userTurn: ChatTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: clean,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...messages, userTurn];
    setMessages(nextHistory);

    // If user is signed out, NEVER call authenticated backend or bypass protected routes
    if (!user) {
      const localRes = resolveSafeOfflineAssistantCommand(
        clean,
        location.pathname,
        { isAuthenticated: false, role: null }
      );
      const replyTurn: ChatTurn = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        content: localRes.reply,
        targetUrl: localRes.targetUrl,
        targetLabel: localRes.targetUrl
          ? getPageInfo(localRes.targetUrl)?.title ?? localRes.targetUrl
          : localRes.requiresSignIn
            ? 'Sign In / Create Account'
            : null,
        requiresSignIn: localRes.requiresSignIn,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, replyTurn]);
      if (config.isDeaf && config.vibrationAlerts === 'enabled') {
        triggerDeviceVibration([...VIBRATION_PATTERNS.ROUTE_CHANGE]);
      }
      if (localRes.targetUrl) {
        executeSafeNavigate(localRes.targetUrl);
      }
      speakAssistantReply(localRes.reply);
      return;
    }

    setThinking(true);
    try {
      const geoPerm = await getGeolocationPermissionState();
      const apiRes = await api.assistant.chat({
        message: clean,
        currentPath: location.pathname,
        history: nextHistory.slice(-10).map((m) => ({
          role: m.role,
          content: m.content,
        })),
        clientCapabilities: {
          speechRecognitionSupported: speechRecSupported,
          speechSynthesisSupported: ttsSupported,
          geolocationPermission: geoPerm,
        },
      });

      const navCheck = validateClientRouteTarget(apiRes.targetUrl, {
        isAuthenticated: Boolean(user),
        role: user.role,
      });

      const verifiedTargetUrl = navCheck.valid ? navCheck.navigateTo : null;
      const verifiedLabel = verifiedTargetUrl
        ? getPageInfo(verifiedTargetUrl)?.title ?? verifiedTargetUrl
        : null;

      const assistantTurn: ChatTurn = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        content: apiRes.reply,
        targetUrl: verifiedTargetUrl,
        targetLabel: verifiedLabel,
        suggestions: apiRes.followUpSuggestions,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, assistantTurn]);
      announce(apiRes.reply, { speak: false });

      if (config.isDeaf && config.vibrationAlerts === 'enabled') {
        triggerDeviceVibration([40, 30, 40]);
      }
      if (apiRes.shouldSpeak) {
        speakAssistantReply(apiRes.reply);
      }
      if (verifiedTargetUrl) {
        executeSafeNavigate(verifiedTargetUrl);
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'AI assistant request failed. Please try again.';
      const retryable = err instanceof ApiError ? err.retryable : true;
      setErrorMsg(msg);
      setErrorRetryable(retryable);
      setLastFailedPrompt(clean);

      // Provide safe local navigation shortcut button inside panel WITHOUT navigating away from Retry error
      const safeLocal = resolveSafeOfflineAssistantCommand(
        clean,
        location.pathname,
        { isAuthenticated: Boolean(user), role: user?.role ?? null }
      );
      if (safeLocal.targetUrl) {
        const label = getPageInfo(safeLocal.targetUrl)?.title ?? safeLocal.targetUrl;
        setMessages((prev) => [
          ...prev,
          {
            id: `a-fallback-${Date.now()}`,
            role: 'assistant',
            content: `Gemini AI is currently unavailable. You can retry above or use the offline shortcut for ${label}:`,
            targetUrl: safeLocal.targetUrl,
            targetLabel: label,
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
      }
      if (config.isBlind) {
        speakAssistantReply(msg);
      }
    } finally {
      setThinking(false);
    }
  }

  function handleMicToggle() {
    if (listening) {
      stopMicRef.current?.();
      stopMicRef.current = null;
      setListening(false);
      return;
    }

    handleStopSpeaking();
    setErrorMsg(null);
    setListening(true);

    const cancel = startVoiceListener({
      lang:
        preferences.preferredLanguage === 'en'
          ? 'en-US'
          : preferences.preferredLanguage,
      onResult: (spoken) => {
        setListening(false);
        void submitPrompt(spoken);
      },
      onError: (msg) => {
        setListening(false);
        setErrorMsg(msg);
      },
      onEnd: () => {
        setListening(false);
      },
    });

    if (!cancel) {
      setListening(false);
    } else {
      stopMicRef.current = cancel;
    }
  }

  function handleClearConversation() {
    handleStopSpeaking();
    setMessages([]);
    setErrorMsg(null);
    setLastFailedPrompt(null);
  }

  const orbState = errorMsg
    ? 'error'
    : listening
      ? 'listening'
      : thinking
        ? 'thinking'
        : speaking
          ? 'speaking'
          : 'idle';

  const statusText = listening
    ? 'Listening for voice...'
    : thinking
      ? 'Thinking...'
      : speaking
        ? 'Speaking response...'
        : config.isDeaf
          ? 'Visual & Captions Ready'
          : config.isNonSpeaking
            ? 'Type or Tap Quick Commands'
            : config.isBlind
              ? 'Voice & Audio Guide Ready'
              : 'AI Assistant Ready';

  return (
    <div className="fixed bottom-20 right-4 sm:right-6 lg:bottom-6 z-40">
      {/* Launcher Floating Button */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            window.setTimeout(() => inputRef.current?.focus(), 60);
          }}
          aria-label="Open NAVIGUIDE AI Assistant"
          aria-expanded={false}
          className="group flex items-center gap-3 rounded-2xl bg-[#101B3D] text-white p-2.5 pr-4 shadow-2xl border border-[#3867FF]/45 hover:border-[#25C9E8] transition-all cursor-pointer focus-visible:outline-3 focus-visible:outline-[#25C9E8]"
        >
          <AssistantOrb state="idle" size="sm" />
          <div className="text-left">
            <span className="block text-xs font-extrabold tracking-tight flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-[#25C9E8]" aria-hidden="true" />
              NAVIGUIDE AI
            </span>
            <span className="block text-[11px] text-slate-300">
              {config.isBlind
                ? 'Voice & Help'
                : config.isNonSpeaking
                  ? 'Quick AI Help'
                  : 'Ask Assistant'}
            </span>
          </div>
        </button>
      )}

      {/* Assistant Dialog Panel */}
      {isOpen && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="NAVIGUIDE AI Assistant"
          className="w-[calc(100vw-2rem)] sm:w-[410px] max-h-[78vh] flex flex-col rounded-3xl surface-card border-2 border-[#3867FF]/40 shadow-2xl overflow-hidden page-enter"
        >
          {/* Top Gradient Header */}
          <header className="hero-mesh-bg text-white px-4 py-3.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <AssistantOrb state={orbState} size="sm" />
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold tracking-tight truncate">
                  NAVIGUIDE AI Assistant
                </h2>
                <p
                  className="text-[11px] text-[#A5F3FC] font-semibold truncate"
                  aria-live="polite"
                >
                  {statusText}
                  {currentPage ? ` • ${currentPage.title}` : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {speaking && (
                <button
                  type="button"
                  onClick={handleStopSpeaking}
                  aria-label="Stop speaking"
                  title="Stop speaking"
                  className="min-h-[36px] px-2.5 inline-flex items-center gap-1 rounded-xl bg-red-500/85 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                >
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  Stop
                </button>
              )}
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearConversation}
                  aria-label="Clear conversation"
                  title="Clear conversation"
                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-slate-200 hover:bg-white/15 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  stopMicRef.current?.();
                  setListening(false);
                  setIsOpen(false);
                }}
                aria-label="Close AI assistant"
                title="Close"
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-slate-200 hover:bg-white/15 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Profile & Listening/Speaking Status Strip */}
          <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <Badge tone={config.isBlind ? 'blue' : config.isDeaf ? 'orange' : config.isNonSpeaking ? 'teal' : 'purple'}>
              {config.resolvedExperience.replace(/_/g, ' ')} MODE
            </Badge>
            <div className="flex items-center gap-2">
              {listening && (
                <Badge tone="orange">
                  <Mic className="h-3 w-3" aria-hidden="true" />
                  Listening
                </Badge>
              )}
              {speaking && (
                <Badge tone="teal">
                  <Volume2 className="h-3 w-3" aria-hidden="true" />
                  Speaking
                </Badge>
              )}
              {!user && (
                <Badge tone="amber">Sign in for Gemini AI</Badge>
              )}
            </div>
          </div>

          {/* Conversation Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[210px] max-h-[44vh]">
            {messages.length === 0 && (
              <div className="space-y-3">
                <div className="elevated-card rounded-2xl p-3.5 text-xs space-y-1.5">
                  <p className="font-bold text-[var(--text-primary)]">
                    {currentPage
                      ? `Viewing ${currentPage.title}`
                      : 'How can I help you navigate?'}
                  </p>
                  <p className="text-[var(--text-secondary)] leading-relaxed">
                    {config.isNonSpeaking
                      ? 'Type a request or tap any quick command below. Voice input is completely optional.'
                      : config.isDeaf
                        ? 'Ask questions or open pages below. Responses appear visually with captions and vibration cues.'
                        : config.isBlind
                          ? 'Tap the microphone button or type to navigate pages, explain controls aloud, or find nearby facilities.'
                          : 'Ask about this page, open features by natural language, or get accessibility guidance.'}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Suggested assistant prompts">
                  {quickStarters.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void submitPrompt(prompt)}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[#3867FF] hover:text-[#3867FF] transition-colors cursor-pointer text-left"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={clsx(
                  'flex flex-col gap-1.5',
                  m.role === 'user' ? 'items-end' : 'items-start'
                )}
              >
                <div
                  className={clsx(
                    'max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed shadow-xs',
                    m.role === 'user'
                      ? 'brand-gradient-bg text-white'
                      : 'elevated-card border border-[var(--border-subtle)] text-[var(--text-primary)]'
                  )}
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] opacity-75">
                    <span>{m.timestamp}</span>
                    {m.role === 'assistant' && ttsSupported && !config.isDeaf && (
                      <button
                        type="button"
                        onClick={() => speakAssistantReply(m.content, true)}
                        className="inline-flex items-center gap-1 font-bold hover:underline cursor-pointer"
                        aria-label="Read this message aloud"
                      >
                        <Volume2 className="h-3 w-3" aria-hidden="true" />
                        Speak
                      </button>
                    )}
                  </div>
                </div>

                {m.targetUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => executeSafeNavigate(m.targetUrl!)}
                  >
                    <ArrowUpRight className="h-3.5 w-3.5 text-[#3867FF]" aria-hidden="true" />
                    Open {m.targetLabel ?? m.targetUrl}
                  </Button>
                )}

                {m.requiresSignIn && !m.targetUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => navigate('/auth', { state: { from: location.pathname } })}
                  >
                    Go to Sign In
                  </Button>
                )}

                {m.suggestions && m.suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 max-w-[92%]">
                    {m.suggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => void submitPrompt(sug)}
                        className="rounded-lg border border-[#3867FF]/30 bg-[#3867FF]/8 px-2.5 py-1 text-[11px] font-semibold text-[#3867FF] dark:text-[#7FA2FF] hover:bg-[#3867FF]/15 cursor-pointer"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {thinking && (
              <div className="elevated-card rounded-2xl px-3.5 py-2.5 text-xs text-[var(--text-secondary)] inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#3867FF] animate-ping" aria-hidden="true" />
                NAVIGUIDE AI is preparing your guidance...
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-2xl border border-red-500/35 bg-red-500/12 p-3 text-xs text-red-700 dark:text-red-300 space-y-2"
              >
                <p className="font-semibold">{errorMsg}</p>
                {errorRetryable && lastFailedPrompt && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void submitPrompt(lastFailedPrompt)}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Retry
                  </Button>
                )}
              </div>
            )}

            <div ref={listEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitPrompt(input);
            }}
            className="p-3 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] space-y-2"
          >
            <div className="flex items-center gap-2">
              {!config.isNonSpeaking && (
                <Button
                  type="button"
                  size="sm"
                  variant={listening ? 'danger' : 'outline'}
                  onClick={handleMicToggle}
                  disabled={!speechRecSupported || thinking}
                  aria-label={
                    !speechRecSupported
                      ? 'Voice input unavailable in this browser'
                      : listening
                        ? 'Stop microphone listening'
                        : 'Speak voice command'
                  }
                  aria-pressed={listening}
                  title={
                    speechRecSupported
                      ? listening
                        ? 'Stop Listening'
                        : 'Voice Input'
                      : 'Voice recognition unavailable in this browser — type instead'
                  }
                >
                  {listening ? (
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Mic className="h-4 w-4 text-[#3867FF]" aria-hidden="true" />
                  )}
                </Button>
              )}

              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  speechRecSupported && !config.isNonSpeaking
                    ? 'Ask anything or say "Open routes"...'
                    : 'Type a question or command...'
                }
                aria-label="Ask NAVIGUIDE AI Assistant"
                className="min-h-[42px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 px-3 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#3867FF] focus:outline-none"
              />

              <Button
                type="submit"
                size="sm"
                variant="primary"
                disabled={!input.trim() || thinking}
                aria-label="Send message to AI assistant"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            {!speechRecSupported && !config.isNonSpeaking && (
              <p className="text-[10px] text-[var(--text-secondary)]">
                Browser voice input is unavailable here — type commands above anytime.
              </p>
            )}
          </form>
        </section>
      )}
    </div>
  );
}
