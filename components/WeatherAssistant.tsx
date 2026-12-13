'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ChevronDown,
  Info,
  MessageSquare,
  OctagonAlert,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import {
  AssistantChatMessage,
  AssistantLanguage,
  AssistantRiskLevel,
  computeAssistantRiskLevel,
  getRiskLevelMeta,
  SUGGESTED_QUESTIONS,
} from '@/lib/assistant-risk';
import { formatTemp, formatWind } from '@/lib/weather-data';

const STORAGE_KEY = 'araap_ub_assistant_history_v1';
const MAX_STORED_MESSAGES = 24;
const MAX_INPUT_CHARS = 1500;

interface StoredAssistantState {
  language: AssistantLanguage;
  messages: AssistantChatMessage[];
}

function RiskIcon({
  level,
  className,
}: {
  level: AssistantRiskLevel;
  className?: string;
}) {
  switch (level) {
    case 'Safe':
      return <ShieldCheck className={className} aria-hidden="true" />;
    case 'Moderate':
      return <AlertTriangle className={className} aria-hidden="true" />;
    case 'Unhealthy':
      return <ShieldAlert className={className} aria-hidden="true" />;
    case 'Hazardous':
    default:
      return <OctagonAlert className={className} aria-hidden="true" />;
  }
}

/**
 * Safely renders bold **text** spans without raw HTML injection.
 */
function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#F8FAFC]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * Safely structures multiline assistant responses into paragraphs and bullet lists.
 */
function FormattedAssistantMessage({ text }: { text: string }) {
  const blocks = text
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="flex flex-col gap-2 text-[13px] leading-[19px] text-[#E2E8F0]">
      {blocks.map((block, bIdx) => {
        const lines = block
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);

        const isList = lines.every((l) => /^([-•*]|\d+[.)])\s+/.test(l));
        if (isList) {
          return (
            <ul key={bIdx} className="flex flex-col gap-1.5 pl-1">
              {lines.map((line, lIdx) => {
                const cleaned = line.replace(/^([-•*]|\d+[.)])\s+/, '');
                return (
                  <li key={lIdx} className="flex items-start gap-2">
                    <span
                      className="mt-2 w-1 h-1 rounded-full bg-[#60A5FA] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{renderInlineBold(cleaned)}</span>
                  </li>
                );
              })}
            </ul>
          );
        }

        return (
          <div key={bIdx} className="flex flex-col gap-1">
            {lines.map((line, lIdx) => {
              if (/^([-•*]|\d+[.)])\s+/.test(line)) {
                const cleaned = line.replace(/^([-•*]|\d+[.)])\s+/, '');
                return (
                  <div key={lIdx} className="flex items-start gap-2 pl-1">
                    <span
                      className="mt-2 w-1 h-1 rounded-full bg-[#60A5FA] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{renderInlineBold(cleaned)}</span>
                  </div>
                );
              }
              return <p key={lIdx}>{renderInlineBold(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

function formatMessageTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `${String(dt.getHours()).padStart(2, '0')}:${String(
    dt.getMinutes()
  ).padStart(2, '0')}`;
}

function createMessageId(prefix: 'u' | 'a'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function WeatherAssistant() {
  const {
    activeCity,
    effectiveSnapshot,
    tempUnit,
    windUnit,
    isThemeOverride,
    airFeed,
  } = useWeather();

  const [isOpen, setIsOpen] = useState(false);
  const [language, setLanguage] = useState<AssistantLanguage>('mn');
  const [messages, setMessages] = useState<AssistantChatMessage[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    configured: boolean;
  } | null>(null);
  const [showDataNotes, setShowDataNotes] = useState(false);
  const [showQuickPrompts, setShowQuickPrompts] = useState(false);

  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Hydrate history & language from localStorage once after mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<StoredAssistantState>;
          if (parsed.language === 'en' || parsed.language === 'mn') {
            setLanguage(parsed.language);
          }
          if (Array.isArray(parsed.messages)) {
            const valid = parsed.messages
              .filter(
                (m): m is AssistantChatMessage =>
                  Boolean(m) &&
                  typeof m.id === 'string' &&
                  (m.role === 'user' || m.role === 'assistant') &&
                  typeof m.content === 'string' &&
                  m.content.trim().length > 0
              )
              .slice(-MAX_STORED_MESSAGES);
            setMessages(valid);
          }
        }
      } catch {
        // Ignore storage read errors
      } finally {
        setHydrated(true);
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  // Persist history & language cleanly
  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: StoredAssistantState = {
        language,
        messages: messages.slice(-MAX_STORED_MESSAGES),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [hydrated, language, messages]);

  // Auto-scroll chat thread on updates
  useEffect(() => {
    if (!isOpen) return;
    const el = threadRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [isOpen, messages, isSending, errorState]);

  // Focus input when opened & support Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 120);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const currentRisk = useMemo(
    () =>
      computeAssistantRiskLevel({
        aqi: effectiveSnapshot.aqi,
        pm25: effectiveSnapshot.pm25,
        pm10: effectiveSnapshot.pm10,
        feelsLikeC: effectiveSnapshot.feelsLikeC,
        windKmh: effectiveSnapshot.windKmh,
        uv: effectiveSnapshot.uv,
      }),
    [
      effectiveSnapshot.aqi,
      effectiveSnapshot.pm25,
      effectiveSnapshot.pm10,
      effectiveSnapshot.feelsLikeC,
      effectiveSnapshot.windKmh,
      effectiveSnapshot.uv,
    ]
  );

  const riskMeta = useMemo(
    () => getRiskLevelMeta(currentRisk.riskLevel),
    [currentRisk.riskLevel]
  );

  const liveProvenanceNote = useMemo(() => {
    if (isThemeOverride) {
      return language === 'mn'
        ? 'Анхаар: Цаг агаарын загвар (preset) идэвхтэй тул бодит цагийн хэмжилт биш загварчилсан өгөгдөл харуулж байна.'
        : 'Note: A weather theme preset is active, so metrics reflect the simulated scenario rather than live conditions.';
    }
    if (
      activeCity.id === 'ulaanbaatar' &&
      airFeed.avgAqi !== null &&
      airFeed.avgAqi > 0
    ) {
      const sourceLabel =
        airFeed.source === 'waqi'
          ? language === 'mn'
            ? 'WAQI шууд'
            : 'WAQI live'
          : language === 'mn'
          ? '10 мин кэш'
          : '10-min cache';
      return language === 'mn'
        ? `AQI (${airFeed.avgAqi}) нь WAQI ${airFeed.stations.length} станцын ${sourceLabel} өгөгдөл; PM2.5/PM10, температур, салхи, UV нь дүүргийн жишиг хэмжилт.`
        : `AQI (${airFeed.avgAqi}) is from ${airFeed.stations.length} WAQI stations (${sourceLabel}); PM2.5, PM10, temperature, wind, and UV are reference station values.`;
    }
    if (airFeed.error || !airFeed.configured) {
      return language === 'mn'
        ? 'WAQI шууд станцын холболт түр боломжгүй тул дүүргийн жишиг хэмжилтийг ашиглаж байна.'
        : 'Live WAQI station feed is unavailable right now; displaying district reference telemetry.';
    }
    return language === 'mn'
      ? `${activeCity.name} байршлын жишиг цаг агаар болон WAQI ${airFeed.stations.length} станцын мэдээлэлд тулгуурлана.`
      : `Grounded in ${activeCity.name} reference metrics alongside ${airFeed.stations.length} live WAQI stations.`;
  }, [
    isThemeOverride,
    language,
    activeCity.id,
    activeCity.name,
    airFeed.avgAqi,
    airFeed.source,
    airFeed.stations.length,
    airFeed.error,
    airFeed.configured,
  ]);

  const sendMessage = async (rawPrompt: string) => {
    const trimmed = rawPrompt.trim().slice(0, MAX_INPUT_CHARS);
    if (!trimmed || isSending) return;

    const userMsg: AssistantChatMessage = {
      id: createMessageId('u'),
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    const nextThread = [...messages, userMsg].slice(-MAX_STORED_MESSAGES);
    setMessages(nextThread);
    setInput('');
    setErrorState(null);
    setShowQuickPrompts(false);
    setIsSending(true);

    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          messages: nextThread.slice(-14).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          clientContext: {
            cityId: activeCity.id,
            cityName: activeCity.name,
            tempC: effectiveSnapshot.tempC,
            feelsLikeC: effectiveSnapshot.feelsLikeC,
            highC: effectiveSnapshot.highC,
            lowC: effectiveSnapshot.lowC,
            cond: effectiveSnapshot.cond,
            windKmh: effectiveSnapshot.windKmh,
            windDir: activeCity.windDir,
            humid: effectiveSnapshot.humid,
            aqi: effectiveSnapshot.aqi,
            pm25: effectiveSnapshot.pm25,
            pm10: effectiveSnapshot.pm10,
            no2: effectiveSnapshot.no2,
            o3: effectiveSnapshot.o3,
            uv: effectiveSnapshot.uv,
            sunrise: activeCity.sunrise,
            sunset: activeCity.sunset,
            tempUnit,
            windUnit,
            isThemeOverride,
          },
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        configured?: boolean;
        reply?: string;
        riskLevel?: AssistantRiskLevel;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.reply) {
        setErrorState({
          message:
            data.error ||
            (language === 'mn'
              ? 'AI туслахаас хариу авахад алдаа гарлаа.'
              : 'Unable to retrieve an assistant response.'),
          configured: data.configured !== false,
        });
        return;
      }

      const assistantMsg: AssistantChatMessage = {
        id: createMessageId('a'),
        role: 'assistant',
        content: data.reply,
        createdAt: new Date().toISOString(),
        riskLevel: data.riskLevel ?? currentRisk.riskLevel,
      };

      setMessages((prev) => [...prev, assistantMsg].slice(-MAX_STORED_MESSAGES));
    } catch {
      setErrorState({
        message:
          language === 'mn'
            ? 'Сүлжээний холболт амжилтгүй боллоо. Дахин оролдоно уу.'
            : 'Network error while contacting the assistant. Please try again.',
        configured: true,
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleRetryLast = () => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser || isSending) return;
    setMessages((prev) => prev.filter((m) => m.id !== lastUser.id));
    void sendMessage(lastUser.content);
  };

  const handleClearHistory = () => {
    setMessages([]);
    setErrorState(null);
    setShowQuickPrompts(false);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const suggestions = SUGGESTED_QUESTIONS[language];
  const riskLabel = language === 'mn' ? riskMeta.labelMn : riskMeta.labelEn;

  return (
    <>
      {/* Floating Launcher Button */}
      <AnimatePresence>
        {!isOpen && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => setIsOpen(true)}
            aria-label={
              language === 'mn'
                ? 'ARAAP AI цаг агаар ба эрүүл мэндийн туслах нээх'
                : 'Open ARAAP AI Weather & Health Assistant'
            }
            className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 h-12 px-4 rounded-2xl bg-[#0D162B]/90 backdrop-blur-xl border border-[#233354] hover:border-primary/80 text-[#F8FAFC] shadow-[0_16px_40px_-10px_rgba(2,6,23,0.85)] flex items-center gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="w-8 h-8 rounded-xl bg-primary/20 border border-primary/40 flex items-center justify-center text-[#60A5FA] shrink-0">
              <MessageSquare className="w-4 h-4" />
            </span>
            <span className="flex flex-col items-start text-left">
              <span className="font-headline text-[13px] leading-[16px] font-semibold tracking-tight">
                {language === 'mn' ? 'ARAAP AI Туслах' : 'ARAAP AI'}
              </span>
              <span className="flex items-center gap-1.5 text-[11px] leading-[14px] font-medium text-[#94A3B8] tabular-nums">
                <span className={riskMeta.textClass}>{riskLabel}</span>
                <span aria-hidden="true">·</span>
                <span>AQI {effectiveSnapshot.aqi}</span>
              </span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Floating Glassmorphism Chatbot Panel */}
      <AnimatePresence>
        {isOpen && (
          <motion.section
            role="dialog"
            aria-modal="false"
            aria-label={
              language === 'mn'
                ? 'ARAAP UB Цаг агаар ба Эрүүл мэндийн AI Туслах'
                : 'ARAAP UB Weather & Health AI Assistant'
            }
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-x-3 bottom-3 top-14 sm:inset-auto sm:bottom-6 sm:right-6 sm:w-[432px] sm:max-w-[calc(100vw-3rem)] sm:h-[min(660px,calc(100vh-3rem))] z-50 flex flex-col rounded-[22px] bg-[#080F20]/94 backdrop-blur-2xl border border-[#233354] shadow-[0_28px_72px_-16px_rgba(2,6,23,0.92)] text-[#F8FAFC] overflow-hidden"
          >
            {/* Header */}
            <header className="px-4 py-3.5 border-b border-[#233354]/90 bg-[#0D162B]/70 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-primary/20 border border-primary/40 flex items-center justify-center text-[#60A5FA] shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-headline text-[15px] leading-[20px] font-semibold text-[#F8FAFC] truncate">
                    {language === 'mn'
                      ? 'Цаг агаар ба Эрүүл мэнд AI'
                      : 'Weather & Health AI'}
                  </h2>
                  <p className="text-[11px] leading-[15px] text-[#94A3B8] truncate tabular-nums">
                    {activeCity.name} ·{' '}
                    {isThemeOverride
                      ? language === 'mn'
                        ? 'Загвар горим'
                        : 'Simulated theme'
                      : airFeed.avgAqi !== null && activeCity.id === 'ulaanbaatar'
                      ? language === 'mn'
                        ? `Шууд ${airFeed.stations.length} станц`
                        : `${airFeed.stations.length} live stations`
                      : language === 'mn'
                      ? 'Жишиг хэмжилт'
                      : 'Reference metrics'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {/* Language Switcher MN / EN */}
                <div
                  className="flex items-center p-0.5 rounded-lg bg-[#142039] border border-[#233354]"
                  role="group"
                  aria-label={
                    language === 'mn' ? 'Хэл сонгох' : 'Select language'
                  }
                >
                  {(['mn', 'en'] as const).map((langOption) => {
                    const active = language === langOption;
                    return (
                      <button
                        key={langOption}
                        type="button"
                        onClick={() => setLanguage(langOption)}
                        className={`px-2 py-1 rounded-md text-[11px] font-semibold uppercase transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          active
                            ? 'bg-primary text-white'
                            : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                        }`}
                      >
                        {langOption}
                      </button>
                    );
                  })}
                </div>

                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    title={language === 'mn' ? 'Түүх цэвэрлэх' : 'Clear history'}
                    aria-label={
                      language === 'mn' ? 'Түүх цэвэрлэх' : 'Clear history'
                    }
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#142039] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  title={language === 'mn' ? 'Хаах' : 'Close'}
                  aria-label={language === 'mn' ? 'Хаах' : 'Close'}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#142039] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Live Risk & Telemetry Strip */}
            <div className="px-4 py-2.5 border-b border-[#233354]/80 bg-[#0D162B]/45 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold shrink-0 ${riskMeta.badgeClass}`}
                  >
                    <RiskIcon level={currentRisk.riskLevel} className="w-3.5 h-3.5" />
                    <span>{riskLabel}</span>
                  </span>
                  <span className="text-[11px] text-[#94A3B8] truncate">
                    {language === 'mn'
                      ? currentRisk.riskDriversMn[0]
                      : currentRisk.riskDriversEn[0]}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowDataNotes((v) => !v)}
                  aria-expanded={showDataNotes}
                  aria-label={
                    language === 'mn'
                      ? 'Өгөгдлийн эх сурвалж харах'
                      : 'Toggle data provenance details'
                  }
                  className="p-1 rounded-md text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#142039] transition-colors shrink-0"
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* 7 Key Analyzed Metrics */}
              <div className="mt-2 grid grid-cols-4 gap-1.5 text-[11px] leading-[15px] tabular-nums">
                <div className="px-2 py-1 rounded-lg bg-[#142039]/65 border border-[#233354]/60">
                  <span className="text-[#94A3B8] block text-[10px]">
                    {language === 'mn' ? 'Темп' : 'Temp'}
                  </span>
                  <span className="font-mono font-medium text-[#F8FAFC]">
                    {formatTemp(effectiveSnapshot.tempC, tempUnit)}
                  </span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#142039]/65 border border-[#233354]/60">
                  <span className="text-[#94A3B8] block text-[10px]">
                    {language === 'mn' ? 'Чийг' : 'Humid'}
                  </span>
                  <span className="font-mono font-medium text-[#F8FAFC]">
                    {effectiveSnapshot.humid}%
                  </span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#142039]/65 border border-[#233354]/60">
                  <span className="text-[#94A3B8] block text-[10px]">
                    {language === 'mn' ? 'Салхи' : 'Wind'}
                  </span>
                  <span className="font-mono font-medium text-[#F8FAFC]">
                    {formatWind(effectiveSnapshot.windKmh, windUnit)}
                  </span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#142039]/65 border border-[#233354]/60">
                  <span className="text-[#94A3B8] block text-[10px]">AQI</span>
                  <span className="font-mono font-medium text-[#F8FAFC]">
                    {effectiveSnapshot.aqi}
                  </span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#142039]/65 border border-[#233354]/60 col-span-1">
                  <span className="text-[#94A3B8] block text-[10px]">PM2.5</span>
                  <span className="font-mono font-medium text-[#F8FAFC]">
                    {effectiveSnapshot.pm25}
                  </span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#142039]/65 border border-[#233354]/60 col-span-1">
                  <span className="text-[#94A3B8] block text-[10px]">PM10</span>
                  <span className="font-mono font-medium text-[#F8FAFC]">
                    {effectiveSnapshot.pm10}
                  </span>
                </div>
                <div className="px-2 py-1 rounded-lg bg-[#142039]/65 border border-[#233354]/60 col-span-2">
                  <span className="text-[#94A3B8] block text-[10px]">
                    {language === 'mn' ? 'UV индекс' : 'UV Index'}
                  </span>
                  <span className="font-mono font-medium text-[#F8FAFC] truncate block">
                    {effectiveSnapshot.uv}
                  </span>
                </div>
              </div>

              {showDataNotes && (
                <p className="mt-2 text-[11px] leading-[16px] text-[#94A3B8] bg-[#142039]/80 border border-[#233354] rounded-lg px-2.5 py-2">
                  {liveProvenanceNote}
                </p>
              )}
            </div>

            {/* Chat Thread */}
            <div
              ref={threadRef}
              className="flex-1 overflow-y-auto px-4 py-4 flex flex-col gap-3.5"
            >
              {messages.length === 0 ? (
                <div className="flex flex-col gap-4 my-auto">
                  <div className="p-3.5 rounded-2xl bg-[#142039]/75 border border-[#233354]">
                    <p className="font-headline text-[14px] font-semibold text-[#F8FAFC]">
                      {language === 'mn'
                        ? 'Бодит өгөгдөлд суурилсан гадаа гарах зөвлөх'
                        : 'Real-data outdoor & air quality advisor'}
                    </p>
                    <p className="mt-1.5 text-[12px] leading-[18px] text-[#94A3B8]">
                      {language === 'mn'
                        ? 'Температур, чийгшил, салхи, AQI, PM2.5, PM10 болон UV үзүүлэлтэд үндэслэн гүйлт, алхалт, дугуй унах, маск болон хувцаслалтын зөвлөгөө өгнө. Эмнэлгийн оношилгоо хийхгүй.'
                        : 'Analyzes live AQI alongside temperature, humidity, wind, PM2.5, PM10, and UV to guide running, walking, cycling, masks, and layering. Not a medical diagnosis.'}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
                      {language === 'mn'
                        ? 'Санал болгох асуултууд'
                        : 'Suggested questions'}
                    </span>
                    <div className="grid grid-cols-1 gap-2">
                      {suggestions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => void sendMessage(item.prompt)}
                          className="w-full text-left px-3.5 py-2.5 rounded-xl bg-[#0D162B]/90 hover:bg-[#142039] border border-[#233354] hover:border-primary/60 transition-colors flex flex-col gap-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span className="text-[12px] font-semibold text-[#F8FAFC]">
                            {item.label}
                          </span>
                          <span className="text-[11px] text-[#94A3B8] line-clamp-1">
                            {item.prompt}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const msgRiskMeta = msg.riskLevel
                      ? getRiskLevelMeta(msg.riskLevel)
                      : null;

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col gap-1 ${
                          isUser ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div
                          className={`max-w-[88%] px-3.5 py-2.5 ${
                            isUser
                              ? 'rounded-[16px] rounded-br-[4px] bg-primary text-white text-[13px] leading-[19px]'
                              : 'rounded-[16px] rounded-bl-[4px] bg-[#142039]/85 backdrop-blur-md border border-[#233354] text-[#E2E8F0]'
                          }`}
                        >
                          {!isUser && msgRiskMeta && (
                            <div className="mb-2 flex items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold ${msgRiskMeta.badgeClass}`}
                              >
                                <RiskIcon
                                  level={msgRiskMeta.level}
                                  className="w-3 h-3"
                                />
                                <span>
                                  {language === 'mn'
                                    ? msgRiskMeta.labelMn
                                    : msgRiskMeta.labelEn}
                                </span>
                              </span>
                            </div>
                          )}

                          {isUser ? (
                            <p className="whitespace-pre-wrap">{msg.content}</p>
                          ) : (
                            <FormattedAssistantMessage text={msg.content} />
                          )}
                        </div>
                        <span className="text-[10px] text-[#64748B] px-1 tabular-nums">
                          {formatMessageTime(msg.createdAt)}
                        </span>
                      </div>
                    );
                  })}

                  {isSending && (
                    <div className="flex items-start">
                      <div className="px-3.5 py-2.5 rounded-[16px] rounded-bl-[4px] bg-[#142039]/80 border border-[#233354] text-[12px] text-[#94A3B8]">
                        {language === 'mn'
                          ? 'Бодит өгөгдөлд тулгуурлан шинжилж байна...'
                          : 'Analyzing weather & air telemetry...'}
                      </div>
                    </div>
                  )}
                </>
              )}

              {errorState && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-400/35 text-[12px] leading-[18px] text-rose-200 flex flex-col gap-2">
                  <p>{errorState.message}</p>
                  {errorState.configured && messages.length > 0 && (
                    <button
                      type="button"
                      onClick={handleRetryLast}
                      className="self-start px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-[11px] font-semibold text-rose-100 transition-colors"
                    >
                      {language === 'mn' ? 'Дахин оролдох' : 'Retry'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Optional Quick Prompts Drawer above Composer when chat has history */}
            {messages.length > 0 && showQuickPrompts && (
              <div className="px-3.5 py-2 border-t border-[#233354]/80 bg-[#0D162B]/85 flex flex-wrap gap-1.5 shrink-0">
                {suggestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isSending}
                    onClick={() => void sendMessage(item.prompt)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#142039] hover:bg-[#1C2B4B] border border-[#233354] text-[11px] font-medium text-[#E2E8F0] transition-colors disabled:opacity-50"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={handleFormSubmit}
              className="p-3 border-t border-[#233354]/90 bg-[#0D162B]/80 flex flex-col gap-2 shrink-0"
            >
              <div className="flex items-end gap-2">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowQuickPrompts((v) => !v)}
                    title={
                      language === 'mn'
                        ? 'Санал болгох асуулт'
                        : 'Suggested questions'
                    }
                    aria-label={
                      language === 'mn'
                        ? 'Санал болгох асуулт'
                        : 'Suggested questions'
                    }
                    aria-expanded={showQuickPrompts}
                    className="w-10 h-10 rounded-xl bg-[#142039] hover:bg-[#1C2B4B] border border-[#233354] flex items-center justify-center text-[#94A3B8] hover:text-[#F8FAFC] transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        showQuickPrompts ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                )}

                <textarea
                  ref={inputRef}
                  rows={1}
                  value={input}
                  maxLength={MAX_INPUT_CHARS}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void sendMessage(input);
                    }
                  }}
                  placeholder={
                    language === 'mn'
                      ? 'Гүйх, маск, хувцаслалт асуух...'
                      : 'Ask about running, masks, layers...'
                  }
                  aria-label={
                    language === 'mn'
                      ? 'AI туслахаас асуух'
                      : 'Message AI assistant'
                  }
                  className="flex-1 min-h-[40px] max-h-24 resize-none rounded-xl bg-[#142039]/90 border border-[#233354] focus:border-primary px-3 py-2 text-[13px] leading-[20px] text-[#F8FAFC] placeholder:text-[#64748B] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />

                <button
                  type="submit"
                  disabled={!input.trim() || isSending}
                  aria-label={language === 'mn' ? 'Илгээх' : 'Send'}
                  className="w-10 h-10 rounded-xl bg-primary hover:bg-primary/90 disabled:opacity-45 disabled:cursor-not-allowed text-white flex items-center justify-center transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>

              <p className="text-[10px] leading-[14px] text-[#64748B] text-center">
                {language === 'mn'
                  ? 'Бодит цагийн AQI ба жишиг өгөгдөлд суурилна · Эмнэлгийн оношилгоо биш'
                  : 'Grounded in live AQI & reference metrics · Not medical advice'}
              </p>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}
