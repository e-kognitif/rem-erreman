import { useState } from 'react';
import { motion } from 'motion/react';
import { Check, Copy, Lock, Radio, Sparkles } from 'lucide-react';
import type { PublicActiveRoom } from '../services/peerMultiplayer';
import { soundEngine } from '../audio/soundEngine';

interface PublicRoomCodeBannerProps {
  room: PublicActiveRoom;
  currentInputCode: string;
  variant: 'desktop' | 'mobile';
  onApplyCode: (code: string) => void;
  onOpenTeacherDashboard: () => void;
}

export function PublicRoomCodeBanner({
  room,
  currentInputCode,
  variant,
  onApplyCode,
  onOpenTeacherDashboard,
}: PublicRoomCodeBannerProps) {
  const [copied, setCopied] = useState(false);

  const isLocalHost = room.source === 'local-host';
  const isApplied = currentInputCode.trim().toUpperCase() === room.roomCode;
  const chars = room.roomCode.split('');

  const handleCopy = async () => {
    soundEngine.playUiClick();
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback: apply code directly if clipboard permission denied
      onApplyCode(room.roomCode);
    }
  };

  const handleApply = () => {
    soundEngine.playUiClick();
    onApplyCode(room.roomCode);
  };

  if (variant === 'mobile') {
    return (
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="pointer-events-auto flex items-center justify-between gap-2.5 rounded-2xl border border-[#F2B84B]/55 bg-[#0B182E]/95 px-3 py-2 text-white shadow-xl ring-1 ring-black/40 backdrop-blur-md sm:gap-3 sm:px-3.5 sm:py-2.5 md:hidden"
        aria-live="polite"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white/80">
            <Radio className="h-3.5 w-3.5 shrink-0 text-[#34D399]" />
            <span className="truncate">Kode Room Aktif</span>
            {room.source !== 'url' && (
              <>
                <span aria-hidden="true" className="text-white/40">
                  ·
                </span>
                <span className="shrink-0 tabular-nums text-[#F2B84B]">
                  {room.connectedPeers} siswa
                </span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={isLocalHost ? handleCopy : handleApply}
            aria-label={`Kode Room Kelas ${room.roomCode}`}
            className="mt-1.5 flex items-center gap-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2B84B]"
          >
            {chars.map((ch, idx) => (
              <span
                key={`${ch}-${idx}`}
                className="flex h-10 min-w-[34px] items-center justify-center rounded-lg border border-[#F2B84B]/35 bg-[#132645] font-mono text-2xl leading-none font-bold text-[#FDE047] tabular-nums shadow-inner sm:h-11 sm:min-w-[40px] sm:text-3xl"
              >
                {ch}
              </span>
            ))}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {isLocalHost ? (
            <>
              <button
                type="button"
                onClick={handleCopy}
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#F2B84B] px-3 text-xs font-bold whitespace-nowrap text-[#0B182E] transition-colors hover:bg-[#E5A935]"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'Disalin' : 'Salin'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onOpenTeacherDashboard();
                }}
                aria-label="Buka Dashboard Guru"
                title="Buka Dashboard Guru"
                className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-white/15 bg-white/10 text-[#F2B84B] transition-colors hover:bg-white/20"
              >
                <Lock className="h-4 w-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleApply}
              className={`flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold whitespace-nowrap transition-colors ${
                isApplied
                  ? 'bg-[#0D8A5F] text-white'
                  : 'bg-[#F2B84B] text-[#0B182E] hover:bg-[#E5A935]'
              }`}
            >
              {isApplied ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Terisi</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Pakai</span>
                </>
              )}
            </button>
          )}
        </div>
      </motion.div>
    );
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Kode Room Kelas Aktif"
      aria-live="polite"
      className="pointer-events-auto w-fit max-w-full rounded-2xl border border-[#F2B84B]/55 bg-[#0B182E]/95 p-3.5 text-white shadow-2xl ring-1 ring-black/40 backdrop-blur-md lg:p-4 xl:p-5"
    >
      {/* Clean unboxed metadata row */}
      <div className="flex items-center justify-between gap-3 text-xs font-semibold text-white/80">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 shrink-0 text-[#34D399]" />
          <span>Kode Room Kelas Aktif</span>
          {room.source !== 'url' && (
            <>
              <span aria-hidden="true" className="text-white/35">
                ·
              </span>
              <span className="tabular-nums text-[#F2B84B]">
                {room.connectedPeers} siswa
              </span>
            </>
          )}
        </div>
      </div>

      {/* Large, Modern Character Tile Readout */}
      <button
        type="button"
        onClick={isLocalHost ? handleCopy : handleApply}
        title={isLocalHost ? 'Klik untuk menyalin Kode Room' : 'Klik untuk mengisi Kode Room otomatis'}
        className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl text-left transition-transform active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2B84B] lg:mt-3 lg:gap-2"
      >
        {chars.map((ch, idx) => (
          <span
            key={`${ch}-${idx}`}
            className="flex h-12 min-w-[40px] items-center justify-center rounded-xl border border-[#F2B84B]/35 bg-[#132645] font-mono text-3xl leading-none font-bold text-[#FDE047] tabular-nums shadow-inner lg:h-14 lg:min-w-[48px] lg:text-4xl xl:h-16 xl:min-w-[56px] xl:text-[2.75rem]"
          >
            {ch}
          </span>
        ))}
      </button>

      {/* Clean Single-Line Action Bar */}
      <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
        <p className="text-xs text-white/75">
          {isLocalHost
            ? 'Tampil otomatis di halaman depan siswa'
            : isApplied
              ? 'Kode sudah masuk di kolom Kode Room Guru'
              : 'Masukkan kode ini untuk main bersama kelas'}
        </p>

        <div className="flex shrink-0 items-center gap-2">
          {isLocalHost ? (
            <>
              <button
                type="button"
                onClick={handleCopy}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F2B84B] px-3.5 text-xs font-bold whitespace-nowrap text-[#0B182E] transition-colors hover:bg-[#E5A935]"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'Tersalin' : 'Salin Kode'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  onOpenTeacherDashboard();
                }}
                className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-white/20"
              >
                <Lock className="h-3.5 w-3.5 text-[#F2B84B]" />
                <span>Dashboard</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleApply}
                className={`flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold whitespace-nowrap transition-colors ${
                  isApplied
                    ? 'bg-[#0D8A5F] text-white'
                    : 'bg-[#F2B84B] text-[#0B182E] hover:bg-[#E5A935]'
                }`}
              >
                {isApplied ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>Kode Terisi</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Pakai Kode</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleCopy}
                aria-label="Salin Kode Room"
                title="Salin Kode Room"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/20"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-[#34D399]" />
                ) : (
                  <Copy className="h-4 w-4 text-[#F2B84B]" />
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </motion.section>
  );
}
