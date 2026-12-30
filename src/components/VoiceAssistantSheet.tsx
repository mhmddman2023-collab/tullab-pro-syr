import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  ChevronDown,
  ChevronUp,
  Globe,
  GraduationCap,
  List,
  Loader2,
  MapPin,
  MessageSquarePlus,
  Mic,
  MicOff,
  Newspaper,
  Play,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  Tag,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { AiRobotIcon } from './AiRobotIcon';
import {
  getArabicTtsSnapshot,
  isArabicTtsReady,
  isWebAssemblySupported,
  loadArabicTtsEngine,
  logVoicePerf,
  playWavBlobOnSharedAudio,
  releaseSharedAudio,
  splitArabicSpeechChunks,
  stopSharedAudio,
  subscribeArabicTtsStatus,
  synthesizeArabicChunkWav,
  unlockSharedAudio,
  type EngineStage,
} from '../services/arabicTtsEngine';
import {
  buildWelcomeGreeting,
  extractFirstName,
  getVoiceQuickReplies,
  resolveLocalIntent,
  splitIntoSpeechSegments,
  type LocalIntentResponse,
  type RobotState,
} from '../services/voiceAssistantIntents';
import {
  detectAssistantSearchIntent,
  executeAssistantSearch,
  getQuickActionSearchRequest,
  type AssistantSearchCard,
  type AssistantSearchRequest,
} from '../services/voiceAssistantSearch';
import type { Language, RouteId } from '../types';

type RecognitionSupport =
  | 'checking'
  | 'local_ready'
  | 'unsupported'
  | 'local_unverified'
  | 'lang_unavailable';

type VoiceStatus = 'ready' | 'missing_ar' | 'missing_en' | 'unavailable';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  route?: RouteId;
  routeLabel?: string;
  cards?: AssistantSearchCard[];
  isSearching?: boolean;
  searchStatus?: 'ok' | 'empty' | 'error' | 'unavailable';
  showLangToggle?: boolean;
}

interface SavedConversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  lastIntentId: string | null;
  createdAt: number;
}

interface MinimalSpeechRecognitionEvent {
  results: ArrayLike<{ 0?: { transcript?: string }; isFinal?: boolean }>;
}

interface MinimalSpeechRecognitionErrorEvent {
  error?: string;
}

interface MinimalSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: MinimalSpeechRecognitionErrorEvent) => void) | null;
  onresult: ((event: MinimalSpeechRecognitionEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface MinimalSpeechRecognitionCtor {
  new (): MinimalSpeechRecognition;
  available?: (options: { langs: string[]; processLocally?: boolean }) => Promise<string>;
}

function getSpeechRecognitionCtor(): MinimalSpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: MinimalSpeechRecognitionCtor;
    webkitSpeechRecognition?: MinimalSpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function hasSpeechSynthesis(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

const NOVELTY_VOICE_TOKENS = [
  'albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'deranged',
  'fred', 'good news', 'hysterical', 'junior', 'kathy', 'organ', 'pipe organ', 'ralph',
  'trinoids', 'whisper', 'wobble', 'zarvox', 'superstar', 'jester',
];

function isNoveltyVoice(voice: SpeechSynthesisVoice): boolean {
  const name = voice.name.toLowerCase();
  return NOVELTY_VOICE_TOKENS.some((token) => name.includes(token));
}

function selectBestSystemVoice(
  voices: SpeechSynthesisVoice[],
  lang: Language
): SpeechSynthesisVoice | null {
  const prefix = lang === 'ar' ? 'ar' : 'en';
  const candidates = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  if (candidates.length === 0) return null;
  const preferredLocales =
    lang === 'ar' ? ['ar-sy', 'ar-sa', 'ar-eg', 'ar-ae', 'ar'] : ['en-us', 'en-gb', 'en'];
  const score = (v: SpeechSynthesisVoice): number => {
    const vLang = v.lang.toLowerCase();
    const vName = v.name.toLowerCase();
    let s = 0;
    if (!isNoveltyVoice(v)) s += 100;
    if (v.localService) s += 30;
    const localeIdx = preferredLocales.findIndex((loc) => vLang === loc || vLang.startsWith(loc));
    if (localeIdx !== -1) s += (preferredLocales.length - localeIdx) * 8;
    if (vName.includes('enhanced') || vName.includes('natural') || vName.includes('premium')) s += 10;
    if (v.default) s += 4;
    return s;
  };
  return [...candidates].sort((a, b) => score(b) - score(a))[0];
}

function selectFallbackSystemVoice(
  voices: SpeechSynthesisVoice[],
  lang: Language
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;
  const standardVoices = voices.filter((v) => !isNoveltyVoice(v));
  const pool = standardVoices.length > 0 ? standardVoices : voices;
  const secondaryPrefix = lang === 'ar' ? 'en' : 'ar';
  const score = (v: SpeechSynthesisVoice): number => {
    const vLang = v.lang.toLowerCase();
    const vName = v.name.toLowerCase();
    let s = 0;
    if (v.default) s += 40;
    if (v.localService) s += 25;
    if (vLang.startsWith(secondaryPrefix)) s += 12;
    if (vName.includes('enhanced') || vName.includes('natural') || vName.includes('premium')) s += 8;
    return s;
  };
  return [...pool].sort((a, b) => score(b) - score(a))[0] || null;
}

const VOICE_MUTED_KEY = 'tp-voice-muted';

function readSessionVoiceMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(VOICE_MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSessionVoiceMuted(muted: boolean): void {
  try {
    window.sessionStorage.setItem(VOICE_MUTED_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function greetingStorageKey(userId: string | undefined, lang: Language): string {
  return `tp-voice-greeted:${userId || 'guest'}:${lang}`;
}

function readGreetedFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeGreetedFlag(key: string): void {
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // Ignore storage errors
  }
}

const MAX_SAVED_CONVERSATIONS = 15;

function conversationsStorageKey(userId: string | undefined, lang: Language): string {
  return `tp-voice-conversations:${userId || 'guest'}:${lang}`;
}

function readSavedConversations(key: string): SavedConversation[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (c): c is SavedConversation =>
          c && typeof c.id === 'string' && typeof c.title === 'string' && Array.isArray(c.messages)
      )
      .slice(0, MAX_SAVED_CONVERSATIONS);
  } catch {
    return [];
  }
}

function writeSavedConversations(key: string, list: SavedConversation[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(list.slice(0, MAX_SAVED_CONVERSATIONS)));
  } catch {
    // Ignore storage quota errors
  }
}

function renderCardIcon(kind: AssistantSearchCard['kind']) {
  switch (kind) {
    case 'university':
      return <GraduationCap className="w-4 h-4 text-[#4F2987] dark:text-[#E4C981]" />;
    case 'offer':
      return <Tag className="w-4 h-4 text-[#4F2987] dark:text-[#E4C981]" />;
    case 'news':
      return <Newspaper className="w-4 h-4 text-[#4F2987] dark:text-[#E4C981]" />;
    default:
      return <Building2 className="w-4 h-4 text-[#4F2987] dark:text-[#E4C981]" />;
  }
}

interface VoiceAssistantSheetProps {
  open: boolean;
  onClose: () => void;
}

export function VoiceAssistantSheet({ open, onClose }: VoiceAssistantSheetProps) {
  const {
    t,
    lang,
    setLang,
    navigate,
    openOffers,
    openDirectory,
    openUniversities,
    governorates,
    universities,
    faculties,
  } = useApp();
  const { session, user, profile, isAuthenticated } = useAuth();
  const hasValidSession = Boolean(isAuthenticated && session?.user?.id);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const [robotState, setRobotState] = useState<RobotState>('idle');
  const [boundaryPulse, setBoundaryPulse] = useState(false);

  // In-app Arabic neural TTS engine state
  const [engineStage, setEngineStage] = useState<EngineStage>(getArabicTtsSnapshot().stage);
  const [engineProgress, setEngineProgress] = useState<number | null>(
    getArabicTtsSnapshot().progress
  );
  const [generatingAudio, setGeneratingAudio] = useState(false);
  const [fallbackActive, setFallbackActive] = useState(false);

  // Separate session-persistent voice visibility toggle (Hide/Show Assistant Voice)
  const [voiceMuted, setVoiceMuted] = useState<boolean>(readSessionVoiceMuted);
  const voiceMutedRef = useRef<boolean>(voiceMuted);

  // Compact Quick Menu ("قائمة / Menu")
  const [menuOpen, setMenuOpen] = useState(false);
  const menuOpenRef = useRef(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  // SpeechSynthesis fallback / English voice state
  const [recognitionSupport, setRecognitionSupport] = useState<RecognitionSupport>('checking');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsSupported, setTtsSupported] = useState<boolean>(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>('unavailable');

  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [blockedText, setBlockedText] = useState<string | null>(null);
  const [mutedRepeatNotice, setMutedRepeatNotice] = useState(false);
  const [inputText, setInputText] = useState('');
  const [conversations, setConversations] = useState<SavedConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [lastAssistantText, setLastAssistantText] = useState<string | null>(null);
  const [lastIntentId, setLastIntentId] = useState<string | null>(null);
  const [lastErrorAction, setLastErrorAction] = useState<'speak' | 'listen' | null>(null);
  const [isSearchingDb, setIsSearchingDb] = useState(false);

  const recognitionRef = useRef<MinimalSpeechRecognition | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const startWatchdogRef = useRef<number | null>(null);
  const boundaryTimerRef = useRef<number | null>(null);
  const mutedNoticeTimerRef = useRef<number | null>(null);
  const speakDelayTimerRef = useRef<number | null>(null);
  const resumePulseRef = useRef<number | null>(null);
  const speechSessionRef = useRef(0);
  const searchSessionRef = useRef(0);
  const greetedInSessionRef = useRef<string | null>(null);
  const hydratedConvKeyRef = useRef<string | null>(null);
  const lastSubmitRef = useRef<{ query: string; at: number } | null>(null);
  const queryCountRef = useRef(0);
  const pendingSendAtRef = useRef<number | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);
  const activeSessionUserIdRef = useRef<string | null>(session?.user?.id ?? null);

  const targetLangTag = lang === 'ar' ? 'ar-SA' : 'en-US';
  const quickReplies = getVoiceQuickReplies(lang);
  const inAppArabicSupported = isWebAssemblySupported();

  useEffect(() => {
    voiceMutedRef.current = voiceMuted;
  }, [voiceMuted]);

  useEffect(() => {
    menuOpenRef.current = menuOpen;
  }, [menuOpen]);

  const clearTimers = useCallback(() => {
    if (startWatchdogRef.current !== null) {
      window.clearTimeout(startWatchdogRef.current);
      startWatchdogRef.current = null;
    }
    if (boundaryTimerRef.current !== null) {
      window.clearTimeout(boundaryTimerRef.current);
      boundaryTimerRef.current = null;
    }
    if (mutedNoticeTimerRef.current !== null) {
      window.clearTimeout(mutedNoticeTimerRef.current);
      mutedNoticeTimerRef.current = null;
    }
    if (speakDelayTimerRef.current !== null) {
      window.clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }
    if (resumePulseRef.current !== null) {
      window.clearInterval(resumePulseRef.current);
      resumePulseRef.current = null;
    }
  }, []);

  const stopSpeech = useCallback((): boolean => {
    speechSessionRef.current += 1;
    activeUtteranceRef.current = null;
    if (startWatchdogRef.current !== null) {
      window.clearTimeout(startWatchdogRef.current);
      startWatchdogRef.current = null;
    }
    if (boundaryTimerRef.current !== null) {
      window.clearTimeout(boundaryTimerRef.current);
      boundaryTimerRef.current = null;
    }
    if (speakDelayTimerRef.current !== null) {
      window.clearTimeout(speakDelayTimerRef.current);
      speakDelayTimerRef.current = null;
    }
    if (resumePulseRef.current !== null) {
      window.clearInterval(resumePulseRef.current);
      resumePulseRef.current = null;
    }
    stopSharedAudio();
    if (mountedRef.current) {
      setBoundaryPulse(false);
      setGeneratingAudio(false);
    }
    let didCancelSynth = false;
    if (hasSpeechSynthesis()) {
      try {
        const synth = window.speechSynthesis;
        if (synth.speaking || synth.pending || synth.paused) {
          synth.cancel();
          didCancelSynth = true;
        }
      } catch {
        // Ignore browser cancel errors
      }
    }
    return didCancelSynth;
  }, []);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
    }
  }, []);

  const stopAll = useCallback(
    (options?: { releaseAudio?: boolean }) => {
      searchSessionRef.current += 1;
      clearTimers();
      stopListening();
      stopSpeech();
      if (options?.releaseAudio) {
        releaseSharedAudio();
      }
      if (mountedRef.current) {
        setRobotState('idle');
        setBoundaryPulse(false);
        setGeneratingAudio(false);
        setIsSearchingDb(false);
      }
    },
    [clearTimers, stopListening, stopSpeech]
  );

  // Immediately terminate speech, listening, and assistant UI if the Supabase Auth session ends or changes
  useEffect(() => {
    const currentUserId = session?.user?.id ?? null;
    const prevUserId = activeSessionUserIdRef.current;
    activeSessionUserIdRef.current = currentUserId;
    if (!currentUserId && (prevUserId || open)) {
      hydratedConvKeyRef.current = null;
      greetedInSessionRef.current = null;
      stopAll({ releaseAudio: true });
      if (open) {
        onCloseRef.current();
      }
    } else if (prevUserId && currentUserId && prevUserId !== currentUserId) {
      hydratedConvKeyRef.current = null;
      greetedInSessionRef.current = null;
      stopAll({ releaseAudio: true });
    }
  }, [session?.user?.id, open, stopAll]);

  // Close compact Quick Menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (ev: MouseEvent | TouchEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(ev.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [menuOpen]);

  // Load device SpeechSynthesis voices (for English mode & secondary Arabic fallback)
  useEffect(() => {
    if (!hasSpeechSynthesis()) {
      setTtsSupported(false);
      setVoiceStatus('unavailable');
      return;
    }
    setTtsSupported(true);

    const loadVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (mountedRef.current && Array.isArray(list)) {
          setVoices(list);
        }
      } catch {
        // Ignore getVoices errors
      }
    };

    loadVoices();
    const synth = window.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', loadVoices);
    }
    const retry1 = window.setTimeout(loadVoices, 350);
    const retry2 = window.setTimeout(loadVoices, 1000);

    return () => {
      window.clearTimeout(retry1);
      window.clearTimeout(retry2);
      if (typeof synth.removeEventListener === 'function') {
        synth.removeEventListener('voiceschanged', loadVoices);
      }
    };
  }, [open]);

  useEffect(() => {
    if (!ttsSupported) {
      setVoiceStatus('unavailable');
      return;
    }
    const match = selectBestSystemVoice(voices, lang);
    if (match) {
      setVoiceStatus('ready');
    } else if (voices.length > 0) {
      setVoiceStatus(lang === 'ar' ? 'missing_ar' : 'missing_en');
    } else {
      setVoiceStatus('ready');
    }
  }, [ttsSupported, voices, lang]);

  // Check strict local-only SpeechRecognition support
  useEffect(() => {
    mountedRef.current = true;
    if (!open) {
      setMenuOpen(false);
      stopAll();
      return;
    }

    setVoiceError(null);
    setBlockedText(null);
    setLastErrorAction(null);

    const ctor = getSpeechRecognitionCtor();
    if (!ctor) {
      setRecognitionSupport('unsupported');
      return;
    }
    if (typeof ctor.available !== 'function') {
      setRecognitionSupport('local_unverified');
      return;
    }

    let cancelled = false;
    setRecognitionSupport('checking');
    const langCandidates = lang === 'ar' ? ['ar-SY', 'ar-SA', 'ar'] : ['en-US', 'en-GB', 'en'];

    ctor
      .available({ langs: langCandidates, processLocally: true })
      .then((status) => {
        if (cancelled || !mountedRef.current) return;
        setRecognitionSupport(status === 'available' ? 'local_ready' : 'lang_unavailable');
      })
      .catch(() => {
        if (cancelled || !mountedRef.current) return;
        setRecognitionSupport('local_unverified');
      });

    return () => {
      cancelled = true;
    };
  }, [open, lang, stopAll]);

  // Subscribe to live voice engine stage snapshots
  useEffect(() => {
    return subscribeArabicTtsStatus((snap) => {
      if (!mountedRef.current) return;
      setEngineStage(snap.stage);
      setEngineProgress(snap.progress);
      if (snap.stage === 'ready') {
        setFallbackActive(false);
      }
    });
  }, []);

  // Preload the in-app Arabic voice model once in background worker when sheet opens for an authenticated student
  useEffect(() => {
    if (!open || !hasValidSession) return;
    if (lang !== 'ar' || !inAppArabicSupported || isArabicTtsReady()) return;
    const tOpen = performance.now();
    void loadArabicTtsEngine()
      .then(() => {
        logVoicePerf('sheet_engine_ready', {
          elapsedMs: Math.round(performance.now() - tOpen),
        });
      })
      .catch(() => {
        // Status already updated via subscription
      });
  }, [open, hasValidSession, lang, inAppArabicSupported]);

  // Secondary fallback: browser SpeechSynthesis (used for English mode or if in-app Arabic fails)
  const speakWithSystemFallback = useCallback(
    (
      text: string,
      options?: { isAuto?: boolean; isArabicFallback?: boolean; cancelledJustNow?: boolean }
    ) => {
      if (voiceMutedRef.current || !activeSessionUserIdRef.current) return;
      const cleaned = text.trim();
      if (!cleaned) return;

      if (!hasSpeechSynthesis()) {
        setVoiceError(t.voice.ttsUnavailable);
        setLastErrorAction(null);
        setRobotState('error');
        return;
      }

      const synth = window.speechSynthesis;
      setVoiceError(null);
      setBlockedText(null);
      setLastErrorAction(null);
      if (options?.isArabicFallback) {
        setFallbackActive(true);
      }

      const availableVoices = synth.getVoices();
      const matchingVoice = selectBestSystemVoice(availableVoices, lang);
      const fallbackVoice = matchingVoice ? null : selectFallbackSystemVoice(availableVoices, lang);
      const sessionId = speechSessionRef.current;
      const segments = splitIntoSpeechSegments(cleaned);
      let index = 0;
      let startedOnce = false;
      let triedFallbackVoice = false;

      const clearResumePulse = () => {
        if (resumePulseRef.current !== null) {
          window.clearInterval(resumePulseRef.current);
          resumePulseRef.current = null;
        }
      };

      const speakSegment = (segmentText: string, mode: 'matched' | 'default' | 'fallback') => {
        if (
          !mountedRef.current ||
          speechSessionRef.current !== sessionId ||
          voiceMutedRef.current ||
          !activeSessionUserIdRef.current
        ) {
          return;
        }

        try {
          if (synth.paused) {
            try {
              synth.resume();
            } catch {
              // Ignore resume errors
            }
          }

          const utterance = new window.SpeechSynthesisUtterance(segmentText);
          utterance.volume = 1;
          utterance.pitch = 1;
          utterance.rate = 1.0;

          if (mode === 'matched' && matchingVoice) {
            utterance.voice = matchingVoice;
            utterance.lang = matchingVoice.lang;
          } else if (mode === 'fallback' && fallbackVoice) {
            utterance.voice = fallbackVoice;
            utterance.lang = fallbackVoice.lang;
          } else {
            utterance.lang = targetLangTag;
          }

          utterance.onstart = () => {
            if (!mountedRef.current || speechSessionRef.current !== sessionId) return;
            startedOnce = true;
            if (startWatchdogRef.current !== null) {
              window.clearTimeout(startWatchdogRef.current);
              startWatchdogRef.current = null;
            }
            if (pendingSendAtRef.current !== null && index === 1) {
              logVoicePerf('send_to_first_audio', {
                ms: Math.round(performance.now() - pendingSendAtRef.current),
                queryNum: queryCountRef.current,
              });
              pendingSendAtRef.current = null;
            }
            setBlockedText(null);
            setVoiceError(null);
            setLastErrorAction(null);
            setRobotState('speaking');
            // Workaround for Chrome/Android & iOS Safari silently pausing utterances longer than ~14s
            clearResumePulse();
            resumePulseRef.current = window.setInterval(() => {
              if (!mountedRef.current || speechSessionRef.current !== sessionId) {
                clearResumePulse();
                return;
              }
              try {
                if (synth.speaking && synth.paused) synth.resume();
              } catch {
                clearResumePulse();
              }
            }, 8000);
          };

          utterance.onboundary = () => {
            if (!mountedRef.current || speechSessionRef.current !== sessionId) return;
            setBoundaryPulse(true);
            if (boundaryTimerRef.current !== null) {
              window.clearTimeout(boundaryTimerRef.current);
            }
            boundaryTimerRef.current = window.setTimeout(() => {
              if (mountedRef.current) setBoundaryPulse(false);
            }, 130);
          };

          utterance.onend = () => {
            if (!mountedRef.current || speechSessionRef.current !== sessionId) return;
            activeUtteranceRef.current = null;
            clearResumePulse();
            if (boundaryTimerRef.current !== null) {
              window.clearTimeout(boundaryTimerRef.current);
              boundaryTimerRef.current = null;
            }
            setBoundaryPulse(false);
            if (index < segments.length && !voiceMutedRef.current && activeSessionUserIdRef.current) {
              speakSegment(segments[index++], mode);
            } else {
              setRobotState('idle');
            }
          };

          utterance.onerror = (ev) => {
            if (!mountedRef.current || speechSessionRef.current !== sessionId) return;
            activeUtteranceRef.current = null;
            clearResumePulse();
            if (startWatchdogRef.current !== null) {
              window.clearTimeout(startWatchdogRef.current);
              startWatchdogRef.current = null;
            }
            setBoundaryPulse(false);
            const errCode = (ev as unknown as { error?: string })?.error || '';
            if (errCode === 'canceled' || errCode === 'interrupted') {
              setRobotState('idle');
              return;
            }
            if (errCode === 'not-allowed') {
              setBlockedText(cleaned);
              setRobotState('idle');
              return;
            }
            if (mode === 'default' && fallbackVoice && !triedFallbackVoice) {
              triedFallbackVoice = true;
              speakSegment(segmentText, 'fallback');
              return;
            }
            setVoiceError(t.voice.ttsError);
            setLastErrorAction('speak');
            setRobotState('error');
          };

          activeUtteranceRef.current = utterance;
          synth.speak(utterance);

          if (!startedOnce) {
            if (startWatchdogRef.current !== null) {
              window.clearTimeout(startWatchdogRef.current);
            }
            startWatchdogRef.current = window.setTimeout(() => {
              startWatchdogRef.current = null;
              if (!mountedRef.current || speechSessionRef.current !== sessionId || startedOnce) {
                return;
              }
              stopSpeech();
              setRobotState('idle');
              setBlockedText(cleaned);
            }, options?.isAuto ? 4000 : 6000);
          }
        } catch {
          activeUtteranceRef.current = null;
          clearResumePulse();
          setBoundaryPulse(false);
          setVoiceError(t.voice.ttsError);
          setLastErrorAction('speak');
          setRobotState('error');
        }
      };

      const startFirstSegment = () => {
        if (!mountedRef.current || speechSessionRef.current !== sessionId || voiceMutedRef.current) {
          return;
        }
        const firstSegment = segments[index++];
        if (!firstSegment) return;
        speakSegment(firstSegment, matchingVoice ? 'matched' : 'default');
      };

      // Chrome/Android & Safari can drop a new utterance if speak() runs synchronously right after cancel()
      if (options?.cancelledJustNow) {
        if (speakDelayTimerRef.current !== null) {
          window.clearTimeout(speakDelayTimerRef.current);
        }
        speakDelayTimerRef.current = window.setTimeout(() => {
          speakDelayTimerRef.current = null;
          startFirstSegment();
        }, 60);
      } else {
        startFirstSegment();
      }
    },
    [lang, stopSpeech, targetLangTag, t.voice.ttsError, t.voice.ttsUnavailable]
  );

  // Primary speech entrypoint: respects Hide/Show Assistant Voice toggle and Supabase session cleanly
  const speakText = useCallback(
    (text: string, options?: { isAuto?: boolean }) => {
      if (!activeSessionUserIdRef.current) return;
      const cleaned = text.trim();
      if (!cleaned) return;
      if (voiceMutedRef.current) {
        return;
      }

      if (!options?.isAuto) {
        unlockSharedAudio();
      }

      const cancelledJustNow = stopSpeech();
      setVoiceError(null);
      setBlockedText(null);
      setLastErrorAction(null);
      setMutedRepeatNotice(false);

      if (lang !== 'ar') {
        setFallbackActive(false);
        speakWithSystemFallback(cleaned, { isAuto: options?.isAuto, cancelledJustNow });
        return;
      }

      if (!inAppArabicSupported) {
        speakWithSystemFallback(cleaned, {
          isAuto: options?.isAuto,
          isArabicFallback: true,
          cancelledJustNow,
        });
        return;
      }

      const chunks = splitArabicSpeechChunks(cleaned);
      if (chunks.length === 0) return;

      const sessionId = speechSessionRef.current;
      setFallbackActive(false);
      setGeneratingAudio(true);

      const playChain = async () => {
        try {
          let nextChunkPromise: Promise<Blob> | null = synthesizeArabicChunkWav(chunks[0]);

          for (let i = 0; i < chunks.length; i++) {
            const wavBlob = await nextChunkPromise!;
            if (!mountedRef.current || speechSessionRef.current !== sessionId || voiceMutedRef.current) {
              return;
            }

            setGeneratingAudio(false);

            // Prefetch next segment in parallel inside the Worker for smooth, gap-free transitions
            if (i + 1 < chunks.length) {
              nextChunkPromise = synthesizeArabicChunkWav(chunks[i + 1]).catch(
                () => new Blob([], { type: 'audio/wav' })
              );
            } else {
              nextChunkPromise = null;
            }

            if (wavBlob.size === 0) {
              throw new Error('EMPTY_CHUNK_WAV');
            }

            const playbackOutcome = await new Promise<'ended' | 'blocked' | 'error'>((resolve) => {
              if (!mountedRef.current || speechSessionRef.current !== sessionId || voiceMutedRef.current) {
                resolve('ended');
                return;
              }
              playWavBlobOnSharedAudio(wavBlob, {
                onPlaying: () => {
                  if (!mountedRef.current || speechSessionRef.current !== sessionId) return;
                  if (pendingSendAtRef.current !== null && i === 0) {
                    logVoicePerf('send_to_first_audio', {
                      ms: Math.round(performance.now() - pendingSendAtRef.current),
                      queryNum: queryCountRef.current,
                    });
                    pendingSendAtRef.current = null;
                  }
                  setBlockedText(null);
                  setVoiceError(null);
                  setLastErrorAction(null);
                  setRobotState('speaking');
                },
                onEnded: () => resolve('ended'),
                onBlocked: () => resolve('blocked'),
                onError: () => resolve('error'),
              });
            });

            if (!mountedRef.current || speechSessionRef.current !== sessionId || voiceMutedRef.current) {
              return;
            }

            if (playbackOutcome === 'blocked') {
              setRobotState('idle');
              setGeneratingAudio(false);
              setBlockedText(cleaned);
              return;
            }
            if (playbackOutcome === 'error') {
              throw new Error('AUDIO_PLAYBACK_FAILED');
            }
          }

          if (mountedRef.current && speechSessionRef.current === sessionId) {
            setGeneratingAudio(false);
            setRobotState('idle');
          }
        } catch {
          if (!mountedRef.current || speechSessionRef.current !== sessionId || voiceMutedRef.current) {
            return;
          }
          setGeneratingAudio(false);
          setRobotState('idle');
          if (hasSpeechSynthesis()) {
            speakWithSystemFallback(cleaned, { isAuto: options?.isAuto, isArabicFallback: true });
          } else {
            setVoiceError(t.voice.ttsError);
            setLastErrorAction('speak');
            setRobotState('error');
          }
        }
      };

      void playChain();
    },
    [inAppArabicSupported, lang, speakWithSystemFallback, stopSpeech, t.voice.ttsError]
  );

  // Hydrate saved conversations & personalized greeting (authenticated students only)
  useEffect(() => {
    if (!open || !hasValidSession || !user) return;

    const meta = (user?.user_metadata || {}) as Record<string, unknown>;
    const rawFullName =
      profile?.full_name?.trim() ||
      (typeof meta.full_name === 'string' ? meta.full_name.trim() : '');
    const firstName = extractFirstName(rawFullName);
    const convKey = conversationsStorageKey(user?.id, lang);

    if (hydratedConvKeyRef.current !== convKey) {
      hydratedConvKeyRef.current = convKey;
      const saved = readSavedConversations(convKey);

      if (saved.length > 0) {
        setConversations(saved);
        const latest = saved[0];
        setActiveConvId(latest.id);
        setMessages(latest.messages);
        setLastIntentId(latest.lastIntentId ?? null);
        const lastAssistant = [...latest.messages].reverse().find((m) => m.role === 'assistant');
        setLastAssistantText(lastAssistant?.text ?? null);
        setDeleteConfirmOpen(false);
        return;
      }

      const greeting = buildWelcomeGreeting(lang, firstName);
      const initialConv: SavedConversation = {
        id: `conv-${Date.now()}`,
        title: `${t.voice.conversationDefaultTitle} 1`,
        messages: [{ id: `greet-${Date.now()}`, role: 'assistant', text: greeting }],
        lastIntentId: null,
        createdAt: Date.now(),
      };
      setConversations([initialConv]);
      setActiveConvId(initialConv.id);
      setMessages(initialConv.messages);
      setLastIntentId(null);
      setLastAssistantText(greeting);
      setDeleteConfirmOpen(false);
      writeSavedConversations(convKey, [initialConv]);

      const key = greetingStorageKey(user?.id, lang);
      if (greetedInSessionRef.current !== key && !readGreetedFlag(key)) {
        greetedInSessionRef.current = key;
        writeGreetedFlag(key);
        if (!voiceMutedRef.current && ((lang === 'ar' && inAppArabicSupported) || hasSpeechSynthesis())) {
          speakText(greeting, { isAuto: true });
        }
      }
      return;
    }

    if (firstName && messages.length === 1 && messages[0].id.startsWith('greet-')) {
      const personalized = buildWelcomeGreeting(lang, firstName);
      if (messages[0].text !== personalized) {
        setMessages([{ ...messages[0], text: personalized }]);
        setLastAssistantText(personalized);
      }
    }
  }, [open, hasValidSession, user, profile?.full_name, lang, inAppArabicSupported, speakText, t.voice.conversationDefaultTitle, messages]);

  // Persist active conversation messages (skip transient searching placeholders)
  useEffect(() => {
    if (!activeConvId) return;
    if (messages.some((m) => m.isSearching)) return;
    const convKey = conversationsStorageKey(user?.id, lang);
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === activeConvId);
      if (idx === -1) return prev;
      const current = prev[idx];
      const firstUserMsg = messages.find((m) => m.role === 'user')?.text?.trim();
      const nextTitle = firstUserMsg ? firstUserMsg.slice(0, 28) : current.title;
      if (
        current.messages === messages &&
        current.lastIntentId === lastIntentId &&
        current.title === nextTitle
      ) {
        return prev;
      }
      const updated = prev.map((c) =>
        c.id === activeConvId ? { ...c, title: nextTitle, messages, lastIntentId } : c
      );
      writeSavedConversations(convKey, updated);
      return updated;
    });
  }, [activeConvId, messages, lastIntentId, user?.id, lang]);

  // Cancel speech/mic cleanly on tab background, pagehide, or Escape
  // NOTE: onClose is stored in onCloseRef so parent re-renders NEVER trigger stopAll() mid-speech!
  useEffect(() => {
    if (!open) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stopAll();
      }
    };
    const handlePageHide = () => stopAll();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (menuOpenRef.current) {
          setMenuOpen(false);
          return;
        }
        stopAll();
        onCloseRef.current();
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('keydown', onKeyDown);
      stopAll();
    };
  }, [open, stopAll]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      stopAll({ releaseAudio: true });
    };
  }, [stopAll]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, robotState]);

  // Shared executor for both free-form queries and Quick Menu actions
  const processQuery = useCallback(
    (query: string, options?: { quickId?: string }) => {
      if (!activeSessionUserIdRef.current) return;
      const cleaned = query.trim();
      if (!cleaned) return;

      const tSend = performance.now();
      const nowMs = Date.now();
      if (
        !options?.quickId &&
        lastSubmitRef.current &&
        lastSubmitRef.current.query === cleaned &&
        nowMs - lastSubmitRef.current.at < 400
      ) {
        return;
      }
      lastSubmitRef.current = { query: cleaned, at: nowMs };
      queryCountRef.current += 1;
      pendingSendAtRef.current = tSend;

      if (!voiceMutedRef.current) {
        unlockSharedAudio();
      }
      stopListening();
      stopSpeech();
      searchSessionRef.current += 1;
      const mySearchSession = searchSessionRef.current;

      setVoiceError(null);
      setBlockedText(null);
      setLastErrorAction(null);
      setMutedRepeatNotice(false);
      setIsSearchingDb(false);

      // 1. Check whether this request should fetch real records from Supabase
      const searchReq: AssistantSearchRequest | null = options?.quickId
        ? getQuickActionSearchRequest(options.quickId)
        : detectAssistantSearchIntent(cleaned, governorates, lang);

      if (searchReq) {
        const ackId = `a-${nowMs + 1}`;
        setLastIntentId(searchReq.domain);
        // Immediate <5ms acknowledgement while live query executes
        setMessages((prev) => [
          ...prev,
          { id: `u-${nowMs}`, role: 'user', text: cleaned },
          {
            id: ackId,
            role: 'assistant',
            text: t.voice.searchingNow,
            isSearching: true,
          },
        ]);
        setIsSearchingDb(true);
        setRobotState('thinking');

        logVoicePerf('send_to_ack', {
          ms: Math.round(performance.now() - tSend),
          domain: searchReq.domain,
        });

        void executeAssistantSearch(searchReq, {
          lang,
          universities,
          governorates,
          faculties,
        }).then((outcome) => {
          if (!mountedRef.current || searchSessionRef.current !== mySearchSession) return;
          setIsSearchingDb(false);
          setRobotState('idle');

          setMessages((prev) =>
            prev.map((m) =>
              m.id === ackId
                ? {
                    ...m,
                    text: outcome.reply,
                    route: outcome.route,
                    routeLabel: outcome.routeLabel,
                    cards: outcome.cards,
                    isSearching: false,
                    searchStatus: outcome.status,
                  }
                : m
            )
          );
          setLastAssistantText(outcome.spokenSummary);

          logVoicePerf('db_search_complete', {
            domain: outcome.domain,
            status: outcome.status,
            dbMs: outcome.durationMs,
            totalMs: Math.round(performance.now() - tSend),
            count: outcome.totalCount,
          });

          if (!voiceMutedRef.current) {
            speakText(outcome.spokenSummary);
          }
        });
        return;
      }

      // 2. Synchronous local FAQ / guidance lookup (<1ms, zero network wait)
      const result: LocalIntentResponse = resolveLocalIntent(cleaned, lang, lastIntentId);
      if (result.intentId !== 'fallback' && result.intentId !== 'empty') {
        setLastIntentId(result.intentId);
      }

      setMessages((prev) => [
        ...prev,
        { id: `u-${nowMs}`, role: 'user', text: cleaned },
        {
          id: `a-${nowMs + 1}`,
          role: 'assistant',
          text: result.reply,
          route: result.route,
          routeLabel: result.routeLabel,
          showLangToggle: result.intentId === 'language' || options?.quickId === 'language',
        },
      ]);
      setLastAssistantText(result.reply);

      logVoicePerf('send_to_text', {
        ms: Math.round(performance.now() - tSend),
        queryNum: queryCountRef.current,
      });

      // Immediately dispatch Worker TTS synthesis without waiting an extra animation frame
      if (!voiceMutedRef.current) {
        speakText(result.reply);
      }
    },
    [
      faculties,
      governorates,
      lang,
      lastIntentId,
      speakText,
      stopListening,
      stopSpeech,
      t.voice.searchingNow,
      universities,
    ]
  );

  const handleStartListening = () => {
    if (!activeSessionUserIdRef.current) return;
    if (recognitionSupport !== 'local_ready') return;
    if (recognitionRef.current) return;

    const ctor = getSpeechRecognitionCtor();
    if (!ctor) {
      setRecognitionSupport('unsupported');
      return;
    }

    stopSpeech();
    setVoiceError(null);
    setBlockedText(null);
    setLastErrorAction(null);

    try {
      const recognition = new ctor();
      recognition.lang = targetLangTag;
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.processLocally = true;

      let receivedResult = false;

      recognition.onstart = () => {
        if (mountedRef.current) setRobotState('listening');
      };

      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        if (transcript) {
          receivedResult = true;
          processQuery(transcript);
        }
      };

      recognition.onerror = (event) => {
        if (!mountedRef.current) return;
        const code = event.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceError(t.voice.micDenied);
          setLastErrorAction('listen');
        } else if (code === 'audio-capture') {
          setVoiceError(t.voice.micMissing);
          setLastErrorAction('listen');
        } else if (code === 'language-not-supported') {
          setRecognitionSupport('lang_unavailable');
          setVoiceError(t.voice.recognitionUnavailable);
          setLastErrorAction(null);
        } else if (code === 'no-speech' || code === 'aborted') {
          setRobotState('idle');
          return;
        } else {
          setVoiceError(t.voice.micError);
          setLastErrorAction('listen');
        }
        setRobotState('error');
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        if (mountedRef.current && !receivedResult) {
          setRobotState((prev) => (prev === 'listening' ? 'idle' : prev));
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setVoiceError(t.voice.micError);
      setLastErrorAction('listen');
      setRobotState('error');
    }
  };

  const handleNavigateRoute = (routeId: RouteId) => {
    stopAll();
    onClose();
    if (routeId === 'offers') {
      openOffers({ category: 'all' });
    } else if (routeId === 'directory') {
      openDirectory({ category: 'all' });
    } else if (routeId === 'universities') {
      openUniversities({ governorateId: 'all' });
    } else {
      navigate(routeId);
    }
  };

  const handleOpenCardDetails = (card: AssistantSearchCard) => {
    stopAll();
    onClose();
    if (card.kind === 'offer') {
      openOffers({
        category: card.offerCategory ?? 'all',
        selectedOfferId: card.id,
      });
    } else if (card.kind === 'business') {
      openDirectory({
        category: card.directoryCategory ?? 'all',
        selectedListingId: card.id,
      });
    } else if (card.kind === 'university') {
      openUniversities({
        governorateId: card.governorateId ?? 'all',
        searchQuery: card.title,
      });
    } else {
      navigate(card.route);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    const query = inputText;
    setInputText('');
    setMenuOpen(false);
    processQuery(query);
  };

  const handleQuickMenuSelect = (item: { id: string; query: string }) => {
    // Immediately close menu and run through the unified conversation flow
    setMenuOpen(false);
    processQuery(item.query, { quickId: item.id });
  };

  const handleToggleVoiceVisibility = () => {
    setVoiceMuted((prev) => {
      const next = !prev;
      voiceMutedRef.current = next;
      writeSessionVoiceMuted(next);
      if (next) {
        stopSpeech();
        setBlockedText(null);
        setRobotState((r) => (r === 'speaking' || r === 'thinking' ? 'idle' : r));
      } else {
        setMutedRepeatNotice(false);
        unlockSharedAudio();
      }
      return next;
    });
  };

  const handleRepeatResponse = () => {
    if (!lastAssistantText) return;
    if (voiceMutedRef.current) {
      setMutedRepeatNotice(true);
      if (mutedNoticeTimerRef.current !== null) {
        window.clearTimeout(mutedNoticeTimerRef.current);
      }
      mutedNoticeTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) setMutedRepeatNotice(false);
      }, 3200);
      return;
    }
    speakText(lastAssistantText);
  };

  const getCurrentFirstName = useCallback((): string => {
    const meta = (user?.user_metadata || {}) as Record<string, unknown>;
    const rawFullName =
      profile?.full_name?.trim() ||
      (typeof meta.full_name === 'string' ? meta.full_name.trim() : '');
    return user ? extractFirstName(rawFullName) : '';
  }, [user, profile?.full_name]);

  const handleNewConversation = useCallback(() => {
    stopAll();
    setMenuOpen(false);
    setDeleteConfirmOpen(false);
    setVoiceError(null);
    setBlockedText(null);
    setLastErrorAction(null);
    setFallbackActive(false);
    setMutedRepeatNotice(false);
    setInputText('');

    const greeting = buildWelcomeGreeting(lang, getCurrentFirstName());
    const now = Date.now();
    const newConv: SavedConversation = {
      id: `conv-${now}`,
      title: `${t.voice.conversationDefaultTitle} ${conversations.length + 1}`,
      messages: [{ id: `greet-${now}`, role: 'assistant', text: greeting }],
      lastIntentId: null,
      createdAt: now,
    };

    const convKey = conversationsStorageKey(user?.id, lang);
    setConversations((prev) => {
      const next = [newConv, ...prev].slice(0, MAX_SAVED_CONVERSATIONS);
      writeSavedConversations(convKey, next);
      return next;
    });
    setActiveConvId(newConv.id);
    setMessages(newConv.messages);
    setLastIntentId(null);
    setLastAssistantText(greeting);
  }, [stopAll, lang, getCurrentFirstName, t.voice.conversationDefaultTitle, conversations.length, user?.id]);

  const handleSelectConversation = useCallback(
    (convId: string) => {
      if (convId === activeConvId) return;
      const target = conversations.find((c) => c.id === convId);
      if (!target) return;
      stopAll();
      setMenuOpen(false);
      setDeleteConfirmOpen(false);
      setVoiceError(null);
      setBlockedText(null);
      setLastErrorAction(null);
      setActiveConvId(target.id);
      setMessages(target.messages);
      setLastIntentId(target.lastIntentId ?? null);
      const lastAssistant = [...target.messages].reverse().find((m) => m.role === 'assistant');
      setLastAssistantText(lastAssistant?.text ?? null);
    },
    [activeConvId, conversations, stopAll]
  );

  const handleConfirmDeleteConversation = useCallback(() => {
    stopAll();
    setDeleteConfirmOpen(false);
    setVoiceError(null);
    setBlockedText(null);
    setLastErrorAction(null);

    const convKey = conversationsStorageKey(user?.id, lang);
    const remaining = conversations.filter((c) => c.id !== activeConvId);

    if (remaining.length > 0) {
      writeSavedConversations(convKey, remaining);
      setConversations(remaining);
      const next = remaining[0];
      setActiveConvId(next.id);
      setMessages(next.messages);
      setLastIntentId(next.lastIntentId ?? null);
      const lastAssistant = [...next.messages].reverse().find((m) => m.role === 'assistant');
      setLastAssistantText(lastAssistant?.text ?? null);
      return;
    }

    const greeting = buildWelcomeGreeting(lang, getCurrentFirstName());
    const now = Date.now();
    const freshConv: SavedConversation = {
      id: `conv-${now}`,
      title: `${t.voice.conversationDefaultTitle} 1`,
      messages: [{ id: `greet-${now}`, role: 'assistant', text: greeting }],
      lastIntentId: null,
      createdAt: now,
    };
    writeSavedConversations(convKey, [freshConv]);
    setConversations([freshConv]);
    setActiveConvId(freshConv.id);
    setMessages(freshConv.messages);
    setLastIntentId(null);
    setLastAssistantText(greeting);
  }, [stopAll, user?.id, lang, conversations, activeConvId, getCurrentFirstName, t.voice.conversationDefaultTitle]);

  const handleEndConversation = () => {
    stopAll({ releaseAudio: true });
    setMenuOpen(false);
    setDeleteConfirmOpen(false);
    setBlockedText(null);
    setVoiceError(null);
    setFallbackActive(false);
    setMutedRepeatNotice(false);
  };

  const handleCloseKeepChat = () => {
    stopAll();
    setMenuOpen(false);
    setDeleteConfirmOpen(false);
    onClose();
  };

  if (!open || !hasValidSession) return null;

  const isDownloadingModel = lang === 'ar' && !voiceMuted && engineStage === 'downloading';
  const showExactDownloadPercent =
    isDownloadingModel &&
    typeof engineProgress === 'number' &&
    engineProgress > 0 &&
    engineProgress < 100;

  // Keep status clean and minimal — avoid verbose "Preparing answer / Generating Arabic voice" noise
  const statusText =
    robotState === 'listening'
      ? t.voice.listeningNow
      : robotState === 'speaking'
        ? t.voice.speakingNow
        : isSearchingDb
          ? t.voice.searchingNow
          : isDownloadingModel
            ? `${t.voice.loadingEngine}${showExactDownloadPercent ? ` (${engineProgress}%)` : ''}`
            : robotState === 'error'
              ? t.voice.errorState
              : voiceMuted
                ? t.voice.hideVoice
                : t.voice.idleReady;

  const recognitionUnavailable =
    recognitionSupport === 'unsupported' ||
    recognitionSupport === 'local_unverified' ||
    recognitionSupport === 'lang_unavailable';

  const canPlaySpeech = (lang === 'ar' && inAppArabicSupported) || ttsSupported;

  const showSystemVoiceWarning =
    !voiceMuted &&
    (fallbackActive ||
      (lang !== 'ar' && (voiceStatus === 'missing_en' || !ttsSupported)) ||
      (lang === 'ar' && !inAppArabicSupported && voiceStatus === 'missing_ar'));

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#140B24]/65 backdrop-blur-sm animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCloseKeepChat();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-assistant-title"
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] h-[90dvh] sm:h-[85dvh] flex flex-col tp-glass-strong rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden animate-sheet-up">
        {/* Header */}
        <div className="tp-hero-wallpaper px-4 py-3.5 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
              {robotState === 'listening' && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border-2 border-[#10B981]/70 tp-wave-ring-listen pointer-events-none"
                />
              )}
              {robotState === 'speaking' && !voiceMuted && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full border-2 border-[#E4C981]/80 tp-wave-ring-speak pointer-events-none"
                />
              )}
              <div
                className={`relative z-10 w-11 h-11 rounded-full flex items-center justify-center border transition-all ${
                  robotState === 'listening'
                    ? 'bg-[#ECFDF5] border-[#10B981]'
                    : robotState === 'speaking' && !voiceMuted
                      ? 'bg-[linear-gradient(145deg,#9A7FF0_0%,#7655D9_50%,#5B3AC2_100%)] border-[#E4C981]'
                      : robotState === 'error'
                        ? 'bg-[#FDF2F4] border-[#E11D48]'
                        : 'bg-[linear-gradient(145deg,#9A7FF0_0%,#7655D9_50%,#5B3AC2_100%)] border-[#E4C981]/60'
                } ${boundaryPulse && robotState === 'speaking' ? 'tp-boundary-pulse' : ''}`}
              >
                <AiRobotIcon size={34} state={robotState} />
              </div>
            </div>
            <div className="min-w-0">
              <h2 id="voice-assistant-title" className="text-sm sm:text-base font-extrabold truncate">
                {t.voice.title}
              </h2>
              <div className="flex items-center gap-1.5 text-[11px] text-white/85 truncate" role="status">
                {(isSearchingDb || isDownloadingModel) && (
                  <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                )}
                <span className="truncate">{statusText}</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCloseKeepChat}
            aria-label={t.voice.close}
            className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Honest first-time download progress bar ONLY when real network bytes arrive */}
        {showExactDownloadPercent && (
          <div className="px-4 py-1.5 bg-[#F4EFFB] dark:bg-[#241A38] border-b border-[#E7E2F1] dark:border-[#2C2244] shrink-0">
            <progress
              value={engineProgress!}
              max={100}
              aria-label={t.voice.loadingEngine}
              className="w-full h-1.5 rounded-full overflow-hidden accent-[#4F2987] dark:accent-[#E4C981]"
            />
          </div>
        )}

        {/* Saved Conversation Switcher */}
        {conversations.length > 1 && (
          <div className="px-4 pt-2.5 pb-1.5 border-b border-[#F0ECF7] dark:border-[#281F3D] bg-[#FAF9FC] dark:bg-[#140F20] shrink-0">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-[10px] font-bold text-[#6D6282] dark:text-[#ACA0C3] shrink-0 me-1">
                {t.voice.conversationsLabel}:
              </span>
              {conversations.map((conv) => {
                const isActive = conv.id === activeConvId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`min-h-[28px] max-w-[140px] px-2.5 rounded-lg text-[11px] font-semibold truncate shrink-0 cursor-pointer transition-colors border ${
                      isActive
                        ? 'bg-[#4F2987] text-white border-[#4F2987]'
                        : 'bg-white dark:bg-[#221936] text-[#4E4364] dark:text-[#C5BCD9] border-[#E2DAF0] dark:border-[#362B52] hover:border-[#4F2987]'
                    }`}
                  >
                    {conv.title}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Scrollable Conversation Area */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3">
          {/* Voice Hidden Notice */}
          {(voiceMuted || mutedRepeatNotice) && (
            <div className="rounded-xl bg-[#F4EFFB] dark:bg-[#261C3B] border border-[#DDD3F0] dark:border-[#3A2C59] px-3 py-2 text-[11px] font-medium text-[#4F2987] dark:text-[#E4C981] flex items-center gap-2">
              <VolumeX className="w-3.5 h-3.5 shrink-0" />
              <span>{t.voice.voiceMutedNotice}</span>
            </div>
          )}

          {/* One-Tap Audio Unlock Prompt */}
          {blockedText && !voiceMuted && (
            <div className="rounded-2xl bg-[#FEF7E6] dark:bg-[#312512] border border-[#F0D594] dark:border-[#644C1B] p-3 text-xs text-[#7A540E] dark:text-[#F4D992] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2 flex-1 min-w-0">
                <Volume2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{t.voice.ttsBlockedAutoplay}</span>
              </div>
              <button
                type="button"
                onClick={() => speakText(blockedText)}
                className="min-h-[34px] px-3 rounded-xl bg-[#E4C981] hover:bg-[#D4B46A] text-[#21103A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>{t.voice.tapToHear}</span>
              </button>
            </div>
          )}

          {/* Honest Fallback Notice */}
          {showSystemVoiceWarning && (
            <div className="rounded-2xl bg-[#FEF7E6] dark:bg-[#312512] border border-[#F0D594] dark:border-[#644C1B] p-3 text-xs text-[#7A540E] dark:text-[#F4D992] flex items-start gap-2 leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {!ttsSupported && !inAppArabicSupported
                  ? t.voice.ttsUnavailable
                  : fallbackActive && lang === 'ar'
                    ? t.voice.fallbackUsedNotice
                    : lang === 'ar'
                      ? t.voice.ttsNoArabicVoice
                      : t.voice.ttsNoEnglishVoice}
              </span>
            </div>
          )}

          {/* Voice Error + Retry */}
          {voiceError && (
            <div
              className="rounded-xl bg-[#FDF2F4] dark:bg-[#3A1922] border border-[#F0CCD5] dark:border-[#5D2735] p-3 text-xs font-semibold text-[#9E2242] dark:text-[#F5A8BA] flex flex-wrap items-center justify-between gap-2"
              role="alert"
            >
              <div className="flex items-start gap-2 flex-1 min-w-0">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{voiceError}</span>
              </div>
              {lastErrorAction && (
                <button
                  type="button"
                  onClick={() => {
                    if (lastErrorAction === 'listen') handleStartListening();
                    else if (lastAssistantText) speakText(lastAssistantText);
                  }}
                  className="min-h-[32px] px-3 rounded-lg bg-white dark:bg-[#2A141B] text-[#9E2242] dark:text-[#F5A8BA] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t.voice.retry}</span>
                </button>
              )}
            </div>
          )}

          {/* Chat Messages + Compact Real Supabase Search Result Cards */}
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed space-y-2.5 ${
                msg.role === 'user'
                  ? 'bg-[#4F2987] text-white ms-8'
                  : 'bg-[#F4EFFB] dark:bg-[#241A38] border border-[#E1D6F3] dark:border-[#3A2B58] text-[#1A1328] dark:text-[#F4EFFB] me-2'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold opacity-70">
                  {msg.role === 'user' ? t.voice.youSaid : t.voice.assistantReply}
                </span>
                {msg.role === 'assistant' && !msg.isSearching && canPlaySpeech && !voiceMuted && (
                  <button
                    type="button"
                    onClick={() => speakText(msg.text)}
                    aria-label={t.voice.playAnswer}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-[#4F2987] dark:text-[#E4C981] hover:underline cursor-pointer"
                  >
                    <Volume2 className="w-3 h-3" />
                    <span>{t.voice.playAnswer}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {msg.isSearching && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-[#4F2987] dark:text-[#E4C981]" />}
                <p className="text-[13px] sm:text-sm leading-relaxed">{msg.text}</p>
              </div>

              {/* Compact Supabase Search Cards */}
              {msg.cards && msg.cards.length > 0 && (
                <div className="space-y-2 pt-1">
                  {msg.cards.map((card) => (
                    <div
                      key={`${msg.id}-${card.id}`}
                      className="rounded-xl bg-white dark:bg-[#191327] border border-[#E3DAF2] dark:border-[#352852] p-2.5 flex items-start gap-2.5 shadow-sm"
                    >
                      {card.imageUrl ? (
                        <img
                          src={card.imageUrl}
                          alt={card.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-lg object-cover shrink-0 bg-[#EFE9F9] dark:bg-[#2A1F42]"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-[#EFE9F9] dark:bg-[#2A1F42] flex items-center justify-center shrink-0">
                          {renderCardIcon(card.kind)}
                        </div>
                      )}

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-[#1A1328] dark:text-[#F4EFFB] truncate">
                              {card.title}
                            </div>
                            <div className="text-[10px] font-bold text-[#4F2987] dark:text-[#E4C981]">
                              {card.categoryLabel}
                              {card.badge ? ` · ${card.badge}` : ''}
                            </div>
                          </div>
                        </div>

                        {card.description && (
                          <p className="text-[11px] text-[#5C5172] dark:text-[#B8AECB] line-clamp-2 leading-snug">
                            {card.description}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          {card.location ? (
                            <span className="inline-flex items-center gap-1 text-[10px] text-[#6D6282] dark:text-[#ACA0C3] min-w-0">
                              <MapPin className="w-3 h-3 shrink-0 text-[#4F2987] dark:text-[#E4C981]" />
                              <span className="truncate max-w-[160px]">{card.location}</span>
                            </span>
                          ) : (
                            <span />
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenCardDetails(card)}
                            className="min-h-[26px] px-2.5 rounded-lg bg-[#4F2987] hover:bg-[#3D1F69] text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                          >
                            <span>{card.routeLabel || t.voice.viewDetails}</span>
                            <ArrowLeft className="w-3 h-3 ltr:rotate-180" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Actions row for route link or instant language switch */}
              {msg.role === 'assistant' && !msg.isSearching && (msg.route || msg.showLangToggle) && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {msg.showLangToggle && (
                    <button
                      type="button"
                      onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
                      className="min-h-[32px] px-3 rounded-xl bg-[#E4C981] hover:bg-[#D4B46A] text-[#21103A] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>{t.voice.switchLanguageAction}</span>
                    </button>
                  )}
                  {msg.route && (
                    <button
                      type="button"
                      onClick={() => handleNavigateRoute(msg.route!)}
                      className="min-h-[32px] px-3 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <span>{msg.routeLabel || t.voice.openSection}</span>
                      <ArrowLeft className="w-3.5 h-3.5 ltr:rotate-180" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        {/* Sticky Footer — Exact Order:
            1. Message input field & Send button
            2. Compact "قائمة / Menu" button directly below input (expands 10 quick actions)
            3. Assistant control buttons (4 controls in order + Hide/Show Voice toggle) */}
        <div
          ref={menuContainerRef}
          className="border-t border-white/40 dark:border-white/10 tp-glass-bar px-3.5 pt-2.5 pb-3 space-y-2 shrink-0 relative"
        >
          {/* Active speech status hint (subtle, non-intrusive) */}
          {recognitionSupport === 'local_ready' && !voiceError && robotState !== 'speaking' && (
            <div className="flex items-center gap-1 text-[10px] text-[#065F46] dark:text-[#A7F3D0]">
              <ShieldCheck className="w-3 h-3 shrink-0" />
              <span className="truncate">{t.voice.localConfirmed}</span>
            </div>
          )}
          {recognitionUnavailable && !voiceError && robotState === 'idle' && messages.length <= 1 && (
            <div className="flex items-center gap-1 text-[10px] text-[#6D6282] dark:text-[#ACA0C3]">
              <AlertCircle className="w-3 h-3 shrink-0 text-[#4F2987] dark:text-[#E4C981]" />
              <span className="truncate">{t.voice.recognitionUnavailable}</span>
            </div>
          )}

          {/* 1. Message Input Field + Send (+ Mic when locally ready) */}
          <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
            {recognitionSupport === 'local_ready' && (
              <button
                type="button"
                onClick={robotState === 'listening' ? () => stopAll() : handleStartListening}
                aria-label={robotState === 'listening' ? t.voice.stopListening : t.voice.startListening}
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  robotState === 'listening'
                    ? 'bg-[#B91C47] hover:bg-[#9F1239] text-white'
                    : 'bg-[#F4EFFB] dark:bg-[#291E42] hover:bg-[#EAE1F7] dark:hover:bg-[#352754] text-[#4F2987] dark:text-[#E4C981] border border-[#DDD3F0] dark:border-[#3A2C59]'
                }`}
              >
                {robotState === 'listening' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={t.voice.inputPlaceholder}
              className="flex-1 min-h-[42px] rounded-xl border border-[#DFD8EB] dark:border-[#32264B] bg-[#FAF9FC] dark:bg-[#120D1D] px-3 text-sm text-[#1A1328] dark:text-[#F4EFFB] outline-none focus:border-[#4F2987] min-w-0"
            />
            <button
              type="submit"
              disabled={!inputText.trim()}
              aria-label={t.voice.send}
              className="w-10 h-10 rounded-xl bg-[#4F2987] hover:bg-[#3D1F69] disabled:opacity-45 text-white flex items-center justify-center cursor-pointer shrink-0 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>

          {/* 2. Compact "قائمة / Menu" Button directly below input */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className={`w-full min-h-[34px] px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                menuOpen
                  ? 'bg-[#4F2987] text-white border-[#4F2987]'
                  : 'bg-[#F8F5FD] dark:bg-[#231A35] hover:bg-[#EFE8FA] dark:hover:bg-[#2D2144] text-[#3D1F69] dark:text-[#E4C981] border-[#DDD3F0] dark:border-[#3A2C59]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <List className="w-3.5 h-3.5 shrink-0" />
                <span>{t.voice.menuButton}</span>
              </span>
              {menuOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>

            {/* Compact Expandable Menu with EXACTLY 10 Quick Actions (auto-closes on select) */}
            {menuOpen && (
              <div
                role="menu"
                aria-label={t.voice.menuTitle}
                className="absolute bottom-[calc(100%+6px)] inset-x-0 z-30 rounded-2xl bg-white dark:bg-[#1E1630] border border-[#DDD3F0] dark:border-[#3C2D5E] shadow-xl p-2 grid grid-cols-2 gap-1.5 max-h-60 overflow-y-auto animate-fade-in"
              >
                {quickReplies.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    onClick={() => handleQuickMenuSelect(item)}
                    className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-[#FAF8FE] dark:bg-[#261D3D] hover:bg-[#4F2987] hover:text-white dark:hover:bg-[#4F2987] border border-[#EAE2F5] dark:border-[#3A2C59] text-[11px] font-semibold text-[#3D1F69] dark:text-[#E4C981] text-start truncate cursor-pointer transition-colors"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Inline Delete Conversation Confirmation (no window.confirm) */}
          {deleteConfirmOpen && (
            <div
              role="alertdialog"
              aria-label={t.voice.deleteConversation}
              className="w-full rounded-xl bg-[#FDF2F4] dark:bg-[#3A1922] border border-[#F0CCD5] dark:border-[#5D2735] p-2.5 text-[11px] text-[#9E2242] dark:text-[#F5A8BA] space-y-2 text-start"
            >
              <p className="font-semibold leading-snug">{t.voice.confirmDeleteConversation}</p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmOpen(false)}
                  className="min-h-[30px] px-2.5 rounded-lg bg-white dark:bg-[#241A38] border border-[#DFD8EB] dark:border-[#3B2E58] text-[#3D1F69] dark:text-[#DFD8EB] font-semibold cursor-pointer"
                >
                  {t.voice.deleteConfirmCancel}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteConversation}
                  className="min-h-[30px] px-2.5 rounded-lg bg-[#B91C47] hover:bg-[#9F1239] text-white font-bold cursor-pointer"
                >
                  {t.voice.deleteConfirmYes}
                </button>
              </div>
            </div>
          )}

          {/* 3. Assistant Controls:
              4 Conversation Controls in exact requested order + separate Hide/Show Voice toggle */}
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={handleRepeatResponse}
                disabled={!lastAssistantText || (!voiceMuted && (!canPlaySpeech || robotState === 'speaking' || generatingAudio))}
                title={t.voice.speakReply}
                className="min-h-[34px] px-2 py-1 rounded-xl bg-[#F4EFFB] dark:bg-[#291E42] hover:bg-[#EAE1F7] dark:hover:bg-[#352754] disabled:opacity-45 border border-[#DDD3F0] dark:border-[#3A2C59] text-[10px] font-bold text-[#4F2987] dark:text-[#E4C981] inline-flex items-center justify-center gap-1 cursor-pointer disabled:cursor-not-allowed transition-colors min-w-0"
              >
                <Play className="w-3 h-3 shrink-0" />
                <span className="truncate">{t.voice.speakReply}</span>
              </button>

              <button
                type="button"
                onClick={handleEndConversation}
                title={t.voice.endConversation}
                className="min-h-[34px] px-2 py-1 rounded-xl bg-white dark:bg-[#221936] hover:bg-[#F5F1FA] dark:hover:bg-[#2C2144] border border-[#DFD8EB] dark:border-[#32264B] text-[10px] font-bold text-[#4E4364] dark:text-[#CFC6E0] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors min-w-0"
              >
                <Square className="w-3 h-3 shrink-0" />
                <span className="truncate">{t.voice.endConversation}</span>
              </button>

              <button
                type="button"
                onClick={handleNewConversation}
                title={t.voice.newConversation}
                className="min-h-[34px] px-2 py-1 rounded-xl bg-[#F4EFFB] dark:bg-[#291E42] hover:bg-[#EAE1F7] dark:hover:bg-[#352754] border border-[#DDD3F0] dark:border-[#3A2C59] text-[10px] font-bold text-[#3D1F69] dark:text-[#E4C981] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors min-w-0"
              >
                <MessageSquarePlus className="w-3 h-3 shrink-0" />
                <span className="truncate">{t.voice.newConversation}</span>
              </button>

              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(true)}
                title={t.voice.deleteConversation}
                className="min-h-[34px] px-2 py-1 rounded-xl bg-[#FDF2F4] dark:bg-[#3A1922] hover:bg-[#FBE4E9] dark:hover:bg-[#4B202C] border border-[#F0CCD5] dark:border-[#5D2735] text-[10px] font-bold text-[#9E2242] dark:text-[#F5A8BA] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors min-w-0"
              >
                <Trash2 className="w-3 h-3 shrink-0" />
                <span className="truncate">{t.voice.deleteConversation}</span>
              </button>
            </div>

            {/* Separate Compact Hide / Show Assistant Voice Toggle */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleToggleVoiceVisibility}
                aria-pressed={voiceMuted}
                className={`flex-1 min-h-[32px] px-3 rounded-xl border text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                  voiceMuted
                    ? 'bg-[#FEF7E6] dark:bg-[#312512] border-[#E8C97E] dark:border-[#6B501C] text-[#7A540E] dark:text-[#F4D992]'
                    : 'bg-[#ECFDF5] dark:bg-[#132E24] border-[#A7F3D0] dark:border-[#1E5240] text-[#065F46] dark:text-[#A7F3D0]'
                }`}
              >
                {voiceMuted ? (
                  <>
                    <VolumeX className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.voice.showVoice}</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.voice.hideVoice}</span>
                  </>
                )}
              </button>

              {(robotState === 'speaking' || generatingAudio) && !voiceMuted && (
                <button
                  type="button"
                  onClick={() => stopAll()}
                  className="min-h-[32px] px-3 rounded-xl bg-[#B91C47] hover:bg-[#9F1239] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Square className="w-3 h-3 shrink-0" />
                  <span>{t.voice.stopSpeaking}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
