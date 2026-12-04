import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { motion } from 'motion/react';
import { ArrowRight, CheckCircle2, Sparkles, XCircle } from 'lucide-react';
import {
  DIFFICULTY_CONFIG,
  PAL_BONUS_CORRECT_POINTS,
  QUIZ_CORRECT_POINTS,
  QUIZ_WRONG_PENALTY,
  type ClientQuestion,
  type QuizTriggerReason,
  type SubmitAnswerResponse,
} from '../shared/types';
import { RoughHighlight } from './RoughHighlight';

interface QuestionSheetProps {
  question: ClientQuestion;
  quizReason?: QuizTriggerReason | null;
  stepIndex: number; // 1-based (1..3)
  stepTotal: number; // 3
  currentScore: number;
  currentPoints: number;
  streak: number;
  showExplanationFeedback: boolean;
  submitting: boolean;
  result: SubmitAnswerResponse | null;
  onSelectOption: (
    optionId: string,
    responseTimeMs: number,
  ) => Promise<boolean> | void;
  onContinue: () => void;
}

function renderPromptWithHighlight(prompt: string, highlightTerm?: string) {
  if (!highlightTerm) return prompt;
  const idx = prompt.indexOf(highlightTerm);
  if (idx === -1) return prompt;
  const before = prompt.slice(0, idx);
  const match = prompt.slice(idx, idx + highlightTerm.length);
  const after = prompt.slice(idx + highlightTerm.length);
  return (
    <>
      {before}
      <RoughHighlight type="underline" color="#D99B26" strokeWidth={3}>
        {match}
      </RoughHighlight>
      {after}
    </>
  );
}

/** Subtle Nusantara Kawung-inspired ornamental hairline SVG */
function NusantaraMotifDivider() {
  return (
    <svg
      className="h-2.5 w-full text-[#D99B26]/45"
      viewBox="0 0 320 10"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <line x1="0" y1="5" x2="128" y2="5" stroke="currentColor" strokeWidth="1" />
      <polygon points="160,1 166,5 160,9 154,5" fill="currentColor" />
      <polygon points="145,2.5 149,5 145,7.5 141,5" fill="currentColor" opacity="0.65" />
      <polygon points="175,2.5 179,5 175,7.5 171,5" fill="currentColor" opacity="0.65" />
      <line x1="192" y1="5" x2="320" y2="5" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

export function QuestionSheet({
  question,
  quizReason = 'caught_penalty',
  stepIndex,
  stepTotal,
  currentScore,
  currentPoints,
  streak,
  showExplanationFeedback,
  submitting,
  result,
  onSelectOption,
  onContinue,
}: QuestionSheetProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const openedAtRef = useRef<number>(Date.now());
  const optionsContainerRef = useRef<HTMLDivElement | null>(null);
  const timerBarRef = useRef<HTMLDivElement | null>(null);
  const tier = DIFFICULTY_CONFIG[question.difficulty];

  useEffect(() => {
    setSelectedId(null);
    openedAtRef.current = Date.now();

    if (optionsContainerRef.current) {
      const items = optionsContainerRef.current.querySelectorAll('[data-opt-btn]');
      gsap.fromTo(
        items,
        { y: 10, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.22,
          stagger: 0.04,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        },
      );
    }

    if (timerBarRef.current) {
      gsap.killTweensOf(timerBarRef.current);
      if (!result) {
        gsap.fromTo(
          timerBarRef.current,
          { scaleX: 1 },
          { scaleX: 0, duration: 22, ease: 'none' },
        );
      }
    }

    return () => {
      if (timerBarRef.current) {
        gsap.killTweensOf(timerBarRef.current);
      }
    };
  }, [question.id]);

  useEffect(() => {
    if (result && timerBarRef.current) {
      gsap.killTweensOf(timerBarRef.current);
    }
  }, [result]);

  // Auto-advance 1 second after answering when teacher disabled explanation feedback
  useEffect(() => {
    if (!result || showExplanationFeedback) return;
    const autoClose = window.setTimeout(() => {
      onContinue();
    }, 1050);
    return () => window.clearTimeout(autoClose);
  }, [result, showExplanationFeedback, onContinue]);

  const handleChoose = async (optionId: string) => {
    if (submitting || result || selectedId) return;
    setSelectedId(optionId);
    const elapsed = Math.max(200, Date.now() - openedAtRef.current);
    try {
      const ok = await onSelectOption(optionId, elapsed);
      if (ok === false) {
        setSelectedId(null);
      }
    } catch {
      setSelectedId(null);
    }
  };

  const isLastStep = stepIndex >= stepTotal;
  const continueLabel = isLastStep
    ? 'Selesai · Mode View / Main Lagi'
    : 'Soal Berikutnya';
  const isPalBonus = quizReason === 'pal_bonus';
  const activeCorrectPoints = isPalBonus ? PAL_BONUS_CORRECT_POINTS : QUIZ_CORRECT_POINTS;

  return (
    <motion.div
      initial={{ y: 36, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 28, opacity: 0 }}
      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
      className="pointer-events-auto fixed inset-0 z-35 flex items-end justify-center bg-[#071124]/68 px-3 pt-16 pb-safe sm:items-center sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Kuis Bahasa Madura"
    >
      {/* Warm Nusantara ivory panel (no backdrop-blur over WebGL) */}
      <div className="flex max-h-[84dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-[#FAF6EE] text-[#111827] shadow-2xl ring-2 ring-[#D99B26]/60">
        {/* Progress hairline */}
        <div className="h-1.5 w-full bg-[#0B182E]/10">
          <div
            ref={timerBarRef}
            className="h-full origin-left"
            style={{ transform: 'scaleX(1)', backgroundColor: tier.colorHex }}
          />
        </div>

        {/* Clean Modern Nusantara Top Header */}
        <div className="bg-[#0B182E] px-5 py-3.5 text-[#FAF6EE] sm:px-6">
          <div
            className={`flex items-center gap-2 text-xs font-bold ${
              isPalBonus ? 'text-[#34D399]' : 'text-[#F2B84B]'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>
              {isPalBonus
                ? 'Bonus Pohon PAL (+30 Poin) · 3 Soal Bonus'
                : 'Kena Buah · 3 Soal Bahasa Madura'}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            {/* Step Progress Dots (1 / 2 / 3) */}
            <div className="flex items-center gap-2">
              {Array.from({ length: stepTotal }, (_, i) => {
                const idx = i + 1;
                const done = idx < stepIndex || (idx === stepIndex && Boolean(result));
                const active = idx === stepIndex && !result;
                return (
                  <span
                    key={idx}
                    className={`flex h-6 min-w-6 items-center justify-center rounded-lg px-1.5 font-mono text-[11px] font-bold transition-colors ${
                      done
                        ? 'bg-[#10B981] text-white'
                        : active
                          ? 'bg-[#F2B84B] text-[#0B182E]'
                          : 'bg-white/12 text-white/60'
                    }`}
                  >
                    {idx}
                  </span>
                );
              })}
              <span className="ml-1 text-xs font-semibold text-white/80">
                Soal {stepIndex}/{stepTotal} · Benar +{activeCorrectPoints} / Salah{' '}
                {QUIZ_WRONG_PENALTY}
              </span>
            </div>

            <div className="flex items-center gap-2.5 font-mono text-xs font-bold tabular-nums">
              {streak >= 2 && (
                <span className="text-[#34D399]">Kombo {streak}x</span>
              )}
              <span className="text-[#F2B84B]">{currentPoints} pt</span>
              <span className="text-white/65">N.{currentScore}</span>
            </div>
          </div>
        </div>

        {/* Scrollable question & answer choices */}
        <div className="clean-scroll overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
          <p className="mb-1.5 text-[11px] font-bold tracking-wide text-[#525B6B] uppercase">
            {question.topic} ·{' '}
            <span style={{ color: tier.colorHex }}>{tier.badgeName}</span>
          </p>

          {question.poemLines && question.poemLines.length > 0 && (
            <div className="mb-3.5 rounded-2xl border border-[#D99B26]/30 bg-white px-4 py-3 text-[15px] leading-relaxed font-medium text-[#1F2937] italic">
              {question.poemLines.map((line, idx) => (
                <p key={idx}>{line}</p>
              ))}
            </div>
          )}

          <h2 className="font-display text-[17px] leading-snug font-bold text-[#0B182E] sm:text-xl">
            {renderPromptWithHighlight(question.prompt, question.highlightTerm)}
          </h2>

          <div className="my-3">
            <NusantaraMotifDivider />
          </div>

          <div
            ref={optionsContainerRef}
            className="grid grid-cols-1 gap-2.5 sm:gap-3"
          >
            {question.options.map((option) => {
              const isSelected = selectedId === option.id;
              const isCorrectChoice = result?.correctOptionId === option.id;
              const isWrongSelection = Boolean(result && isSelected && !result.isCorrect);

              let buttonStyle =
                'bg-white text-[#111827] border-[#0B182E]/12 hover:border-[#D99B26] hover:bg-[#FFFDF8]';
              let letterStyle = 'bg-[#EFE8D8] text-[#0B182E]';

              if (result) {
                if (isCorrectChoice && (showExplanationFeedback || result.isCorrect)) {
                  buttonStyle =
                    'bg-[#EBF7F2] text-[#084C35] border-[#0D8A5F] ring-1 ring-[#0D8A5F]/25';
                  letterStyle = 'bg-[#0D8A5F] text-white';
                } else if (isWrongSelection) {
                  buttonStyle =
                    'bg-[#FDF1EF] text-[#7D1F13] border-[#C83E2B] ring-1 ring-[#C83E2B]/25';
                  letterStyle = 'bg-[#C83E2B] text-white';
                } else {
                  buttonStyle = 'bg-white/60 text-[#6B7280] border-black/6 opacity-60';
                }
              } else if (isSelected) {
                buttonStyle = 'bg-[#0B182E] text-white border-[#0B182E]';
                letterStyle = 'bg-[#D99B26] text-[#0B182E]';
              }

              return (
                <button
                  key={option.id}
                  data-opt-btn
                  type="button"
                  disabled={Boolean(result) || submitting}
                  onClick={() => handleChoose(option.id)}
                  className={`flex min-h-[50px] w-full items-center gap-3.5 rounded-2xl border px-3.5 py-2.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#C83E2B] active:scale-[0.99] ${buttonStyle}`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-bold transition-colors ${letterStyle}`}
                  >
                    {option.label}
                  </span>
                  <span className="flex-1 text-[15px] leading-snug font-medium">
                    {option.text}
                  </span>
                  {result &&
                    isCorrectChoice &&
                    (showExplanationFeedback || result.isCorrect) && (
                      <CheckCircle2
                        className="h-5 w-5 shrink-0 text-[#0D8A5F]"
                        aria-hidden="true"
                      />
                    )}
                  {result && isWrongSelection && (
                    <XCircle
                      className="h-5 w-5 shrink-0 text-[#C83E2B]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Instant Feedback: Full explanation OR quiet 1-second auto-advance */}
          {result && showExplanationFeedback && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="mt-4 border-t border-[#D99B26]/30 pt-4"
            >
              <div className="flex items-start gap-3">
                {result.isCorrect ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0D8A5F]" />
                ) : (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#C83E2B]" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span
                      className={`text-sm font-bold ${
                        result.isCorrect ? 'text-[#0D8A5F]' : 'text-[#C83E2B]'
                      }`}
                    >
                      {result.isCorrect
                        ? 'Bhender! Jawaban Benar'
                        : "Ghi' Ta' Tèppa' · Jawaban Kurang Tepat"}
                    </span>
                    <span
                      className={`rounded-lg px-2 py-0.5 font-mono text-xs font-bold tabular-nums ${
                        result.isCorrect
                          ? 'bg-[#DCFCE7] text-[#065F46]'
                          : 'bg-[#FEE2E2] text-[#991B1B]'
                      }`}
                    >
                      {result.pointsAwarded >= 0
                        ? `+${result.pointsAwarded} poin`
                        : `${result.pointsAwarded} poin`}
                    </span>
                  </div>
                  <p className="mt-1 text-[13.5px] leading-relaxed text-[#374151]">
                    {result.explanation}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onContinue}
                className={`mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-bold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B182E] active:scale-[0.99] ${
                  isLastStep
                    ? 'bg-[#059669] hover:bg-[#047857]'
                    : 'bg-[#C83E2B] hover:bg-[#A9301F]'
                }`}
              >
                <span>{continueLabel}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </motion.div>
          )}

          {result && !showExplanationFeedback && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="mt-3.5 flex items-center justify-between border-t border-[#D99B26]/25 pt-3 text-xs font-semibold"
            >
              <span
                className={result.isCorrect ? 'text-[#0D8A5F]' : 'text-[#C83E2B]'}
              >
                {result.isCorrect
                  ? `Bhender! +${result.pointsAwarded} poin`
                  : `Ghi' Ta' Tèppa' (${result.pointsAwarded} poin)`}
              </span>
              <span className="text-[#525B6B]">
                {isLastStep ? 'Kembali ke Mode View...' : 'Soal berikutnya...'}
              </span>
            </motion.div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
