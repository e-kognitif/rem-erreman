import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Crown, Trophy, X } from 'lucide-react';
import type { ClassRoom, LeaderboardEntry } from '../shared/types';

interface LeaderboardModalProps {
  entries: LeaderboardEntry[];
  currentSessionId?: string | null;
  connected: boolean;
  onClose: () => void;
}

export function LeaderboardModal({
  entries,
  currentSessionId,
  onClose,
}: LeaderboardModalProps) {
  const [filter, setFilter] = useState<'ALL' | ClassRoom>('ALL');

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.className) set.add(e.className);
    }
    return ['ALL', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'id'))];
  }, [entries]);

  useEffect(() => {
    if (filter !== 'ALL' && !classOptions.includes(filter)) {
      setFilter('ALL');
    }
  }, [filter, classOptions]);

  const filtered = useMemo(() => {
    if (filter === 'ALL') return entries;
    return entries.filter((e) => e.className === filter);
  }, [entries, filter]);

  const topThree = filtered.slice(0, 3);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#070F1E]/75 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Papan Peringkat"
    >
      <motion.div
        initial={{ y: 24, opacity: 0.95 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 24, opacity: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="flex h-[82dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-[#FAF6EE] text-[#0B182E] shadow-2xl ring-1 ring-[#D99B26]/35 sm:h-[76dvh] sm:rounded-3xl"
      >
        {/* Clean Minimalist Indigo Header */}
        <div className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#0B182E] px-5 py-4 text-white sm:px-6">
          <div>
            <h2 className="font-display text-lg leading-tight font-bold tracking-tight text-white sm:text-xl">
              Papan Peringkat
            </h2>
            <p className="mt-0.5 font-display text-xs font-medium text-[#F2B84B] italic">
              rem èrreman · bherka&apos; tor ngèteg pa sèlè&apos;
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup papan peringkat"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Clean Segmented Class Filter */}
        {classOptions.length > 1 && (
          <div className="border-b border-[#0B182E]/8 bg-[#F2ECE0] px-5 py-2.5 sm:px-6">
            <div className="clean-scroll flex items-center gap-1 overflow-x-auto rounded-xl bg-[#E4DDD0] p-1">
              {classOptions.map((opt) => {
                const active = filter === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setFilter(opt)}
                    className={`min-h-[32px] shrink-0 rounded-lg px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-[#0B182E] text-[#F2B84B] shadow-xs'
                        : 'text-[#374151] hover:text-[#0B182E]'
                    }`}
                  >
                    {opt === 'ALL' ? 'Semua' : `Kelas ${opt}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Ranked Content */}
        <div className="clean-scroll flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          {filtered.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B182E]/6 text-[#D99B26]">
                <Trophy className="h-6 w-6" />
              </div>
              <p className="mt-3 font-display text-base font-bold text-[#0B182E]">
                Belum Ada Peringkat
              </p>
              <p className="mt-1 text-xs text-[#525B6B]">
                Skor pemain tampil otomatis saat permainan berlangsung.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Top 3 Clean Podium Cards */}
              {topThree.length > 0 && (
                <div className="grid grid-cols-3 gap-2.5">
                  {topThree.map((entry, idx) => {
                    const rank = idx + 1;
                    const isMe = entry.sessionId === currentSessionId;
                    const isFirst = rank === 1;
                    return (
                      <div
                        key={entry.sessionId}
                        className={`flex flex-col justify-between rounded-2xl border p-3 transition-shadow ${
                          isFirst
                            ? 'border-[#D99B26] bg-[#0B182E] text-white shadow-md'
                            : 'border-[#0B182E]/10 bg-white text-[#0B182E]'
                        } ${isMe ? 'ring-2 ring-[#C83E2B]' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`inline-flex items-center gap-1 font-mono text-xs font-bold tabular-nums ${
                              isFirst ? 'text-[#F2B84B]' : 'text-[#C83E2B]'
                            }`}
                          >
                            {isFirst && <Crown className="h-3.5 w-3.5" />}
                            #{rank}
                          </span>
                          <span
                            className={`truncate text-[11px] font-medium ${
                              isFirst ? 'text-white/70' : 'text-[#525B6B]'
                            }`}
                          >
                            Kls {entry.className}
                          </span>
                        </div>

                        <p className="mt-2 truncate text-xs font-bold sm:text-sm">
                          {entry.studentName}
                        </p>

                        <div className="mt-2.5 flex items-baseline justify-between border-t border-current/10 pt-2">
                          <span className="font-mono text-base leading-none font-bold tabular-nums">
                            {entry.gamePoints}
                            <span className="ml-0.5 text-[10px] font-normal opacity-75">
                              pt
                            </span>
                          </span>
                          <span
                            className={`font-mono text-[10px] font-semibold tabular-nums ${
                              isFirst ? 'text-[#34D399]' : 'text-[#059669]'
                            }`}
                          >
                            {entry.palCount} PAL
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Clean Single-Line Ranked List */}
              <div className="divide-y divide-[#0B182E]/8 overflow-hidden rounded-2xl border border-[#0B182E]/10 bg-white">
                {filtered.map((entry, idx) => {
                  const rank = idx + 1;
                  const isMe = entry.sessionId === currentSessionId;
                  return (
                    <div
                      key={entry.sessionId}
                      className={`flex items-center justify-between gap-3 px-4 py-3 ${
                        isMe ? 'bg-[#FDF4F2]' : ''
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`w-6 shrink-0 font-mono text-xs font-bold tabular-nums ${
                            rank <= 3 ? 'text-[#C83E2B]' : 'text-[#525B6B]'
                          }`}
                        >
                          {rank}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-[#0B182E]">
                              {entry.studentName}
                            </p>
                            {isMe && (
                              <span className="shrink-0 text-[11px] font-bold text-[#C83E2B]">
                                · Kamu
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#525B6B] tabular-nums">
                            Kelas {entry.className} · {entry.palCount} PAL · {entry.correctCount}/{entry.answeredCount} benar
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right font-mono tabular-nums">
                        <span className="text-base font-bold text-[#0B182E]">
                          {entry.gamePoints}
                        </span>
                        <span className="ml-1 text-xs font-medium text-[#525B6B]">
                          pt
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
