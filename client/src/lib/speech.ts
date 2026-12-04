export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  try {
    return window.speechSynthesis.getVoices();
  } catch {
    return [];
  }
}

export function speakText(
  text: string,
  options?: {
    volume?: number;
    lang?: string;
    rate?: number;
    voiceName?: string;
    interrupt?: boolean;
    onStart?: () => void;
    onEnd?: () => void;
  }
): boolean {
  if (!isSpeechSynthesisSupported() || !text.trim()) return false;
  try {
    if (options?.interrupt !== false) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.volume = Math.max(0, Math.min(1, (options?.volume ?? 85) / 100));
    utterance.lang = options?.lang ?? 'en-US';
    utterance.rate = Math.max(0.5, Math.min(2, options?.rate ?? 0.98));
    if (options?.voiceName) {
      const voices = getAvailableVoices();
      const matched = voices.find((v) => v.name === options.voiceName);
      if (matched) utterance.voice = matched;
    }
    if (options?.onStart) utterance.onstart = options.onStart;
    if (options?.onEnd) utterance.onend = options.onEnd;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function pauseSpeaking(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.pause();
  }
}

export function resumeSpeaking(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.resume();
  }
}

export function stopSpeaking(): void {
  if (isSpeechSynthesisSupported()) {
    window.speechSynthesis.cancel();
  }
}

export type ParsedVoiceCommand =
  | { type: 'NAVIGATE_HOSPITAL' }
  | { type: 'FIND_RESTROOM' }
  | { type: 'REPEAT_DIRECTIONS' }
  | { type: 'STOP_NAVIGATION' }
  | { type: 'PAUSE_NAVIGATION' }
  | { type: 'RESUME_NAVIGATION' }
  | { type: 'DESCRIBE_SURROUNDINGS' }
  | { type: 'START_CAMERA' }
  | { type: 'STOP_CAMERA' }
  | { type: 'EMERGENCY_HELP' }
  | { type: 'SEARCH_DESTINATION'; query: string }
  | { type: 'UNKNOWN'; transcript: string };

export function parseVoiceCommand(rawTranscript: string): ParsedVoiceCommand {
  const t = rawTranscript.trim().toLowerCase();
  if (t.includes('nearest hospital') || t.includes('navigate to hospital')) {
    return { type: 'NAVIGATE_HOSPITAL' };
  }
  if (t.includes('restroom') || t.includes('toilet') || t.includes('bathroom')) {
    return { type: 'FIND_RESTROOM' };
  }
  if (t.includes('describe') && (t.includes('surrounding') || t.includes('around'))) {
    return { type: 'DESCRIBE_SURROUNDINGS' };
  }
  if (t.includes('stop camera') || t.includes('close camera')) {
    return { type: 'STOP_CAMERA' };
  }
  if (t.includes('start camera') || t.includes('open camera')) {
    return { type: 'START_CAMERA' };
  }
  if (t.includes('emergency') || t.includes('sos') || t.includes('help me')) {
    return { type: 'EMERGENCY_HELP' };
  }
  if (t.includes('repeat')) {
    return { type: 'REPEAT_DIRECTIONS' };
  }
  if (t.includes('stop navigation') || t === 'stop') {
    return { type: 'STOP_NAVIGATION' };
  }
  if (t.includes('pause')) {
    return { type: 'PAUSE_NAVIGATION' };
  }
  if (t.includes('resume') || t.includes('continue')) {
    return { type: 'RESUME_NAVIGATION' };
  }
  const navMatch = t.match(/(?:navigate to|go to|take me to|find)\s+(.+)/i);
  if (navMatch?.[1]) {
    return { type: 'SEARCH_DESTINATION', query: navMatch[1].trim() };
  }
  return { type: 'UNKNOWN', transcript: rawTranscript };
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult:
    | ((event: {
        resultIndex?: number;
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal?: boolean }
        >;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function startVoiceListener(callbacks: {
  lang?: string;
  onResult: (transcript: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): (() => void) | null {
  if (!isSpeechRecognitionSupported()) {
    callbacks.onError('Voice recognition is not supported in this browser.');
    return null;
  }
  const w = window as unknown as Record<string, new () => SpeechRecognitionInstance>;
  const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
  const recognition = new SpeechRec();
  recognition.lang = callbacks.lang ?? 'en-US';
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript ?? '';
    if (transcript) callbacks.onResult(transcript);
  };
  recognition.onerror = (event) => {
    callbacks.onError(
      event.error === 'not-allowed'
        ? 'Microphone permission was denied.'
        : `Voice recognition error: ${event.error}`
    );
  };
  recognition.onend = () => callbacks.onEnd();

  try {
    recognition.start();
    return () => {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    };
  } catch {
    callbacks.onError('Could not start microphone listening.');
    return null;
  }
}

/**
 * Continuous Speech-to-Text stream for Deaf & Hard-of-Hearing live captions.
 * Does NOT record audio or store conversations on disk/server.
 */
export function startLiveSpeechTranscription(callbacks: {
  lang?: string;
  onTranscript: (finalText: string, interimText: string) => void;
  onError: (message: string) => void;
  onStatusChange: (listening: boolean) => void;
}): (() => void) | null {
  if (!isSpeechRecognitionSupported()) {
    callbacks.onError(
      'Speech-to-text recognition is unavailable in this browser. Try Chrome or Edge, or use manual text input.'
    );
    return null;
  }
  const w = window as unknown as Record<string, new () => SpeechRecognitionInstance>;
  const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
  const recognition = new SpeechRec();
  recognition.lang = callbacks.lang ?? 'en-US';
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let active = true;

  recognition.onresult = (event) => {
    let finalChunk = '';
    let interimChunk = '';
    const startIdx = event.resultIndex ?? 0;
    for (let i = startIdx; i < event.results.length; i++) {
      const res = event.results[i];
      const text = res?.[0]?.transcript ?? '';
      if (res?.isFinal) {
        finalChunk += `${text.trim()} `;
      } else {
        interimChunk += text;
      }
    }
    callbacks.onTranscript(finalChunk.trim(), interimChunk.trim());
  };

  recognition.onerror = (event) => {
    if (event.error === 'aborted') return;
    callbacks.onError(
      event.error === 'not-allowed'
        ? 'Microphone permission was denied. Enable microphone access in browser settings.'
        : `Live captioning error: ${event.error}`
    );
    active = false;
    callbacks.onStatusChange(false);
  };

  recognition.onend = () => {
    if (active) {
      try {
        recognition.start();
        return;
      } catch {
        active = false;
      }
    }
    callbacks.onStatusChange(false);
  };

  try {
    recognition.start();
    callbacks.onStatusChange(true);
    return () => {
      active = false;
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      callbacks.onStatusChange(false);
    };
  } catch {
    callbacks.onError('Could not start live microphone transcription.');
    callbacks.onStatusChange(false);
    return null;
  }
}

const WAKE_PHRASE_RE = /^(?:.*\b)?(?:hey|hi|ok|okay)\s+(?:navi|navy)\b[,\s:.!?-]*(.*)$/i;

export function extractWakeWordCommand(transcript: string): {
  woke: boolean;
  command: string;
} {
  const clean = transcript.trim();
  if (!clean) return { woke: false, command: '' };
  const match = clean.match(WAKE_PHRASE_RE);
  if (!match) return { woke: false, command: '' };
  return { woke: true, command: (match[1] ?? '').trim() };
}

/**
 * Foreground-only local wake-word ("Hey NAVI") listener using browser SpeechRecognition.
 * Ordinary speech without the wake phrase is ignored locally and never transmitted.
 */
export function startWakeWordListener(callbacks: {
  lang?: string;
  onWakePhrase: (inlineCommand: string) => void;
  onError: (message: string, permissionDenied?: boolean) => void;
  onStatusChange: (active: boolean) => void;
}): (() => void) | null {
  if (!isSpeechRecognitionSupported()) {
    callbacks.onError(
      'Background wake-word listening is not supported in this browser. Use Push-to-Talk or text commands instead.'
    );
    return null;
  }

  const w = window as unknown as Record<string, new () => SpeechRecognitionInstance>;
  const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
  const recognition = new SpeechRec();
  recognition.lang = callbacks.lang ?? 'en-US';
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  let active = true;

  recognition.onresult = (event) => {
    const startIdx = event.resultIndex ?? 0;
    for (let i = startIdx; i < event.results.length; i++) {
      const res = event.results[i];
      if (!res?.isFinal) continue;
      const text = res[0]?.transcript ?? '';
      const parsed = extractWakeWordCommand(text);
      if (parsed.woke) {
        callbacks.onWakePhrase(parsed.command);
      }
    }
  };

  recognition.onerror = (event) => {
    if (event.error === 'aborted' || event.error === 'no-speech') return;
    const denied = event.error === 'not-allowed' || event.error === 'service-not-allowed';
    callbacks.onError(
      denied
        ? 'Microphone permission denied. Enable microphone access in browser settings or use text commands.'
        : `Voice wake-word listener error: ${event.error}`,
      denied
    );
    active = false;
    callbacks.onStatusChange(false);
  };

  recognition.onend = () => {
    if (active) {
      try {
        recognition.start();
        return;
      } catch {
        active = false;
      }
    }
    callbacks.onStatusChange(false);
  };

  try {
    recognition.start();
    callbacks.onStatusChange(true);
    return () => {
      active = false;
      try {
        recognition.stop();
      } catch {
        // ignore
      }
      callbacks.onStatusChange(false);
    };
  } catch {
    callbacks.onError('Could not start wake-word microphone listener.');
    callbacks.onStatusChange(false);
    return null;
  }
}
