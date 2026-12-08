import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileSpreadsheet,
  Link2,
  Lock,
  LogOut,
  Play,
  Radio,
  RefreshCw,
  Search,
  Trash2,
  Users,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import {
  DIFFICULTY_CONFIG,
  type BotDifficulty,
  type ClassRoom,
  type TeacherDashboardPayload,
  type TeacherStudentRecord,
} from '../shared/types';
import {
  apiTeacherDeleteSession,
  apiTeacherLogin,
  apiTeacherResetAll,
  apiTeacherStartNewRound,
  apiTeacherUpdateSettings,
  isKnownStaticHost,
} from '../services/realtimeClient';
import {
  buildRoomShareUrl,
  generateRoomCode,
  peerMultiplayer,
  type PeerHostStatus,
} from '../services/peerMultiplayer';
import { hasLocalTeacherPin, staticFallbackEngine } from '../services/staticFallbackEngine';

interface TeacherDashboardProps {
  token: string | null;
  dashboard: TeacherDashboardPayload | null;
  connected: boolean;
  onAuthenticated: (token: string, dashboard: TeacherDashboardPayload) => void;
  onDashboardUpdate: (dashboard: TeacherDashboardPayload) => void;
  onLogout: () => void;
  onClose: () => void;
}

type DashboardTab = 'students' | 'questions' | 'classes';

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}d`;
}

function escapeExcelHtml(val: string | number): string {
  const raw = String(val);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return safe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatIsoToWib(iso: string | null): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function TeacherDashboard({
  token,
  dashboard,
  connected,
  onAuthenticated,
  onDashboardUpdate,
  onLogout,
  onClose,
}: TeacherDashboardProps) {
  const [passcode, setPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<DashboardTab>('students');
  const [classFilter, setClassFilter] = useState<'ALL' | ClassRoom>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [hostStatus, setHostStatus] = useState<PeerHostStatus>(() =>
    peerMultiplayer.getHostStatus(),
  );
  const [copiedKind, setCopiedKind] = useState<'code' | 'link' | null>(null);
  const [showGuide, setShowGuide] = useState<boolean>(true);
  const isFirstStaticPin = useMemo(
    () => isKnownStaticHost() && !hasLocalTeacherPin(),
    [],
  );

  useEffect(() => {
    const unsub = peerMultiplayer.subscribeHostStatus((st) => {
      setHostStatus(st);
    });
    return unsub;
  }, []);

  const dynamicClasses = useMemo(() => {
    const set = new Set<string>();
    for (const s of dashboard?.students ?? []) {
      if (s.className) set.add(s.className);
    }
    return ['ALL', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'id'))];
  }, [dashboard]);

  useEffect(() => {
    if (classFilter !== 'ALL' && !dynamicClasses.includes(classFilter)) {
      setClassFilter('ALL');
    }
  }, [classFilter, dynamicClasses]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passcode.trim() || authLoading) return;
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await apiTeacherLogin(passcode.trim());
      setPasscode('');
      onAuthenticated(res.token, res.dashboard);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Kode akses guru tidak sesuai.',
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const filteredStudents = useMemo(() => {
    const list = dashboard?.students ?? [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((s) => {
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (q && !s.studentName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [dashboard, classFilter, searchQuery]);

  const handleExportXls = () => {
    if (!dashboard) return;
    const todayLabel = new Date().toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
    const filterLabel =
      classFilter === 'ALL' ? 'Semua Kelas' : `Kelas ${classFilter}`;
    const avgScore =
      filteredStudents.length > 0
        ? (
            filteredStudents.reduce((acc, s) => acc + s.score, 0) /
            filteredStudents.length
          ).toFixed(1)
        : '0';

    const tableRows = filteredStudents
      .map((s, idx) => {
        const bg = idx % 2 === 0 ? '#FFFFFF' : '#F8F6F1';
        const statusBg = s.status === 'finished' ? '#DCFCE7' : '#FEF3C7';
        const statusColor = s.status === 'finished' ? '#065F46' : '#92400E';
        const scoreColor =
          s.score >= 80 ? '#065F46' : s.score >= 60 ? '#B45309' : '#B91C1C';
        return `<tr style="background:${bg};">
          <td style="text-align:center;border:1px solid #D6D3CB;padding:6px 8px;">${idx + 1}</td>
          <td style="border:1px solid #D6D3CB;padding:6px 10px;font-weight:bold;color:#0B182E;">${escapeExcelHtml(s.studentName)}</td>
          <td style="text-align:center;border:1px solid #D6D3CB;padding:6px 8px;font-weight:bold;">${escapeExcelHtml(s.className)}</td>
          <td style="text-align:center;border:1px solid #D6D3CB;padding:6px 8px;background:${statusBg};color:${statusColor};font-weight:bold;">${s.status === 'finished' ? 'Selesai' : 'Aktif'}</td>
          <td style="text-align:center;border:1px solid #D6D3CB;padding:6px 8px;font-weight:bold;font-size:12pt;color:#0B182E;">${s.gamePoints}</td>
          <td style="text-align:center;border:1px solid #D6D3CB;padding:6px 8px;font-weight:bold;color:#065F46;">${s.palCount}</td>
          <td style="text-align:center;border:1px solid #D6D3CB;padding:6px 8px;font-weight:bold;color:#B91C1C;">${s.foundCount}</td>
          <td style="text-align:center;border:1px solid #D6D3CB;padding:6px 8px;font-weight:bold;color:${scoreColor};">${s.score}</td>
          <td style="text-align:center;border:1px solid #D6D3CB;padding:6px 8px;">${s.correctCount} / ${s.answeredCount}</td>
          <td style="text-align:center;border:1px solid #D6D3CB;padding:6px 8px;">${s.maxStreak}x</td>
          <td style="text-align:center;border:1px solid #D6D3CB;padding:6px 8px;">${formatDuration(s.elapsedSeconds)}</td>
          <td style="border:1px solid #D6D3CB;padding:6px 8px;">${escapeExcelHtml(formatIsoToWib(s.startedAt))}</td>
          <td style="border:1px solid #D6D3CB;padding:6px 8px;">${escapeExcelHtml(formatIsoToWib(s.finishedAt))}</td>
        </tr>`;
      })
      .join('');

    const htmlDoc = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8" />
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Hasil Petak Umpet</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
<style>
  body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; color: #111827; }
  table { border-collapse: collapse; width: 100%; }
</style>
</head>
<body>
  <table>
    <tr>
      <td colspan="13" style="background:#0B182E;color:#F2B84B;font-size:15pt;font-weight:bold;padding:12px 14px;border:1px solid #0B182E;">
        LAPORAN HASIL BELAJAR BAHASA MADURA — REM ÈRREMAN (BHERKA' TOR NGÈTEG PA SÈLÈ') 3D
      </td>
    </tr>
    <tr>
      <td colspan="13" style="background:#FAF6EE;color:#374151;font-size:10pt;padding:7px 14px;border:1px solid #D6D3CB;">
        Filter: <b>${escapeExcelHtml(filterLabel)}</b> &nbsp;|&nbsp; Tanggal Unduh: <b>${escapeExcelHtml(todayLabel)}</b> &nbsp;|&nbsp; Jumlah Murid: <b>${filteredStudents.length}</b> &nbsp;|&nbsp; Rata-rata Nilai: <b>${avgScore}</b>
      </td>
    </tr>
    <tr><td colspan="13" style="height:8px;"></td></tr>
    <tr style="background:#162F52;color:#FFFFFF;font-weight:bold;text-align:center;">
      <th style="border:1px solid #0B182E;padding:8px 6px;width:42px;">No</th>
      <th style="border:1px solid #0B182E;padding:8px 10px;width:210px;text-align:left;">Asmana Sampeyan</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:76px;">Kelas</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:96px;">Status</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:96px;background:#D99B26;color:#0B182E;">Total Poin</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:78px;">PAL (+30)</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:84px;">Kena Buah</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:80px;">Nilai</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:92px;">Soal Benar</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:72px;">Kombo</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:85px;">Durasi</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:145px;">Waktu Mulai</th>
      <th style="border:1px solid #0B182E;padding:8px 8px;width:145px;">Waktu Selesai</th>
    </tr>
    ${tableRows}
  </table>
</body>
</html>`;

    const blob = new Blob([`\uFEFF${htmlDoc}`], {
      type: 'application/vnd.ms-excel;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hasil-rem-erreman-bahasa-madura-${new Date()
      .toISOString()
      .slice(0, 10)}.xls`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    if (!dashboard || filteredStudents.length === 0) return;
    const escapeCsv = (val: string | number) => {
      const raw = String(val);
      const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const headers = [
      'No',
      'Asmana Sampeyan',
      'Kelas',
      'Status',
      'Total Poin',
      'PAL (+30)',
      'Kena Buah',
      'Nilai (0-100)',
      'Soal Benar',
      'Soal Dijawab',
      'Kombo Terbaik',
      'Durasi',
      'Waktu Mulai',
      'Waktu Selesai',
    ];
    const rows = filteredStudents.map((s, idx) => [
      idx + 1,
      s.studentName,
      s.className,
      s.status === 'finished' ? 'Selesai' : 'Bermain',
      s.gamePoints,
      s.palCount,
      s.foundCount,
      s.score,
      s.correctCount,
      s.answeredCount,
      `${s.maxStreak}x`,
      formatDuration(s.elapsedSeconds),
      formatIsoToWib(s.startedAt),
      formatIsoToWib(s.finishedAt),
    ]);
    const csvContent = [headers, ...rows]
      .map((line) => line.map(escapeCsv).join(','))
      .join('\r\n');

    const blob = new Blob([`\uFEFF${csvContent}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hasil-rem-erreman-bahasa-madura-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleStartHostRoom = async (freshRandom = false) => {
    if (busyAction) return;
    setActionError(null);
    setBusyAction(true);
    try {
      await peerMultiplayer.startHost(freshRandom ? generateRoomCode(5) : undefined);
      onDashboardUpdate(staticFallbackEngine.getTeacherDashboard());
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Gagal membuka Room Host P2P.',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleStopHostRoom = () => {
    peerMultiplayer.stopHost();
  };

  const handleCopyText = async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind(null), 2000);
    } catch {
      setActionError('Gagal menyalin otomatis. Silakan salin kode secara manual.');
    }
  };

  const handleTeacherActionError = (err: unknown, fallbackMsg: string) => {
    const status = (err as { status?: number })?.status;
    if (status === 401) {
      setAuthError('Sesi guru telah berakhir. Silakan masuk kembali.');
      onLogout();
      return;
    }
    setActionError(err instanceof Error ? err.message : fallbackMsg);
  };

  const handleDeleteStudent = async (sessionId: string) => {
    if (!token || busyAction) return;
    setActionError(null);
    setBusyAction(true);
    try {
      const res = await apiTeacherDeleteSession(token, sessionId);
      onDashboardUpdate(res.dashboard);
    } catch (err) {
      handleTeacherActionError(err, 'Gagal menghapus data murid.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleResetAll = async () => {
    if (!token || busyAction) return;
    setActionError(null);
    setBusyAction(true);
    try {
      const res = await apiTeacherResetAll(token);
      onDashboardUpdate(res.dashboard);
      setConfirmReset(false);
    } catch (err) {
      handleTeacherActionError(err, 'Gagal mereset semua data sesi.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleExplanationFeedback = async () => {
    if (!token || !dashboard || busyAction) return;
    setActionError(null);
    setBusyAction(true);
    try {
      const next = !dashboard.settings.showExplanationFeedback;
      const res = await apiTeacherUpdateSettings(token, {
        showExplanationFeedback: next,
      });
      onDashboardUpdate(res.dashboard);
    } catch (err) {
      handleTeacherActionError(err, 'Gagal menyimpan pengaturan feedback.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSetBotDifficulty = async (botDifficulty: BotDifficulty) => {
    if (!token || !dashboard || busyAction) return;
    if (dashboard.settings.botDifficulty === botDifficulty) return;
    setActionError(null);
    setBusyAction(true);
    try {
      const res = await apiTeacherUpdateSettings(token, {
        botDifficulty,
      });
      onDashboardUpdate(res.dashboard);
    } catch (err) {
      handleTeacherActionError(err, 'Gagal mengubah level penjaga Keenan & Zaura.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleStartNewRound = async () => {
    if (!token || busyAction) return;
    setActionError(null);
    setBusyAction(true);
    try {
      const res = await apiTeacherStartNewRound(token);
      onDashboardUpdate(res.dashboard);
    } catch (err) {
      handleTeacherActionError(err, 'Gagal mengumpulkan pemain di dekat PAL.');
    } finally {
      setBusyAction(false);
    }
  };

  // Minimalist Teacher Login Gate (Zero password hints)
  if (!token || !dashboard) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#070F1E]/80 p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Masuk Dashboard Guru"
      >
        <motion.div
          initial={{ scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.96, opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="w-full max-w-sm rounded-3xl bg-[#F8F6F1] p-6 text-[#111827] shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#0B162C] text-white">
              <Lock className="h-5 w-5" />
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="flex h-11 w-11 items-center justify-center rounded-xl text-[#525B6B] transition-colors hover:bg-black/6"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <h2 className="mt-4 font-display text-xl font-bold text-[#0B162C]">
            Dashboard Guru
          </h2>
          <p className="mt-1 text-sm text-[#525B6B]">
            {isFirstStaticPin
              ? 'Buat PIN guru baru (minimal 4 karakter) untuk perangkat ini guna membuka Room Kelas P2P dan menyimpan rekap nilai lokal.'
              : 'Masukkan kode akses guru untuk membuka Room Kelas P2P, mengatur penjaga Zaura / Keenan, dan mengunduh rekap nilai.'}
          </p>

          <form onSubmit={handleLogin} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="teacher-passcode"
                className="block text-xs font-semibold text-[#374151]"
              >
                Kode Akses Guru
              </label>
              <input
                id="teacher-passcode"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Masukkan kode akses"
                className="mt-1.5 h-12 w-full rounded-xl border border-black/15 bg-white px-4 font-mono text-base tracking-widest text-[#0B162C] outline-none transition-colors focus:border-[#0B162C]"
              />
            </div>

            {authError && (
              <p className="text-xs font-medium text-[#C83E2B]" role="alert">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading || passcode.trim().length === 0}
              className="flex h-12 w-full items-center justify-center rounded-xl bg-[#0B162C] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#172C52] disabled:opacity-50"
            >
              {authLoading ? 'Memverifikasi...' : 'Masuk Dashboard'}
            </button>
          </form>
        </motion.div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 flex flex-col bg-[#F8F6F1] text-[#111827]"
      role="dialog"
      aria-modal="true"
      aria-label="Dashboard Guru Real-Time"
    >
      {/* Clean 3-Zone Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-black/10 bg-white px-4 py-3 sm:px-8">
        <div className="min-w-0">
          <div className="flex flex-col">
            <h1 className="truncate font-display text-lg font-bold text-[#0B162C] sm:text-xl">
              Dashboard Guru · rem èrreman
            </h1>
            <span className="font-display text-xs font-semibold text-[#C83E2B] italic">
              bherka&apos; tor ngèteg pa sèlè&apos;
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[#525B6B]">
            {hostStatus.state === 'open' && hostStatus.roomCode
              ? `Host Room P2P Aktif (${hostStatus.roomCode}) · ${hostStatus.connectedPeers} siswa terhubung`
              : connected
                ? 'Tersambung · Penyimpanan Lokal Aktif'
                : 'Mode Lokal · Klik Buka Room Kelas untuk Multiplayer P2P'}{' '}
            · Penjaga{' '}
            {dashboard.settings.botDifficulty === 'hard'
              ? 'Keenan (Level Sulit)'
              : 'Zaura (Level Sedang)'}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={handleStartNewRound}
            disabled={busyAction}
            className="flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0D8A5F] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#0B714E] disabled:opacity-45"
          >
            <Play className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Kumpulkan Dekat PAL</span>
          </button>
          <button
            type="button"
            onClick={handleExportXls}
            disabled={filteredStudents.length === 0}
            title="Unduh Rekap Excel (.xls)"
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-black/12 bg-white px-3 text-xs font-semibold text-[#0B162C] transition-colors hover:bg-[#F3F0E8] disabled:opacity-45"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#0D8A5F]" />
            <span className="hidden sm:inline">XLS</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredStudents.length === 0}
            title="Unduh Rekap CSV (.csv)"
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-black/12 bg-white px-3 text-xs font-semibold text-[#0B162C] transition-colors hover:bg-[#F3F0E8] disabled:opacity-45"
          >
            <Download className="h-4 w-4 text-[#C83E2B]" />
            <span className="hidden sm:inline">CSV</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Keluar dari Dashboard Guru"
            className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-black/12 px-3 text-xs font-semibold text-[#525B6B] transition-colors hover:bg-[#FDF1EF] hover:text-[#C83E2B]"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden lg:inline">Keluar</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kembali ke Permainan"
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0B162C] text-white transition-colors hover:bg-[#172C52]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Area */}
      <div className="clean-scroll flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8">
          {actionError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-2xl border border-[#C83E2B]/30 bg-[#FDF1EF] px-4 py-3 text-xs font-semibold text-[#991B1B]"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                aria-label="Tutup pesan galat"
                className="rounded-lg p-1 text-[#991B1B] hover:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* PEERJS P2P HOST ROOM CARD (GitHub Pages Serverless Multiplayer) */}
          <section className="overflow-hidden rounded-3xl border border-[#D99B26]/45 bg-[#0B182E] text-white shadow-lg">
            <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold uppercase ${
                      hostStatus.state === 'open'
                        ? 'bg-[#0D8A5F] text-white'
                        : 'bg-white/10 text-[#F2B84B]'
                    }`}
                  >
                    <Radio className="h-3.5 w-3.5" />
                    {hostStatus.state === 'open'
                      ? `Host Aktif · ${hostStatus.connectedPeers} Siswa`
                      : hostStatus.state === 'starting'
                        ? 'Membuka Room...'
                        : 'Host Room P2P (PeerJS)'}
                  </span>
                  <span className="text-xs text-white/70">
                    1 Kode aktif untuk semua kelas &amp; perangkat · Tanpa batas waktu
                  </span>
                </div>

                {hostStatus.state === 'open' && hostStatus.roomCode ? (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <div className="rounded-2xl border border-[#F2B84B]/50 bg-[#132645] px-4 py-2">
                      <p className="text-[10px] font-semibold tracking-wider text-white/65 uppercase">
                        Kode Room Kelas
                      </p>
                      <p className="font-mono text-2xl font-bold tracking-[0.22em] text-[#FDE047] sm:text-3xl">
                        {hostStatus.roomCode}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyText(hostStatus.roomCode!, 'code')}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#F2B84B] px-3.5 text-xs font-bold text-[#0B182E] transition-colors hover:bg-[#E5A935]"
                      >
                        {copiedKind === 'code' ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        <span>{copiedKind === 'code' ? 'Kode Tersalin' : 'Salin Kode'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(buildRoomShareUrl(hostStatus.roomCode!), 'link')
                        }
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/12 px-3.5 text-xs font-bold text-white transition-colors hover:bg-white/20"
                      >
                        {copiedKind === 'link' ? (
                          <Check className="h-4 w-4 text-[#34D399]" />
                        ) : (
                          <Link2 className="h-4 w-4 text-[#F2B84B]" />
                        )}
                        <span>
                          {copiedKind === 'link' ? 'Tautan Tersalin' : 'Salin Tautan Siswa'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => handleStartHostRoom(true)}
                        title="Buat Kode Room Baru"
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white/85 hover:bg-white/20 disabled:opacity-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Kode Baru</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleStopHostRoom}
                        className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#C83E2B]/90 px-3 text-xs font-bold text-white hover:bg-[#C83E2B]"
                      >
                        <WifiOff className="h-3.5 w-3.5" />
                        <span>Tutup Room</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs leading-relaxed text-white/80 sm:text-sm">
                    Aktifkan <strong>1 Kode Room</strong> untuk semua kelas (Kelas 1–6 / semua rombel) dan semua perangkat secara real-time tanpa batas waktu. Kode akan langsung tampil &amp; terisi otomatis di halaman depan siswa.
                  </p>
                )}

                {hostStatus.error && (
                  <p className="mt-2 text-xs font-semibold text-[#FCA5A5]">
                    {hostStatus.error}
                  </p>
                )}
              </div>

              {hostStatus.state !== 'open' && (
                <button
                  type="button"
                  disabled={busyAction || hostStatus.state === 'starting'}
                  onClick={() => handleStartHostRoom(false)}
                  className="flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#F2B84B] px-5 text-sm font-bold text-[#0B182E] shadow-md transition-colors hover:bg-[#E5A935] disabled:opacity-55"
                >
                  <Radio className="h-4 w-4" />
                  <span>
                    {hostStatus.state === 'starting'
                      ? 'Membuka Room...'
                      : 'Buka Room Kelas (Host)'}
                  </span>
                </button>
              )}
            </div>

            {/* Practical Teacher Guide Drawer */}
            <div className="border-t border-white/10 bg-[#081224] px-5 py-3">
              <button
                type="button"
                onClick={() => setShowGuide((prev) => !prev)}
                className="flex w-full items-center justify-between text-left text-xs font-bold text-[#F2B84B]"
              >
                <span className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4" />
                  Petunjuk Praktis Guru (Mode Kelas P2P &amp; Unduh Nilai)
                </span>
                {showGuide ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>
              {showGuide && (
                <ol className="mt-2.5 grid grid-cols-1 gap-2 text-xs leading-relaxed text-white/82 sm:grid-cols-2 lg:grid-cols-4">
                  <li className="rounded-xl bg-white/6 p-2.5">
                    <strong className="text-[#FDE047]">1. Buka 1 Room Semua Kelas:</strong> Klik{' '}
                    <strong>Buka Room Kelas</strong> — 1 kode aktif real-time untuk semua kelas &amp; semua perangkat tanpa batas waktu.
                  </li>
                  <li className="rounded-xl bg-white/6 p-2.5">
                    <strong className="text-[#FDE047]">2. Terisi Otomatis di Siswa:</strong> Kode tampil rapi di halaman depan dan otomatis masuk ke kolom <strong>Kode Room Guru</strong> siswa.
                  </li>
                  <li className="rounded-xl bg-white/6 p-2.5">
                    <strong className="text-[#FDE047]">3. Aktif Terus Tanpa Batas:</strong> Selama room belum ditutup, tab Guru otomatis menjaga koneksi &amp; memulihkan room jika dimuat ulang.
                  </li>
                  <li className="rounded-xl bg-white/6 p-2.5">
                    <strong className="text-[#FDE047]">4. Unduh Rekap Nilai:</strong> Nilai semua kelas tersimpan lokal otomatis. Klik <strong>XLS</strong> atau <strong>CSV</strong> di kanan atas kapan saja.
                  </li>
                </ol>
              )}
            </div>
          </section>

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-black/8 bg-white p-4">
              <p className="text-xs font-medium text-[#525B6B]">Total Murid</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-[#0B162C] tabular-nums">
                {dashboard.summary.totalStudents}
              </p>
              <p className="mt-1 text-xs text-[#525B6B]">
                {dashboard.round.activePlayerCount} main ·{' '}
                {dashboard.round.spectatingPlayerCount} mode view
              </p>
            </div>
            <div className="rounded-2xl border border-black/8 bg-white p-4">
              <p className="text-xs font-medium text-[#525B6B]">Rata-Rata Nilai Kuis</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-[#0B162C] tabular-nums">
                {dashboard.summary.averageScore}
              </p>
              <p className="mt-1 text-xs text-[#525B6B]">Skala 0 – 100</p>
            </div>
            <div className="rounded-2xl border border-black/8 bg-white p-4">
              <p className="text-xs font-medium text-[#525B6B]">Nilai Tertinggi</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-[#0D8A5F] tabular-nums">
                {dashboard.summary.highestScore}
              </p>
              <p className="mt-1 text-xs text-[#525B6B]">
                Bank {dashboard.totalQuestions} soal Bahasa Madura
              </p>
            </div>
            <div className="rounded-2xl border border-black/8 bg-white p-4">
              <p className="text-xs font-medium text-[#525B6B]">Poin Tertinggi</p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-[#D97706] tabular-nums">
                {dashboard.students.reduce((m, s) => Math.max(m, s.gamePoints), 0)}{' '}
                <span className="text-sm font-semibold">pt</span>
              </p>
              <p className="mt-1 text-xs text-[#525B6B]">PAL +30 (Soal +7/-2) · Buah (+5/-2)</p>
            </div>
          </div>

          {/* Teacher Real-Time Settings Grid: Zaura (Sedang) vs Keenan (Sulit) & Explanation Feedback */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* 1. Penjaga Zaura (Level Sedang) & Keenan (Level Sulit) */}
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-black/10 bg-white px-5 py-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#0B162C]">
                    Pilih Penjaga Desa
                  </p>
                  <span
                    className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${
                      dashboard.settings.botDifficulty === 'hard'
                        ? 'bg-[#FEE2E2] text-[#991B1B]'
                        : 'bg-[#FEF3C7] text-[#92400E]'
                    }`}
                  >
                    {dashboard.settings.botDifficulty === 'hard' ? 'Keenan · Sulit' : 'Zaura · Sedang'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#525B6B]">
                  {dashboard.settings.botDifficulty === 'hard'
                    ? 'Penjaga Keenan (Level Sulit) — Lari cepat, jaga Pohon PAL ketat (21m), memeriksa dalam rumah, semak, bambu, dan gerobak.'
                    : 'Penjaga Zaura (Level Sedang) — Kecepatan standar menjaga Pohon PAL (14m) dan berkeliling rumah serta semak.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleSetBotDifficulty('medium')}
                  className={`flex min-h-[42px] items-center justify-center rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                    dashboard.settings.botDifficulty === 'medium'
                      ? 'border-[#0B162C] bg-[#0B162C] text-[#F2B84B]'
                      : 'border-black/12 bg-[#F8F6F1] text-[#374151] hover:border-[#0B162C]'
                  }`}
                >
                  Zaura (Level Sedang)
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => handleSetBotDifficulty('hard')}
                  className={`flex min-h-[42px] items-center justify-center rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                    dashboard.settings.botDifficulty === 'hard'
                      ? 'border-[#C83E2B] bg-[#C83E2B] text-white'
                      : 'border-black/12 bg-[#F8F6F1] text-[#374151] hover:border-[#C83E2B]'
                  }`}
                >
                  Keenan (Level Sulit)
                </button>
              </div>
            </div>

            {/* 2. Show / Hide Explanation Feedback */}
            <div className="flex flex-col justify-between gap-3 rounded-2xl border border-black/10 bg-white px-5 py-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-[#0B162C]">
                    Pembahasan Kuis 3 Soal
                  </p>
                  <p className="mt-1 text-xs text-[#525B6B]">
                    {dashboard.settings.showExplanationFeedback
                      ? 'Aktif — Murid melihat pembahasan Bahasa Madura setelah menjawab tiap soal.'
                      : 'Nonaktif — Soal otomatis lanjut setelah 1 detik.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={dashboard.settings.showExplanationFeedback}
                  disabled={busyAction}
                  onClick={handleToggleExplanationFeedback}
                  className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B162C] disabled:opacity-50 ${
                    dashboard.settings.showExplanationFeedback
                      ? 'bg-[#0D8A5F]'
                      : 'bg-[#CBD5E1]'
                  }`}
                >
                  <span className="sr-only">Tampilkan feedback penjelasan soal</span>
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                      dashboard.settings.showExplanationFeedback
                        ? 'translate-x-7'
                        : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {dashboard.round.shuffledPlayerNames.length >= 1 && (
                <div className="rounded-xl bg-[#FAF6EE] px-3 py-2 text-xs text-[#374151]">
                  <span className="font-bold text-[#0B162C]">
                    Pemain Aktif ({dashboard.round.shuffledPlayerNames.length}/50):{' '}
                  </span>
                  <span>{dashboard.round.shuffledPlayerNames.join(' · ')}</span>
                </div>
              )}
            </div>
          </div>

          {/* Navigation Tabs & Filters */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EAE5D9] p-1 sm:inline-grid">
              <button
                type="button"
                onClick={() => setActiveTab('students')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                  activeTab === 'students'
                    ? 'bg-[#0B162C] text-white'
                    : 'text-[#374151] hover:text-[#0B162C]'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Hasil Murid</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('questions')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                  activeTab === 'questions'
                    ? 'bg-[#0B162C] text-white'
                    : 'text-[#374151] hover:text-[#0B162C]'
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>Analisis Soal</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('classes')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                  activeTab === 'classes'
                    ? 'bg-[#0B162C] text-white'
                    : 'text-[#374151] hover:text-[#0B162C]'
                }`}
              >
                <span>Rekap Kelas</span>
              </button>
            </div>

            {activeTab === 'students' && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-56 sm:flex-none">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama murid..."
                    className="h-10 w-full rounded-xl border border-black/12 bg-white pr-3 pl-9 text-xs text-[#0B162C] outline-none focus:border-[#0B162C]"
                  />
                </div>
                {dynamicClasses.length > 1 && (
                  <div className="clean-scroll flex max-w-full items-center gap-1 overflow-x-auto rounded-xl bg-[#EAE5D9] p-1">
                    {dynamicClasses.map((cls) => (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => setClassFilter(cls)}
                        className={`h-8 shrink-0 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                          classFilter === cls
                            ? 'bg-white text-[#0B162C] shadow-xs'
                            : 'text-[#525B6B] hover:text-[#0B162C]'
                        }`}
                      >
                        {cls === 'ALL' ? 'Semua' : cls}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* TAB 1: Real-time Student Results */}
          {activeTab === 'students' && (
            <div className="space-y-3">
              {filteredStudents.length === 0 ? (
                <div className="rounded-2xl border border-black/8 bg-white px-6 py-14 text-center">
                  <p className="font-display text-base font-semibold text-[#0B162C]">
                    Belum ada data murid yang sesuai
                  </p>
                  <p className="mt-1 text-sm text-[#525B6B]">
                    Saat murid mulai mengerjakan soal masuk lobi dan bermain petak umpet di ponsel masing-masing, semua poin akan tampil langsung di sini.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-black/8 overflow-hidden rounded-2xl border border-black/10 bg-white">
                  {filteredStudents.map((student: TeacherStudentRecord) => {
                    const isExpanded = expandedId === student.sessionId;
                    return (
                      <div key={student.sessionId} className="p-4 sm:px-5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                              <h3 className="text-sm font-bold text-[#0B162C] sm:text-base">
                                {student.studentName}
                              </h3>
                              <span className="text-xs font-semibold text-[#525B6B]">
                                Kelas {student.className}
                              </span>
                              <span aria-hidden="true" className="text-[#9CA3AF]">
                                ·
                              </span>
                              <span
                                className={`text-xs font-semibold ${
                                  student.status === 'finished'
                                    ? 'text-[#0D8A5F]'
                                    : 'text-[#B45309]'
                                }`}
                              >
                                {student.status === 'finished'
                                  ? 'Selesai'
                                  : 'Sedang Aktif'}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#525B6B] tabular-nums">
                              <span className="font-semibold text-[#059669]">
                                PAL {student.palCount}x
                              </span>
                              <span className="font-semibold text-[#C83E2B]">
                                Buah Kena {student.foundCount}x
                              </span>
                              <span>
                                Soal Benar {student.correctCount}/{student.answeredCount}
                              </span>
                              <span>Nilai {student.score}</span>
                              <span>Durasi {formatDuration(student.elapsedSeconds)}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="text-right">
                              <span className="block text-[11px] font-medium text-[#525B6B]">
                                Total Poin
                              </span>
                              <span className="font-mono text-xl font-bold text-[#0B162C] tabular-nums">
                                {student.gamePoints}
                                <span className="ml-0.5 text-xs font-semibold text-[#D97706]">
                                  pt
                                </span>
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedId(isExpanded ? null : student.sessionId)
                              }
                              aria-label="Lihat rincian jawaban"
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 text-[#374151] transition-colors hover:bg-[#F3F0E8]"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => handleDeleteStudent(student.sessionId)}
                              aria-label={`Hapus data ${student.studentName}`}
                              className="flex h-10 w-10 items-center justify-center rounded-xl border border-black/10 text-[#6B7280] transition-colors hover:border-[#C83E2B]/30 hover:bg-[#FDF1EF] hover:text-[#C83E2B]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {/* Expandable per-question answer log */}
                        {isExpanded && (
                          <div className="mt-4 border-t border-black/8 pt-3.5">
                            {student.answers.length === 0 ? (
                              <p className="text-xs text-[#525B6B]">
                                Murid belum menyelesaikan soal gerbang masuk lobi.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                                {student.answers.map((ans, idx) => (
                                  <div
                                    key={`${student.sessionId}-${ans.questionId}-${idx}`}
                                    className="rounded-xl bg-[#F8F6F1] p-3 text-xs"
                                  >
                                    <div className="flex items-start gap-2">
                                      {ans.isCorrect ? (
                                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D8A5F]" />
                                      ) : (
                                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C83E2B]" />
                                      )}
                                      <div className="min-w-0 flex-1">
                                        <p className="font-semibold text-[#0B162C]">
                                          {idx + 1}. {ans.topic}
                                        </p>
                                        <p className="mt-0.5 line-clamp-2 text-[#374151]">
                                          {ans.prompt}
                                        </p>
                                        <p className="mt-1 text-[#525B6B]">
                                          Jawaban murid:{' '}
                                          <strong
                                            className={
                                              ans.isCorrect
                                                ? 'text-[#0D8A5F]'
                                                : 'text-[#C83E2B]'
                                            }
                                          >
                                            {ans.selectedText}
                                          </strong>
                                        </p>
                                        {!ans.isCorrect && (
                                          <p className="text-[#0D8A5F]">
                                            Kunci: <strong>{ans.correctText}</strong>
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Controlled Reset All Footer */}
              {dashboard.students.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/8 bg-white px-5 py-4">
                  <p className="text-xs text-[#525B6B]">
                    Ingin memulai sesi permainan kelas baru dari awal?
                  </p>
                  {!confirmReset ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="min-h-[40px] rounded-xl border border-[#C83E2B]/30 px-3.5 text-xs font-semibold text-[#C83E2B] transition-colors hover:bg-[#FDF1EF]"
                    >
                      Hapus Semua Data Sesi
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="min-h-[40px] rounded-xl border border-black/12 px-3.5 text-xs font-semibold text-[#374151]"
                      >
                        Batal
                      </button>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={handleResetAll}
                        className="min-h-[40px] rounded-xl bg-[#C83E2B] px-3.5 text-xs font-semibold text-white hover:bg-[#A9301F]"
                      >
                        Konfirmasi Hapus Semua
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Per-Question Mastery Analytics */}
          {activeTab === 'questions' && (
            <div className="divide-y divide-black/8 overflow-hidden rounded-2xl border border-black/10 bg-white">
              {dashboard.questionAnalytics.map((item) => (
                <div key={item.questionId} className="p-4 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-[#525B6B]">
                        Soal {item.order} · {item.topic} ·{' '}
                        <span className={DIFFICULTY_CONFIG[item.difficulty].textClass}>
                          {DIFFICULTY_CONFIG[item.difficulty].badgeName} (+
                          {DIFFICULTY_CONFIG[item.difficulty].points} pt)
                        </span>
                      </p>
                      <p className="mt-1 text-sm font-medium text-[#0B162C]">
                        {item.prompt}
                      </p>
                      <p className="mt-1 text-xs text-[#0D8A5F]">
                        Kunci jawaban: <strong>{item.correctText}</strong>
                      </p>
                    </div>
                    <div className="shrink-0 text-right font-mono tabular-nums">
                      <p className="text-base font-bold text-[#0B162C]">
                        {item.totalAttempts > 0 ? `${item.accuracyPercent}%` : '—'}
                      </p>
                      <p className="text-[11px] text-[#525B6B]">
                        {item.correctAttempts}/{item.totalAttempts} benar
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#EFECE3]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        item.accuracyPercent >= 70
                          ? 'bg-[#0D8A5F]'
                          : item.accuracyPercent >= 45
                            ? 'bg-[#E6A63A]'
                            : 'bg-[#C83E2B]'
                      }`}
                      style={{
                        width: `${item.totalAttempts > 0 ? item.accuracyPercent : 0}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: Dynamic Class Summary */}
          {activeTab === 'classes' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {dashboard.classSummaries.length === 0 ? (
                <div className="col-span-full rounded-2xl border border-black/8 bg-white px-6 py-12 text-center text-sm text-[#525B6B]">
                  Belum ada rekap kelas. Data muncul otomatis saat murid bergabung.
                </div>
              ) : (
                dashboard.classSummaries.map((cls) => (
                  <div
                    key={cls.className}
                    className="rounded-2xl border border-black/10 bg-white p-5"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-lg font-bold text-[#0B162C]">
                        Kelas {cls.className}
                      </h3>
                      <span className="font-mono text-xs font-semibold text-[#525B6B] tabular-nums">
                        {cls.totalStudents} murid
                      </span>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-black/8 pt-4">
                      <div>
                        <p className="text-xs text-[#525B6B]">Rata-Rata Nilai</p>
                        <p className="mt-0.5 font-mono text-2xl font-bold text-[#0B162C] tabular-nums">
                          {cls.averageScore}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-[#525B6B]">Tertinggi</p>
                        <p className="mt-0.5 font-mono text-2xl font-bold text-[#0D8A5F] tabular-nums">
                          {cls.highestScore}
                        </p>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-[#525B6B]">
                      {cls.finishedStudents} selesai · {cls.activeStudents} sedang aktif
                    </p>
                    {cls.topStudentName && (
                      <p className="mt-2 truncate border-t border-black/8 pt-2.5 text-xs text-[#374151]">
                        Peringkat 1:{' '}
                        <strong className="text-[#0B162C]">{cls.topStudentName}</strong>
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
