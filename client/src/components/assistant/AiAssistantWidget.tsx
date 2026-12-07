import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  EarOff,
  Mic,
  MicOff,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  Square,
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
import { useAssistant, type AssistantStatus } from '../../contexts/AssistantContext';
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
import type { GeminiHealthStatus, NaviStructuredAction } from '../../types';
import { Badge, Button } from '../ui/Primitives';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  targetUrl?: string | null;
  targetLabel?: string | null;
  requiresSignIn?: boolean;
  actionSummary?: string | null;
  suggestions?: string[];
  timestamp: string;
}

const DEFAULT_PROMPTS_BY_PROFILE = {
  NON_SPEAKING: [
    'Explain what this page does',
    'Open routes',
    'Show nearby hospitals',
    'Open settings',
  ],
  BLIND: [
    'Explain this page',
    'How do I find my destination?',
    'Show nearby hospitals',
    'Open camera',
  ],
  DEAF: [
    'Explain what this page does',
    'Take me to Mangalore Railway Station',
    'Show nearby hospitals',
    'Change my accessibility preference',
  ],
  STANDARD: [
    'Explain what this page does',
    'Open routes',
    'Show nearby hospitals',
    'Open settings',
  ],
};

const ACTION_STATUS_LABEL: Record<AssistantStatus, string> = {
  IDLE: 'Ready',
  LISTENING: 'Listening',
  UNDERSTANDING: 'Understanding',
  PREPARING_ACTION: 'Preparing Action',
  PERFORMING_ACTION: 'Performing Action',
  COMPLETED: 'Completed',
  NEEDS_CONFIRMATION: 'Needs Confirmation',
  FAILED: 'Failed',
};

function AssistantOrb({
  state,
  size = 'md',
}: {
  state: 'idle' | 'listening' | 'thinking' | 'speaking' | 'error';
  size?: 'sm' | 'md';
}) {
  const dim = size === 'sm' ? 'h-9 w-9' : 'h-11 w-11';
  const bgColor =
    state === 'listening'
      ? 'bg-amber-600'
      : state === 'speaking'
        ? 'bg-[#0F766E]'
        : state === 'thinking'
          ? 'bg-[#1D4ED8]'
          : state === 'error'
            ? 'bg-red-600'
            : 'bg-[#1D4ED8]';

  return (
    <span
      className={clsx(
        'relative inline-flex shrink-0 items-center justify-center rounded-xl text-white',
        dim,
        bgColor
      )}
      aria-hidden="true"
    >
      <Mic className={size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'} />
      <span
        className={clsx(
          'absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0F172A]',
          state === 'listening'
            ? 'bg-amber-400'
            : state === 'speaking'
              ? 'bg-emerald-400'
              : state === 'thinking'
                ? 'bg-sky-400'
                : state === 'error'
                  ? 'bg-red-400'
                  : 'bg-emerald-400'
        )}
      />
    </span>
  );
}

export function AiAssistantWidget() {
  const { user, logout, updatePreferences } = useAuth();
  const { preferences, announce } = useAccessibility();
  const config = useAccessibilityConfig();
  const {
    actionStatus,
    statusDetail,
    setActionState,
    triggerNavHighlight,
    dispatchRouteCommand,
    highlightedSection,
    startPageWalkthrough,
    nextWalkthroughSection,
    stopWalkthrough,
    uiState,
    wakeWordEnabled,
    wakeWordPaused,
    wakeWordSupported,
    wakeWordError,
    micPermissionDenied,
    enableWakeWord,
    setWakeWordPreferencePersistently,
    togglePauseWakeWord,
    registerWakeHandler,
    pendingConfirmation,
    setPendingConfirmation,
    confirmPendingAction,
    cancelPendingAction,
  } = useAssistant();

  const navigate = useNavigate();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorRetryable, setErrorRetryable] = useState(false);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [geminiHealth, setGeminiHealth] = useState<GeminiHealthStatus | null>(null);

  const stopMicRef = useRef<(() => void) | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const speechRecSupported = isSpeechRecognitionSupported();
  const ttsSupported = isSpeechSynthesisSupported();
  const currentPage = useMemo(
    () => getPageInfo(location.pathname),
    [location.pathname]
  );

  // Stop active push-to-talk listening cleanly if component unmounts
  useEffect(() => {
    return () => {
      stopMicRef.current?.();
      stopMicRef.current = null;
    };
  }, []);

  // Fetch verified Gemini backend status when dialog opens or auth state changes
  const refreshGeminiHealth = useCallback(async (forceRefresh = false) => {
    try {
      if (user) {
        const res = await api.assistant.status(forceRefresh);
        setGeminiHealth(res);
      } else {
        const res = await api.assistant.health(forceRefresh);
        setGeminiHealth(res);
      }
    } catch {
      // Do not fail widget render if status probe fails transiently
    }
  }, [user]);

  useEffect(() => {
    if (isOpen) {
      void refreshGeminiHealth(false);
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, refreshGeminiHealth]);

  useEffect(() => {
    if (isOpen && !minimized) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, thinking, isOpen, minimized]);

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

  const speakAssistantReply = useCallback(
    (text: string, forceSpeak = false) => {
      if (!ttsSupported) return;
      const autoSpeakAllowed =
        forceSpeak ||
        (!config.isDeaf &&
          (config.isBlind ||
            (preferences.voiceInstructions &&
              preferences.alertSettings?.audioAlerts !== false)));
      if (!autoSpeakAllowed) return;

      const assistantPrefs = preferences.assistantPreferences;
      speakText(text, {
        volume: preferences.alertVolume,
        lang: assistantPrefs?.voiceLanguage || preferences.preferredLanguage,
        rate:
          assistantPrefs?.speechSpeed ??
          preferences.communicationPreferences?.speechRate ??
          0.98,
        voiceName:
          assistantPrefs?.voiceName ||
          preferences.communicationPreferences?.voiceName,
        interrupt: true,
        onStart: () => setSpeaking(true),
        onEnd: () => {
          setSpeaking(false);
          if (wakeWordEnabled && !wakeWordPaused) {
            setActionState('LISTENING', 'Listening for "Hey NAVI"...');
          }
        },
      });
    },
    [
      config.isBlind,
      config.isDeaf,
      preferences.alertSettings?.audioAlerts,
      preferences.alertVolume,
      preferences.assistantPreferences,
      preferences.communicationPreferences?.speechRate,
      preferences.communicationPreferences?.voiceName,
      preferences.preferredLanguage,
      preferences.voiceInstructions,
      setActionState,
      ttsSupported,
      wakeWordEnabled,
      wakeWordPaused,
    ]
  );

  function handleStopSpeaking() {
    stopSpeaking();
    setSpeaking(false);
  }

  const executeSafeNavigate = useCallback(
    (rawTargetUrl: string) => {
      const check = validateClientRouteTarget(rawTargetUrl, {
        isAuthenticated: Boolean(user),
        role: user?.role ?? null,
      });
      if (!check.valid || !check.navigateTo) {
        if (check.reason) {
          setErrorMsg(check.reason);
          setActionState('FAILED', check.reason);
        }
        return false;
      }
      if (check.navigateTo === '/auth' && !user) {
        navigate('/auth', { state: { from: location.pathname } });
        return true;
      }
      const basePath = check.navigateTo.split('?')[0];
      triggerNavHighlight(basePath);
      navigate(check.navigateTo);
      if (config.isBlind) {
        const targetPage = getPageInfo(check.navigateTo);
        announce(`Navigated to ${targetPage?.title ?? check.navigateTo}.`, {
          speak: false,
        });
      }
      return true;
    },
    [announce, config.isBlind, location.pathname, navigate, setActionState, triggerNavHighlight, user]
  );

  const executeStructuredAction = useCallback(
    (
      action: Partial<NaviStructuredAction> | undefined,
      fallbackTargetUrl: string | null
    ): string | null => {
      const type = action?.type ?? (fallbackTargetUrl ? 'navigateToPage' : 'none');
      const targetUrl = action?.targetUrl ?? action?.route ?? fallbackTargetUrl;

      if (type === 'none' && !targetUrl) {
        setActionState('COMPLETED', 'Response ready');
        return null;
      }

      if (type === 'logout' && user) {
        const prompt =
          action?.confirmationPrompt ??
          'Are you sure you want to sign out of NAVIGUIDE AI?';
        setPendingConfirmation({
          action: {
            type: 'logout',
            route: '/',
            targetUrl: '/',
            requiresConfirmation: true,
            confirmationPrompt: prompt,
          },
          prompt,
          onConfirm: async () => {
            await setWakeWordPreferencePersistently(false);
            logout();
            navigate('/');
          },
        });
        return 'Awaiting sign-out confirmation';
      }

      if (type === 'updateAccessibilityProfile' && user) {
        const requestedModes = action?.modes;
        if (requestedModes && requestedModes.length > 0) {
          const modeLabel = requestedModes.map((m) => m.replace(/_/g, ' ')).join(', ');
          const prompt =
            action?.confirmationPrompt ??
            `Switch your active accessibility profile to ${modeLabel}?`;
          setPendingConfirmation({
            action: {
              type: 'updateAccessibilityProfile',
              route: '/settings',
              targetUrl: '/settings',
              modes: requestedModes,
              requiresConfirmation: true,
              confirmationPrompt: prompt,
            },
            prompt,
            onConfirm: async () => {
              await updatePreferences({ modes: requestedModes });
              triggerNavHighlight('/settings');
              navigate('/settings');
            },
          });
          return `Awaiting confirmation to switch to ${modeLabel}`;
        }
        // If user asked generally to change preferences without specifying modes, navigate cleanly to Settings
        executeSafeNavigate('/settings');
        setActionState('COMPLETED', 'Opened Profile & Accessibility Settings');
        return 'Opened Settings';
      }

      if (type === 'openSOS') {
        const prompt =
          action?.confirmationPrompt ??
          'Open the Emergency SOS assistance page now?';
        setPendingConfirmation({
          action: {
            type: 'openSOS',
            route: '/emergency',
            targetUrl: '/emergency',
            requiresConfirmation: true,
            confirmationPrompt: prompt,
          },
          prompt,
          onConfirm: async () => {
            executeSafeNavigate('/emergency');
          },
        });
        return 'Awaiting confirmation to open Emergency SOS';
      }

      if (type === 'explainCurrentPage') {
        setActionState('PERFORMING_ACTION', 'Starting guided page walkthrough...');
        const firstSection = startPageWalkthrough(location.pathname);
        if (firstSection && !config.isDeaf) {
          speakAssistantReply(`${firstSection.title}. ${firstSection.summary}`);
        }
        setActionState(
          'COMPLETED',
          firstSection ? `Guiding: ${firstSection.title}` : 'Explained current page'
        );
        return firstSection ? `Explaining section: ${firstSection.title}` : 'Explained page';
      }

      if (type === 'setDestination' && action?.destination) {
        setActionState('PREPARING_ACTION', `Filling destination "${action.destination}"...`);
        triggerNavHighlight('/routes');
        if (location.pathname !== '/routes') {
          navigate('/routes');
        }
        dispatchRouteCommand({
          type: 'SET_DESTINATION',
          value: action.destination,
          autoPlan: Boolean(action.autoSearch),
        });
        setActionState('COMPLETED', `Destination set to ${action.destination}`);
        return `Filled Destination: ${action.destination} (Starting Location preserved)`;
      }

      if (type === 'setStartingLocation' && action?.origin) {
        setActionState('PREPARING_ACTION', 'Updating starting location...');
        triggerNavHighlight('/routes');
        if (location.pathname !== '/routes') {
          navigate('/routes');
        }
        dispatchRouteCommand({
          type: 'SET_STARTING_LOCATION',
          value: action.origin,
        });
        setActionState('COMPLETED', 'Starting location updated');
        return action.origin === 'CURRENT_GPS'
          ? 'Activated Current GPS for Starting Location'
          : `Filled Starting Location: ${action.origin}`;
      }

      if (type === 'focusDestinationField') {
        triggerNavHighlight('/routes');
        if (location.pathname !== '/routes') {
          navigate('/routes');
        }
        dispatchRouteCommand({ type: 'FOCUS_DESTINATION' });
        setActionState('COMPLETED', 'Focused Destination field');
        return 'Focused Destination field';
      }

      if (type === 'startNavigation') {
        triggerNavHighlight('/navigate');
        if (location.pathname === '/routes') {
          dispatchRouteCommand({ type: 'START_NAVIGATION' });
          setActionState('COMPLETED', 'Starting live navigation');
          return 'Starting Live Navigation';
        }
        executeSafeNavigate('/navigate');
        setActionState('COMPLETED', 'Opened Live Navigation');
        return 'Opened Live Navigation';
      }

      if (targetUrl) {
        setActionState('PERFORMING_ACTION', `Opening ${getPageInfo(targetUrl)?.title ?? targetUrl}...`);
        const didNav = executeSafeNavigate(targetUrl);
        if (didNav) {
          setActionState('COMPLETED', `Opened ${getPageInfo(targetUrl)?.title ?? targetUrl}`);
          return `Opened ${getPageInfo(targetUrl)?.title ?? targetUrl}`;
        }
      }

      setActionState('COMPLETED', 'Completed');
      return null;
    },
    [
      config.isDeaf,
      dispatchRouteCommand,
      executeSafeNavigate,
      location.pathname,
      logout,
      navigate,
      setActionState,
      setPendingConfirmation,
      setWakeWordPreferencePersistently,
      speakAssistantReply,
      startPageWalkthrough,
      triggerNavHighlight,
      updatePreferences,
      user,
    ]
  );

  const submitPrompt = useCallback(
    async (rawText: string) => {
      const clean = rawText.trim();
      if (!clean || thinking) return;

      setErrorMsg(null);
      setErrorRetryable(false);
      setLastFailedPrompt(null);
      setInput('');
      setActionState('UNDERSTANDING', 'Understanding your request...');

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
        const actionNote = executeStructuredAction(localRes.action, localRes.targetUrl);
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
          actionSummary: actionNote,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, replyTurn]);
        if (config.isDeaf && config.vibrationAlerts === 'enabled') {
          triggerDeviceVibration([...VIBRATION_PATTERNS.ROUTE_CHANGE]);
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
          uiState,
        });

        const rawTarget = apiRes.action?.targetUrl ?? apiRes.action?.route ?? apiRes.targetUrl;
        const navCheck = validateClientRouteTarget(rawTarget, {
          isAuthenticated: Boolean(user),
          role: user.role,
        });

        const verifiedTargetUrl = navCheck.valid ? navCheck.navigateTo : null;
        const verifiedLabel = verifiedTargetUrl
          ? getPageInfo(verifiedTargetUrl)?.title ?? verifiedTargetUrl
          : null;

        const actionSummary = executeStructuredAction(apiRes.action, verifiedTargetUrl);

        const assistantTurn: ChatTurn = {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          content: apiRes.reply,
          targetUrl: verifiedTargetUrl,
          targetLabel: verifiedLabel,
          actionSummary,
          suggestions: apiRes.followUpSuggestions,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };

        setMessages((prev) => [...prev, assistantTurn]);
        announce(apiRes.reply, { speak: false });

        if (config.isDeaf && config.vibrationAlerts === 'enabled') {
          triggerDeviceVibration([40, 30, 40]);
        }
        if (apiRes.shouldSpeak && apiRes.action?.type !== 'explainCurrentPage') {
          speakAssistantReply(apiRes.reply);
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
        setActionState('FAILED', 'Action failed — check alert below');
        void refreshGeminiHealth(true);

        // Safe local fallback only if not asking an arbitrary question — never claims AI processed it
        const safeLocal = resolveSafeOfflineAssistantCommand(
          clean,
          location.pathname,
          { isAuthenticated: Boolean(user), role: user?.role ?? null }
        );
        if (safeLocal.targetUrl || safeLocal.action?.type === 'explainCurrentPage') {
          const label = safeLocal.targetUrl
            ? getPageInfo(safeLocal.targetUrl)?.title ?? safeLocal.targetUrl
            : 'Current Page Walkthrough';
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
    },
    [
      announce,
      config.isBlind,
      config.isDeaf,
      config.vibrationAlerts,
      executeStructuredAction,
      location.pathname,
      messages,
      refreshGeminiHealth,
      setActionState,
      speakAssistantReply,
      speechRecSupported,
      thinking,
      ttsSupported,
      uiState,
      user,
    ]
  );

  function handleMicToggle() {
    if (listening) {
      stopMicRef.current?.();
      stopMicRef.current = null;
      setListening(false);
      setActionState('IDLE', 'Voice capture stopped');
      return;
    }

    handleStopSpeaking();
    setErrorMsg(null);
    setListening(true);
    setActionState('LISTENING', 'Listening for voice command...');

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
        setActionState('FAILED', 'Action failed — check alert below');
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

  // Register wake-word handler so "Hey NAVI ..." executes seamlessly even when widget starts minimized
  useEffect(() => {
    registerWakeHandler((commandText) => {
      setIsOpen(true);
      setMinimized(false);
      if (config.isDeaf && config.vibrationAlerts === 'enabled') {
        triggerDeviceVibration([50, 40, 50]);
      }
      if (commandText && commandText.trim().length > 0) {
        setActionState('UNDERSTANDING', `Heard "Hey NAVI": ${commandText}`);
        void submitPrompt(commandText);
      } else {
        setActionState('LISTENING', 'NAVI listening — speak or type your command...');
        if (!config.isDeaf) {
          speakAssistantReply('NAVI listening. How can I help?');
        }
      }
    });
    return () => registerWakeHandler(null);
  }, [
    config.isDeaf,
    config.vibrationAlerts,
    registerWakeHandler,
    setActionState,
    speakAssistantReply,
    submitPrompt,
  ]);

  function handleClearConversation() {
    handleStopSpeaking();
    setMessages([]);
    setErrorMsg(null);
    setLastFailedPrompt(null);
    cancelPendingAction();
    stopWalkthrough();
  }

  const orbState = errorMsg
    ? 'error'
    : listening || (wakeWordEnabled && !wakeWordPaused)
      ? 'listening'
      : thinking
        ? 'thinking'
        : speaking
          ? 'speaking'
          : 'idle';

  const statusText = listening
    ? 'Listening for voice...'
    : thinking
      ? 'NAVI is understanding & acting...'
      : speaking
        ? 'NAVI is speaking...'
        : actionStatus !== 'IDLE'
          ? `${ACTION_STATUS_LABEL[actionStatus]} • ${statusDetail}`
          : wakeWordEnabled && !wakeWordPaused
            ? 'Listening for "Hey NAVI"...'
            : config.isDeaf
              ? 'Visual Captions & Vibration Ready'
              : config.isNonSpeaking
                ? 'Text & Quick Commands Ready'
                : config.isBlind
                  ? 'Voice & Audio Guide Ready'
                  : 'NAVI Ready';

  return (
    <div className="fixed bottom-20 right-4 sm:right-6 lg:bottom-6 z-40">
      {/* Launcher Floating Button */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            setMinimized(false);
            window.setTimeout(() => inputRef.current?.focus(), 60);
          }}
          aria-label="Open NAVIGUIDE AI Assistant — NAVI"
          aria-expanded={false}
          className="group flex items-center gap-3 rounded-xl bg-[#0F172A] text-white p-2.5 pr-4 shadow-lg border border-slate-700 hover:border-[#1D4ED8] transition-colors cursor-pointer focus-visible:outline-3 focus-visible:outline-sky-400"
        >
          <AssistantOrb state={wakeWordEnabled && !wakeWordPaused ? 'listening' : 'idle'} size="sm" />
          <div className="text-left">
            <span className="block text-xs font-bold tracking-tight">
              NAVI &bull; Assistant
            </span>
            <span className="block text-[11px] text-slate-300">
              {wakeWordEnabled && !wakeWordPaused
                ? 'Listening: "Hey NAVI"'
                : config.isBlind
                  ? 'Voice & Audio Guide'
                  : config.isNonSpeaking
                    ? 'Quick Commands'
                    : 'Open Guide'}
            </span>
          </div>
        </button>
      )}

      {/* Assistant Dialog Panel */}
      {isOpen && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="NAVI — NAVIGUIDE AI Assistant"
          className="w-[calc(100vw-2rem)] sm:w-[420px] max-h-[82vh] flex flex-col rounded-2xl surface-card border border-slate-300 dark:border-slate-700 shadow-xl overflow-hidden"
        >
          {/* Top Slate Header */}
          <header className="bg-[#0F172A] border-b border-slate-800 text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <AssistantOrb state={orbState} size="sm" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-sm font-extrabold tracking-tight truncate">
                    NAVI &bull; NAVIGUIDE AI Assistant
                  </h2>
                </div>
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
                  className="min-h-[36px] px-2 inline-flex items-center gap-1 rounded-xl bg-red-500/85 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                >
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  Stop
                </button>
              )}
              <button
                type="button"
                onClick={() => setMinimized((m) => !m)}
                aria-label={minimized ? 'Expand NAVI panel' : 'Minimize NAVI panel'}
                title={minimized ? 'Expand' : 'Minimize'}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl text-slate-200 hover:bg-white/15 cursor-pointer"
              >
                {minimized ? (
                  <ChevronUp className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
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

          {!minimized && (
            <>
              {/* Profile, Gemini Connectivity & Action Status Strip */}
              <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/75 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <Badge
                    tone={
                      config.isBlind
                        ? 'blue'
                        : config.isDeaf
                          ? 'orange'
                          : config.isNonSpeaking
                            ? 'teal'
                            : 'purple'
                    }
                  >
                    {config.resolvedExperience.replace(/_/g, ' ')} MODE
                  </Badge>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {geminiHealth?.status && (
                      <Badge
                        tone={
                          geminiHealth.status === 'READY'
                            ? 'teal'
                            : geminiHealth.status === 'MISSING_API_KEY' ||
                                geminiHealth.status === 'INVALID_API_KEY'
                              ? 'amber'
                              : 'red'
                        }
                      >
                        {geminiHealth.status === 'READY'
                          ? `Gemini Ready (${geminiHealth.model})`
                          : geminiHealth.status.replace(/_/g, ' ')}
                      </Badge>
                    )}
                    {!user && <Badge tone="amber">Sign in for Gemini AI</Badge>}
                  </div>
                </div>

                {/* Explicit Foreground "Hey NAVI" Wake-Phrase Bar */}
                {preferences.assistantPreferences?.naviEnabled === false ? (
                  <div className="pt-1 border-t border-[var(--border-subtle)]/70 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[var(--text-secondary)]">
                      NAVI voice assistant is turned OFF in Settings.
                    </span>
                    <button
                      type="button"
                      onClick={() => executeSafeNavigate('/settings')}
                      className="font-bold text-[#3867FF] underline cursor-pointer"
                    >
                      Open Settings
                    </button>
                  </div>
                ) : !config.isNonSpeaking && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)]/70">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void setWakeWordPreferencePersistently(!wakeWordEnabled)}
                        disabled={!wakeWordSupported || !user}
                        aria-pressed={wakeWordEnabled}
                        className={clsx(
                          'inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                          wakeWordEnabled && !wakeWordPaused
                            ? 'bg-[#12BFA5]/15 border-[#12BFA5] text-[#0D9488] dark:text-[#5EEAD4]'
                            : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)]'
                        )}
                      >
                        {wakeWordEnabled ? (
                          <Mic className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <MicOff className="h-3 w-3" aria-hidden="true" />
                        )}
                        Hey NAVI: {wakeWordEnabled ? (wakeWordPaused ? 'Muted' : 'Listening') : 'OFF'}
                      </button>
                      {wakeWordEnabled && (
                        <button
                          type="button"
                          onClick={togglePauseWakeWord}
                          aria-label={wakeWordPaused ? 'Resume wake-word listening' : 'Mute wake-word listening'}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-[11px] font-semibold hover:border-[#3867FF] cursor-pointer"
                        >
                          {wakeWordPaused ? (
                            <>
                              <Play className="h-3 w-3" aria-hidden="true" /> Resume
                            </>
                          ) : (
                            <>
                              <Pause className="h-3 w-3" aria-hidden="true" /> Mute
                            </>
                          )}
                        </button>
                      )}
                      {micPermissionDenied && user && (
                        <button
                          type="button"
                          onClick={() => enableWakeWord()}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 cursor-pointer"
                        >
                          Retry Mic
                        </button>
                      )}
                    </div>
                    <span className="text-[10px] text-[var(--text-secondary)]">
                      {!user
                        ? 'Sign in to enable voice wake'
                        : !wakeWordSupported
                          ? 'Use mic/text below'
                          : 'Active tab only (not background/locked)'}
                    </span>
                  </div>
                )}

                {wakeWordError && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                    {wakeWordError}
                  </p>
                )}

                {geminiHealth?.status && geminiHealth.status !== 'READY' && (
                  <div className="rounded-xl bg-amber-500/12 border border-amber-500/30 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                    <span>{geminiHealth.message}</span>
                    <button
                      type="button"
                      onClick={() => void refreshGeminiHealth(true)}
                      className="shrink-0 font-bold underline cursor-pointer"
                    >
                      Recheck
                    </button>
                  </div>
                )}
              </div>

              {/* Conversation Body */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[200px] max-h-[42vh]">
                {/* Section Walkthrough Control Card */}
                {highlightedSection && (
                  <div
                    role="status"
                    className="rounded-2xl border border-[#3867FF]/45 bg-[#3867FF]/10 p-3 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-[#3867FF]">
                        Guiding Section {highlightedSection.index + 1}/{highlightedSection.total}:{' '}
                        {highlightedSection.title}
                      </span>
                    </div>
                    <p className="text-[var(--text-secondary)]">{highlightedSection.summary}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          const next = nextWalkthroughSection();
                          if (next && !config.isDeaf) {
                            speakAssistantReply(`${next.title}. ${next.summary}`);
                          }
                        }}
                      >
                        {highlightedSection.index + 1 >= highlightedSection.total
                          ? 'Finish Walkthrough'
                          : 'Next Section'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          stopWalkthrough();
                          handleStopSpeaking();
                        }}
                      >
                        <Square className="h-3 w-3" aria-hidden="true" />
                        Stop
                      </Button>
                    </div>
                  </div>
                )}

                {/* Sensitive Action Confirmation Gate */}
                {pendingConfirmation && (
                  <div
                    role="alertdialog"
                    aria-label="Confirm sensitive NAVI action"
                    className="rounded-2xl border-2 border-[#FF9B54] bg-[#FF9B54]/12 p-3.5 text-xs space-y-2.5"
                  >
                    <div className="flex items-start gap-2">
                      <ShieldAlert className="h-4 w-4 text-[#FF9B54] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="font-extrabold text-[var(--text-primary)]">
                          Confirmation Required
                        </p>
                        <p className="text-[var(--text-secondary)] mt-0.5">
                          {pendingConfirmation.prompt}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() => void confirmPendingAction()}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Confirm Action
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={cancelPendingAction}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {messages.length === 0 && (
                  <div className="space-y-3">
                    <div className="elevated-card rounded-2xl p-3.5 text-xs space-y-1.5">
                      <p className="font-bold text-[var(--text-primary)]">
                        {currentPage
                          ? `NAVI is ready on ${currentPage.title}`
                          : 'How can NAVI help you navigate?'}
                      </p>
                      <p className="text-[var(--text-secondary)] leading-relaxed">
                        {config.isNonSpeaking
                          ? 'Type a request or tap any quick command below. Voice input is completely optional.'
                          : config.isDeaf
                            ? 'Ask questions, fill destinations, or open pages below. Responses appear visually with captions and vibration cues.'
                            : config.isBlind
                              ? 'Say "Hey NAVI", tap the microphone, or type to navigate pages, set destinations, explain controls aloud, or find nearby places.'
                              : 'Say "Hey NAVI", speak, or type to navigate pages, set destinations in Route Planner, explain this page, or update preferences.'}
                      </p>
                      {config.isDeaf && (
                        <p className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF9B54]">
                          <EarOff className="h-3 w-3" aria-hidden="true" />
                          Deaf mode: visual responses &amp; vibration cues active
                        </p>
                      )}
                    </div>

                    <div
                      className="flex flex-wrap gap-1.5"
                      role="group"
                      aria-label="Suggested assistant prompts"
                    >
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
                      {m.actionSummary && (
                        <p className="mt-1.5 text-[11px] font-semibold text-[#12BFA5] flex items-center gap-1">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          {m.actionSummary}
                        </p>
                      )}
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
                    NAVI is understanding &amp; preparing action...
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
                            : 'Speak Command'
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
                        ? 'Ask NAVI or say "Take me to..."'
                        : 'Type a question or command for NAVI...'
                    }
                    aria-label="Ask NAVIGUIDE AI Assistant (NAVI)"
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
            </>
          )}
        </section>
      )}
    </div>
  );
}
