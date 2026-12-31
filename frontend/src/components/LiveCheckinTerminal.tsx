import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  Clock,
  Building2,
  BookOpen,
  Calendar,
  GraduationCap,
  AlertCircle,
  Users,
  X,
  CreditCard,
  Smile,
  ChevronDown,
  Keyboard,
  Search,
  Briefcase,
} from 'lucide-react';
import { ScanEvent } from '../types';
import { VisitorType } from '../utils/decoder';

const EXTERNAL_VISITOR_OPTIONS = [
  { code: '0001', label: 'นักเรียน' },
  { code: '0002', label: 'นักศึกษาสถาบันอื่น' },
  { code: '0003', label: 'อาจารย์ / ครู' },
  { code: '0004', label: 'บุคลากรหน่วยงานภาครัฐ' },
  { code: '0005', label: 'บุคลากรภาคเอกชน' },
  { code: '0006', label: 'ประชาชนทั่วไป' },
] as const;

interface Props {
  latestScan: ScanEvent | null;
  todayUniqueStudents: number;
  topYearLevel?: string;
  topFaculty?: string;
  onScan: (code: string, visitorType?: VisitorType) => Promise<boolean>;
  isSubmitting?: boolean;
  showPass: boolean;
  onDismissPass: () => void;
}

const PASS_DISPLAY_MS = 5000;
const SCAN_BUFFER_TIMEOUT_MS = 1500;

export const LiveCheckinTerminal: React.FC<Props> = ({
  latestScan,
  todayUniqueStudents,
  topYearLevel = '-',
  topFaculty = '-',
  onScan,
  isSubmitting = false,
  showPass,
  onDismissPass,
}) => {
  const [barcodeInput, setBarcodeInput] = useState<string>('');
  const [showManualInput, setShowManualInput] = useState<boolean>(false);
  const [visitorMode, setVisitorMode] = useState<'STUDENT' | 'STAFF' | 'EXTERNAL'>('STUDENT');
  const [feedback, setFeedback] = useState<{
    type: 'error' | null;
    message: string;
    code?: string;
    at?: number;
  }>({ type: null, message: '' });

  const inputRef = useRef<HTMLInputElement>(null);
  const scanBufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);

  const isValidScan =
    latestScan &&
    latestScan.status !== 'INVALID' &&
    latestScan.status !== 'REJECTED';

  const isShowingPass = Boolean(showPass && isValidScan && latestScan);

  const submitBarcode = useCallback(
    async (
      rawCode: string,
      clearManualInput = false,
      visitorType: VisitorType = 'AUTO'
    ) => {
      const clean = rawCode.trim();
      const isExternalQuickCode = /^(000[1-6]|00005)$/.test(clean);
      const isStaffMode = visitorType === 'STAFF';

      if (
        isSubmitting ||
        (!isStaffMode && !isExternalQuickCode && clean.length !== 10) ||
        (isStaffMode && clean.length < 3)
      ) {
        onDismissPass();
        setFeedback({
          type: 'error',
          message: isStaffMode
            ? 'กรุณากรอกรหัสสมาชิกห้องสมุด (อย่างน้อย 3 ตัวอักษร/ตัวเลข)'
            : 'กรุณาสแกนหรือกรอกรหัสนักศึกษา 10 หลัก (หรือรหัสบุคคลภายนอก 0001-0006)',
          at: Date.now(),
        });
        return;
      }

      setFeedback({ type: null, message: '' });
      const success = await onScan(clean, visitorType);

      if (success) {
        if (clearManualInput) {
          setBarcodeInput('');
          inputRef.current?.blur();
          setShowManualInput(false);
        }
      } else {
        onDismissPass();
        setFeedback({
          type: 'error',
          message: isStaffMode
            ? 'รหัสสมาชิกห้องสมุดไม่ถูกต้อง (ใช้ได้เฉพาะตัวอักษร/ตัวเลข 3-20 หลัก)'
            : 'รหัสนักศึกษาไม่ถูกต้อง หรือไม่พบข้อมูล',
          code: clean,
          at: Date.now(),
        });
        if (clearManualInput) {
          setBarcodeInput('');
        }
      }
    },
    [isSubmitting, onScan, onDismissPass]
  );

  // Auto-return from In-Place Pass to Ready Hero after 5s (resets on consecutive scans)
  useEffect(() => {
    if (!isShowingPass || !latestScan) return;
    const timer = setTimeout(() => {
      onDismissPass();
    }, PASS_DISPLAY_MS);
    return () => clearTimeout(timer);
  }, [isShowingPass, latestScan?.student_code, latestScan?.access_time, onDismissPass]);

  // Global HID barcode scanner listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isShowingPass) onDismissPass();
        if (feedback.type) setFeedback({ type: null, message: '' });
        return;
      }

      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const now = Date.now();
      if (now - lastKeyTimeRef.current > SCAN_BUFFER_TIMEOUT_MS) {
        scanBufferRef.current = '';
      }
      lastKeyTimeRef.current = now;

      if (/^\d$/.test(e.key)) {
        if (scanBufferRef.current.length < 10) {
          scanBufferRef.current += e.key;
        }
      } else if (e.key === 'Backspace') {
        scanBufferRef.current = scanBufferRef.current.slice(0, -1);
      } else if (e.key === 'Enter' && scanBufferRef.current.length > 0) {
        e.preventDefault();
        const captured = scanBufferRef.current;
        scanBufferRef.current = '';
        void submitBarcode(captured, false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isShowingPass, onDismissPass, submitBarcode, feedback.type]);

  // Auto-focus manual input when expanded by user
  useEffect(() => {
    if (showManualInput) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [showManualInput]);

  // Auto-clear error banner after 4.5s
  useEffect(() => {
    if (!feedback.type) return;
    const timer = setTimeout(() => {
      setFeedback({ type: null, message: '' });
    }, 4500);
    return () => clearTimeout(timer);
  }, [feedback]);

  const formattedTime = latestScan?.access_time
    ? new Date(latestScan.access_time).toLocaleTimeString('th-TH', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  return (
    <section className="relative w-full flex-1 flex flex-col justify-between overflow-hidden bg-white">
      {/* ========================================================================= */}
      {/* LAYER 1: FORMAL BRIGHT LIBRARY BACKGROUND + ATMOSPHERIC WASH              */}
      {/* ========================================================================= */}
      <img
        src="/images/library-hero-bg.jpg"
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
      />
      {/* Bright luminous center wash so text stays sharp while preserving left bookshelves & right windows */}
      <div
        className="absolute inset-0 bg-gradient-to-r from-white/30 via-white/75 to-white/25 pointer-events-none"
        aria-hidden="true"
      />

      {/* Soft Flowing Blue Corner Waves matching reference footer horizon */}
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
        className="absolute bottom-0 inset-x-0 w-full h-24 sm:h-32 pointer-events-none select-none z-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="waveLeft" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#bfdbfe" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#eff6ff" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="waveRight" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#93c5fd" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.75" />
          </linearGradient>
        </defs>
        {/* Soft left wave */}
        <path
          d="M0,70 C190,45 360,130 620,145 L0,160 Z"
          fill="url(#waveLeft)"
        />
        {/* Soft right layered waves */}
        <path
          d="M880,145 C1120,120 1240,35 1440,55 L1440,160 L880,160 Z"
          fill="#dbeafe"
          fillOpacity="0.65"
        />
        <path
          d="M1020,160 C1190,135 1310,75 1440,92 L1440,160 Z"
          fill="url(#waveRight)"
        />
      </svg>

      {/* ========================================================================= */}
      {/* CORNER STATS WIDGET (Top-Right on Desktop, Clean Strip on Mobile)         */}
      {/* ========================================================================= */}
      <div className="relative z-20 lg:absolute lg:top-5 lg:right-8 px-4 pt-3 lg:p-0 flex justify-center lg:justify-end">
        <div className="inline-flex flex-wrap items-center justify-center gap-x-5 gap-y-2.5 px-5 py-3.5 rounded-2xl bg-white/90 backdrop-blur-md border border-white shadow-[0_12px_32px_-8px_rgba(30,58,138,0.14)] text-sm">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#1a6cf6] flex items-center justify-center shrink-0">
              <Users className="w-[18px] h-[18px]" />
            </div>
            <div className="leading-tight">
              <span className="text-xs text-slate-500 block">ผู้เข้าใช้วันนี้</span>
              <span className="text-sm sm:text-base font-bold text-[#0f2557] tabular-nums">
                {todayUniqueStudents} คน
              </span>
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-slate-200/80" />

          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <GraduationCap className="w-[18px] h-[18px]" />
            </div>
            <div className="leading-tight">
              <span className="text-xs text-slate-500 block">ชั้นปีมากสุด</span>
              <span className="text-sm sm:text-base font-bold text-slate-800">
                {topYearLevel || '-'}
              </span>
            </div>
          </div>

          <div className="hidden sm:block h-8 w-px bg-slate-200/80" />

          <div className="flex items-center gap-2.5 max-w-[240px]">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Building2 className="w-[18px] h-[18px]" />
            </div>
            <div className="min-w-0 leading-tight">
              <span className="text-xs text-slate-500 block">คณะมากสุด</span>
              <span
                className="text-sm sm:text-base font-bold text-slate-800 block truncate"
                title={topFaculty || '-'}
              >
                {topFaculty || '-'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* LAYER 2: MAIN HERO STAGE — Persistent Left Scan Prompt + Right Live Pass  */}
      {/* ========================================================================= */}
      <div className="relative z-10 flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 flex items-center py-6 sm:py-12">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-10 lg:gap-6 items-center">
          {/* LEFT HERO (ALWAYS VISIBLE): Pill Tag + "กรุณาสแกนบัตร" + Subtitle + 3 Feature Items */}
          <div
            className={`lg:col-span-6 text-center lg:text-left lg:pl-6 xl:pl-12 ${
              isShowingPass ? 'order-2 lg:order-1' : ''
            }`}
          >
            {/* Status Pills Row */}
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 sm:px-4 sm:py-2 rounded-full bg-[#e8f1ff]/95 border border-[#d4e5ff] text-[#1e3a6d] text-xs sm:text-sm font-medium shadow-2xs">
                <CreditCard className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#1a6cf6] shrink-0" />
                <span>
                  {isSubmitting
                    ? 'กำลังตรวจสอบข้อมูลนักศึกษา...'
                    : 'สแกนบัตรนักศึกษาห้องสมุด'}
                </span>
                {isSubmitting && (
                  <span className="w-2 h-2 rounded-full bg-blue-600 animate-ping" />
                )}
              </div>

              {isShowingPass && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50/95 border border-emerald-200/90 text-emerald-700 text-xs sm:text-sm font-semibold shadow-2xs animate-fadeIn">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>พร้อมสแกนคนถัดไปได้ทันที</span>
                </div>
              )}
            </div>

            {/* Bold Two-Tone Hero Headline matching reference exact Navy + Royal Blue */}
            <div className="mt-4 sm:mt-5 flex justify-center lg:justify-start">
              <div className="relative inline-block">
                <h2 className="text-[2.35rem] sm:text-6xl xl:text-[4.5rem] font-bold tracking-tight leading-[1.1] text-[#0f2557]">
                  กรุณา<span className="text-[#1a6cf6]">สแกนบัตร</span>
                </h2>
                {/* 3 vibrant blue accent rays matching reference */}
                <svg
                  viewBox="0 0 40 40"
                  className="hidden sm:block w-9 h-9 text-[#2575fc] absolute -top-4 -right-10"
                  aria-hidden="true"
                >
                  <line
                    x1="6"
                    y1="15"
                    x2="13"
                    y2="4"
                    stroke="currentColor"
                    strokeWidth="3.8"
                    strokeLinecap="round"
                  />
                  <line
                    x1="13"
                    y1="23"
                    x2="28"
                    y2="13"
                    stroke="currentColor"
                    strokeWidth="3.8"
                    strokeLinecap="round"
                  />
                  <line
                    x1="15"
                    y1="32"
                    x2="30"
                    y2="29"
                    stroke="currentColor"
                    strokeWidth="3.8"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
            </div>

            {/* Subtitle — sleek regular weight like reference */}
            <p className="text-base sm:text-2xl lg:text-[1.7rem] text-slate-600 font-normal mt-2.5 sm:mt-3.5 leading-snug">
              เพื่อเข้าสู่ระบบและใช้งานห้องสมุด
            </p>

            {/* 3 Bare-Icon Feature Items — Clean 3-Col Grid on Mobile, Horizontal Row on Desktop */}
            <div className="mt-6 sm:mt-9 grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-center lg:justify-start sm:gap-7">
              <div className="flex flex-col sm:flex-row items-center gap-1.5 sm:gap-3 text-center sm:text-left">
                <BookOpen className="w-6 h-6 sm:w-7 sm:h-7 text-[#1a6cf6] fill-[#1a6cf6]/15 stroke-[2] shrink-0" />
                <div className="leading-tight">
                  <span className="text-xs sm:text-sm font-medium text-slate-700 block">
                    บันทึกเวลา
                  </span>
                  <span className="text-[11px] sm:text-sm font-normal text-slate-600">
                    ได้ง่ายขึ้น
                  </span>
                </div>
              </div>

              <div className="hidden sm:block h-8 w-px bg-slate-300/75" />

              <div className="flex flex-col sm:flex-row items-center gap-1.5 sm:gap-3 text-center sm:text-left">
                <Clock className="w-6 h-6 sm:w-7 sm:h-7 text-[#1a6cf6] stroke-[1.9] shrink-0" />
                <div className="leading-tight">
                  <span className="text-xs sm:text-sm font-medium text-slate-700 block">
                    ตรวจสอบข้อมูล
                  </span>
                  <span className="text-[11px] sm:text-sm font-normal text-slate-600">
                    ได้ทันที
                  </span>
                </div>
              </div>

              <div className="hidden sm:block h-8 w-px bg-slate-300/75" />

              <div className="flex flex-col sm:flex-row items-center gap-1.5 sm:gap-2.5 text-center sm:text-left">
                <Smile className="w-6 h-6 sm:w-7 sm:h-7 text-[#1a6cf6] stroke-[1.9] shrink-0" />
                <span className="text-xs sm:text-sm font-medium text-slate-700 leading-tight">
                  ใช้บริการได้ทุกคน
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT HERO: Morphs smoothly between Idle 3D Card/Scanner AND Live Check-in Pass */}
          <div
            className={`lg:col-span-6 flex items-center justify-center relative py-2 sm:py-4 lg:min-h-[420px] ${
              isShowingPass ? 'order-1 lg:order-2 lg:pt-14' : 'lg:pt-10'
            }`}
          >
            {isShowingPass && latestScan ? (
              /* RIGHT LIVE PASS CARD — Smoothly morphs from tilted Library Card with matching styling */
              <div
                key={`${latestScan.student_code}-${latestScan.access_time}`}
                className="w-full max-w-[460px] mx-auto bg-white/95 backdrop-blur-xl rounded-2xl border-2 border-white shadow-[0_26px_55px_-14px_rgba(26,108,246,0.28)] ring-1 ring-blue-200/60 overflow-hidden animate-card-morph"
              >
                {/* Royal-Blue Gradient Header matching LIBRARY CARD */}
                <div className="bg-gradient-to-r from-[#1d5ce5] via-[#2674f7] to-[#4f9aff] px-5 py-3.5 flex items-center justify-between gap-2.5 text-white">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-300" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-sm sm:text-base font-semibold tracking-tight text-white block leading-tight">
                        บันทึกเวลาเข้าใช้สำเร็จ
                      </span>
                      {formattedTime && (
                        <span className="text-[11px] sm:text-xs text-blue-100 font-normal inline-flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3 shrink-0 text-blue-100" />
                          เวลา {formattedTime} น.
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onDismissPass}
                    className="p-1.5 rounded-xl text-white/80 hover:text-white hover:bg-white/15 transition-colors cursor-pointer shrink-0"
                    title="กลับสู่ภาพแท่นสแกน"
                    aria-label="กลับสู่ภาพแท่นสแกน"
                  >
                    <X className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                </div>

                {/* Student Identity & Academic Info — Matches Card Face Aesthetic */}
                <div className="p-5 sm:p-6 space-y-4 bg-gradient-to-br from-white via-[#f8fbff] to-[#eef5ff]">
                  <div className="flex items-center gap-4 pb-3.5 border-b border-blue-100/80">
                    {latestScan.study_year === 'บุคลากร' ? (
                      <div className="w-14 h-14 rounded-2xl bg-emerald-100/90 text-emerald-700 flex items-center justify-center shrink-0">
                        <Briefcase className="w-7 h-7" />
                      </div>
                    ) : latestScan.study_year === 'บุคคลภายนอก' ? (
                      <div className="w-14 h-14 rounded-2xl bg-amber-100/90 text-amber-700 flex items-center justify-center shrink-0">
                        <Users className="w-7 h-7" />
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-[#dcebff] text-[#2563eb] flex items-center justify-center shrink-0">
                        <GraduationCap className="w-7 h-7" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-blue-600/80 uppercase tracking-wider block">
                        {latestScan.study_year === 'บุคลากร'
                          ? 'รหัสสมาชิกห้องสมุด (บุคลากร)'
                          : latestScan.study_year === 'บุคคลภายนอก'
                            ? 'รหัสบุคคลภายนอก'
                            : 'รหัสนักศึกษา'}
                      </span>
                      <div className="flex flex-wrap items-center gap-2.5 mt-0.5">
                        <h3 className="text-2xl sm:text-3xl font-bold text-[#0f2557] tracking-tight tabular-nums leading-none">
                          {latestScan.student_code}
                        </h3>
                        {latestScan.study_year === 'บุคลากร' ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-semibold bg-emerald-600 text-white shadow-xs whitespace-nowrap">
                            <Briefcase className="w-3.5 h-3.5" />
                            บุคลากร
                          </span>
                        ) : latestScan.study_year === 'บุคคลภายนอก' ? (
                          <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-semibold bg-amber-600 text-white shadow-xs whitespace-nowrap">
                            <Users className="w-3.5 h-3.5" />
                            บุคคลภายนอก
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-semibold bg-[#1a6cf6] text-white shadow-xs whitespace-nowrap">
                            <GraduationCap className="w-3.5 h-3.5" />
                            {latestScan.study_year && latestScan.study_year !== '-'
                              ? `นักศึกษา • ${latestScan.study_year}`
                              : 'นักศึกษา'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 4 Compact Frosted Info Tiles */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-3 sm:p-3.5 rounded-xl bg-white/90 border border-blue-100/80 shadow-2xs flex items-start gap-2.5">
                      <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600 shrink-0 mt-0.5">
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] font-medium text-slate-500 block">คณะ</span>
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5 break-words leading-snug">
                          {latestScan.faculty || '-'}
                        </p>
                      </div>
                    </div>

                    <div className="p-3 sm:p-3.5 rounded-xl bg-white/90 border border-blue-100/80 shadow-2xs flex items-start gap-2.5">
                      <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600 shrink-0 mt-0.5">
                        <BookOpen className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] font-medium text-slate-500 block">สาขาวิชา</span>
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5 break-words leading-snug">
                          {latestScan.department || '-'}
                        </p>
                      </div>
                    </div>

                    <div className="p-3 sm:p-3.5 rounded-xl bg-white/90 border border-blue-100/80 shadow-2xs flex items-start gap-2.5">
                      <div className="p-1.5 rounded-lg bg-sky-50 text-sky-600 shrink-0 mt-0.5">
                        <Calendar className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] font-medium text-slate-500 block">
                          ปีการศึกษาที่เข้า
                        </span>
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5 tabular-nums">
                          {latestScan.entry_year && latestScan.entry_year !== '-'
                            ? `พ.ศ. ${latestScan.entry_year}`
                            : '-'}
                        </p>
                      </div>
                    </div>

                    <div className="p-3 sm:p-3.5 rounded-xl bg-white/90 border border-blue-100/80 shadow-2xs flex items-start gap-2.5">
                      <div className="p-1.5 rounded-lg bg-blue-50 text-blue-600 shrink-0 mt-0.5">
                        <GraduationCap className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] font-medium text-slate-500 block">
                          รูปแบบหลักสูตร
                        </span>
                        <p className="text-xs sm:text-sm font-semibold text-blue-700 mt-0.5 leading-snug">
                          {latestScan.degree_level || '-'}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              /* IDLE 3D TILTED LIBRARY CARD + GLOWING SCANNER PAD (Larger & Proportional to Live Pass) */
              <div className="relative w-full max-w-[350px] sm:max-w-[500px] flex flex-col items-center animate-fadeIn">
                {/* Soft subtle upward light arcs behind card & pad */}
                <svg
                  viewBox="0 0 420 260"
                  className="absolute inset-0 w-full h-full pointer-events-none opacity-65"
                  aria-hidden="true"
                >
                  <path
                    d="M35,235 Q120,165 215,175"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                  <path
                    d="M270,190 Q355,180 400,225"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>

                {/* Floating Tilted Student Library Card — Larger scale to match Live Pass Card */}
                <div className="relative z-20 mb-2 sm:mb-4 animate-card-float">
                  <div className="w-[270px] sm:w-[395px] rounded-2xl bg-white/95 backdrop-blur-md border-2 border-white shadow-[0_26px_50px_-14px_rgba(26,108,246,0.28)] ring-1 ring-blue-200/60 overflow-hidden">
                    {/* Royal Blue Card Header with SSKRU Logo & "บัตรนักศึกษา" */}
                    <div className="bg-gradient-to-r from-[#1d5ce5] via-[#2674f7] to-[#4f9aff] px-4 py-2.5 sm:px-5 sm:py-3 flex items-center justify-between gap-2.5 text-white">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white/95 p-0.5 shadow-2xs flex items-center justify-center shrink-0">
                          <img
                            src="/images/sskru-logo.png"
                            alt="ตรามหาวิทยาลัยราชภัฏศรีสะเกษ"
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <span className="text-sm sm:text-base font-semibold tracking-wide">
                          บัตรนักศึกษา
                        </span>
                      </div>
                      <span className="text-[10px] sm:text-xs font-medium text-blue-100 shrink-0">
                        มรภ.ศรีสะเกษ
                      </span>
                    </div>

                    {/* Black Magnetic Stripe (Indicates Back of Student ID Card) */}
                    <div className="w-full h-6 sm:h-8 bg-slate-900" aria-hidden="true" />

                    {/* Card Body: Solid Blue Avatar + Sleek Info Bars + Crisp Barcode */}
                    <div className="p-4 sm:p-6 space-y-3.5 sm:space-y-4 bg-gradient-to-br from-white via-[#f8fbff] to-[#eef5ff]">
                      <div className="flex items-center gap-3.5 sm:gap-5">
                        {/* Rounded Ice-Blue Avatar Box with Solid Blue Silhouette */}
                        <div className="w-13 h-13 sm:w-[5.25rem] sm:h-[5.25rem] rounded-xl sm:rounded-2xl bg-[#dcebff] flex items-center justify-center shrink-0">
                          <svg viewBox="0 0 64 64" className="w-10 h-10 sm:w-14 sm:h-14 text-[#2563eb]" aria-hidden="true">
                            <circle cx="32" cy="23" r="10.5" fill="currentColor" />
                            <path
                              d="M14,53 C14,41 22,36 32,36 C42,36 50,41 50,53 Z"
                              fill="currentColor"
                            />
                          </svg>
                        </div>

                        {/* Clean Info Bars matching reference card */}
                        <div className="flex-1 space-y-2.5 sm:space-y-3">
                          <div className="h-2.5 sm:h-3.5 w-full rounded-full bg-slate-300/80" />
                          <div className="h-2.5 sm:h-3.5 w-5/6 rounded-full bg-slate-300/65" />
                          <div className="h-2.5 sm:h-3.5 w-3/5 rounded-full bg-slate-200/90" />
                        </div>
                      </div>

                      {/* Subtle Barcode Strip at Bottom of Card */}
                      <div className="pt-2 border-t border-blue-100/70 flex items-center justify-between gap-2 sm:gap-3">
                        <svg
                          viewBox="0 0 220 26"
                          className="flex-1 h-4 sm:h-5 text-slate-700/90"
                          aria-hidden="true"
                        >
                          <g fill="currentColor">
                            <rect x="4" y="1" width="3" height="24" />
                            <rect x="10" y="1" width="1.5" height="24" />
                            <rect x="15" y="1" width="4" height="24" />
                            <rect x="22" y="1" width="2" height="24" />
                            <rect x="28" y="1" width="1.5" height="24" />
                            <rect x="33" y="1" width="3.5" height="24" />
                            <rect x="40" y="1" width="2" height="24" />
                            <rect x="45" y="1" width="4" height="24" />
                            <rect x="52" y="1" width="1.5" height="24" />
                            <rect x="57" y="1" width="3" height="24" />
                            <rect x="64" y="1" width="4" height="24" />
                            <rect x="71" y="1" width="1.5" height="24" />
                            <rect x="76" y="1" width="3" height="24" />
                            <rect x="83" y="1" width="2" height="24" />
                            <rect x="89" y="1" width="4" height="24" />
                            <rect x="96" y="1" width="1.5" height="24" />
                            <rect x="101" y="1" width="3.5" height="24" />
                            <rect x="108" y="1" width="2" height="24" />
                            <rect x="114" y="1" width="1.5" height="24" />
                            <rect x="119" y="1" width="4" height="24" />
                            <rect x="126" y="1" width="2.5" height="24" />
                            <rect x="132" y="1" width="4" height="24" />
                            <rect x="139" y="1" width="1.5" height="24" />
                            <rect x="144" y="1" width="3" height="24" />
                            <rect x="151" y="1" width="2" height="24" />
                            <rect x="157" y="1" width="3.5" height="24" />
                            <rect x="164" y="1" width="1.5" height="24" />
                            <rect x="169" y="1" width="4" height="24" />
                            <rect x="176" y="1" width="2" height="24" />
                            <rect x="182" y="1" width="3" height="24" />
                            <rect x="188" y="1" width="1.5" height="24" />
                            <rect x="193" y="1" width="4" height="24" />
                            <rect x="200" y="1" width="2" height="24" />
                            <rect x="206" y="1" width="3" height="24" />
                          </g>
                        </svg>
                        <span className="text-[9px] sm:text-[10px] font-mono font-semibold text-blue-600/75 tracking-wider">
                          SSKRU
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Blue accent ticks off upper-right corner of card */}
                  <svg
                    viewBox="0 0 30 30"
                    className="w-5 h-5 sm:w-7 sm:h-7 text-[#2575fc] absolute -top-2 -right-5 sm:-right-8"
                    aria-hidden="true"
                  >
                    <line
                      x1="4"
                      y1="11"
                      x2="12"
                      y2="3"
                      stroke="currentColor"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                    <line
                      x1="9"
                      y1="20"
                      x2="23"
                      y2="13"
                      stroke="currentColor"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>

                {/* Isometric 3D Glowing Optical Scanner Pad on Soft Frosted Desk Surface */}
                <div className="relative z-10 w-full flex flex-col items-center">
                  {/* Soft seamless white desk bloom behind scanner — bounded to viewport on mobile */}
                  <div
                    className="absolute -bottom-3 sm:-bottom-4 w-[310px] sm:w-[470px] h-20 sm:h-28 rounded-[50%] bg-white/85 blur-[2px] shadow-[0_20px_60px_rgba(37,99,235,0.16)] pointer-events-none"
                    aria-hidden="true"
                  />

                  <svg
                    viewBox="0 0 380 175"
                    className="relative z-10 w-[265px] sm:w-[375px] overflow-visible"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="padSideGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#dbeafe" />
                        <stop offset="35%" stopColor="#f1f5f9" />
                        <stop offset="70%" stopColor="#e2e8f0" />
                        <stop offset="100%" stopColor="#cbd5e1" />
                      </linearGradient>
                      <linearGradient id="padTopShell" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#ffffff" />
                        <stop offset="100%" stopColor="#e0ecff" />
                      </linearGradient>
                      <radialGradient id="glassSurface" cx="50%" cy="46%" r="58%">
                        <stop offset="0%" stopColor="#1d6cf5" />
                        <stop offset="55%" stopColor="#103478" />
                        <stop offset="100%" stopColor="#091a42" />
                      </radialGradient>
                      <filter id="neonCyanGlow" x="-30%" y="-30%" width="160%" height="160%">
                        <feGaussianBlur stdDeviation="3.5" result="blur" />
                        <feMerge>
                          <feMergeNode in="blur" />
                          <feMergeNode in="SourceGraphic" />
                        </feMerge>
                      </filter>
                      <filter id="padDropShadow" x="-20%" y="-20%" width="140%" height="150%">
                        <feDropShadow
                          dx="0"
                          dy="14"
                          stdDeviation="12"
                          floodColor="#1e3a8a"
                          floodOpacity="0.22"
                        />
                      </filter>
                    </defs>

                    {/* Thick 3D Rounded-Bevel Scanner Body (Base Elevation) */}
                    <path
                      d="M36,80 L36,105 Q36,115 50,122 L152,158 Q174,166 196,158 L328,112 Q344,106 344,96 L344,74 L36,80 Z"
                      fill="url(#padSideGrad)"
                      filter="url(#padDropShadow)"
                    />

                    {/* Top White Beveled Shell */}
                    <path
                      d="M42,74 L172,22 Q190,15 208,22 L338,70 Q352,76 338,84 L196,136 Q174,144 152,136 L42,88 Q28,81 42,74 Z"
                      fill="url(#padTopShell)"
                      stroke="#bae6fd"
                      strokeWidth="2.5"
                    />

                    {/* Glowing Cyan Corner LED Light Strips matching reference hardware */}
                    <path
                      d="M40,86 L74,101"
                      fill="none"
                      stroke="#7dd3fc"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      filter="url(#neonCyanGlow)"
                    />
                    <path
                      d="M148,135 Q174,145 202,134"
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth="5"
                      strokeLinecap="round"
                      filter="url(#neonCyanGlow)"
                    />
                    <path
                      d="M306,96 L340,83"
                      fill="none"
                      stroke="#7dd3fc"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      filter="url(#neonCyanGlow)"
                    />

                    {/* Dark Navy Recessed Optical Glass Reader Window */}
                    <path
                      d="M72,76 L176,34 Q190,28 204,34 L306,72 Q316,76 306,81 L194,122 Q176,128 158,121 L72,83 Q62,79 72,76 Z"
                      fill="url(#glassSurface)"
                      stroke="#60a5fa"
                      strokeWidth="1.8"
                    />

                    {/* Top-inner Cyan Glass Bloom */}
                    <ellipse
                      cx="190"
                      cy="45"
                      rx="42"
                      ry="9"
                      fill="#60a5fa"
                      opacity="0.35"
                    />

                    {/* Glowing Cyan Center Scan Signal ((o)) */}
                    <g
                      transform="translate(189, 77) scale(1.22, 0.6)"
                      stroke="#a5f3fc"
                      fill="none"
                      strokeLinecap="round"
                      filter="url(#neonCyanGlow)"
                    >
                      <circle cx="0" cy="0" r="10.5" strokeWidth="3.2" stroke="#e0f2fe" />
                      <path d="M-23,-15 A27,27 0 0,0 -23,15" strokeWidth="3" opacity="0.95" />
                      <path d="M-34,-22 A40,40 0 0,0 -34,22" strokeWidth="2.6" opacity="0.65" />
                      <path d="M23,-15 A27,27 0 0,1 23,15" strokeWidth="3" opacity="0.95" />
                      <path d="M34,-22 A40,40 0 0,1 34,22" strokeWidth="2.6" opacity="0.65" />
                    </g>
                  </svg>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* LAYER 3: BOTTOM NOTCHED MANUAL ENTRY BAR (Matching Reference Design)      */}
      {/* ========================================================================= */}
      <div className="relative z-10 w-full max-w-3xl mx-auto px-3 sm:px-4 pb-5 sm:pb-8 flex flex-col items-center">
        {/* Theme-Matched Inline Error Pill (Floats cleanly above tab bar — never covers footer) */}
        {feedback.type === 'error' && feedback.message && (
          <div
            key={`err-${feedback.at}`}
            className="mb-3 inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-2xl sm:rounded-full bg-rose-50/95 backdrop-blur-md border border-rose-200 text-rose-900 text-xs sm:text-sm font-semibold shadow-sm animate-fadeIn max-w-full text-center"
          >
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{feedback.message}</span>
            {feedback.code && (
              <span className="px-2 py-0.5 rounded-md bg-white border border-rose-200 text-rose-700 font-mono text-xs tabular-nums">
                {feedback.code}
              </span>
            )}
            <button
              type="button"
              onClick={() => setFeedback({ type: null, message: '' })}
              className="p-0.5 rounded-full text-rose-500 hover:text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer"
              title="ปิดข้อความ"
              aria-label="ปิดข้อความ"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Top Center Notch Toggle Button */}
        <button
          type="button"
          onClick={() => setShowManualInput((prev) => !prev)}
          aria-expanded={showManualInput}
          className={`inline-flex items-center gap-2 px-5 sm:px-6 py-2 backdrop-blur-md border border-white text-xs sm:text-sm font-medium text-slate-600 hover:text-blue-700 hover:bg-blue-50/90 transition-all cursor-pointer relative z-10 ${
            showManualInput
              ? 'rounded-t-2xl bg-white/95 shadow-[0_-4px_12px_rgba(30,58,138,0.05)] -mb-px'
              : 'rounded-full bg-white/95 shadow-[0_8px_24px_-6px_rgba(30,58,138,0.14)]'
          }`}
        >
          <ChevronDown
            className={`w-4 h-4 text-blue-600 transition-transform duration-200 ${
              showManualInput ? 'rotate-180' : ''
            }`}
          />
          <span>หรือกรอกรหัสเข้าใช้บริการ (นักศึกษา / บุคลากร / บุคคลภายนอก)</span>
        </button>

        {/* Main Glass Input Bar (Shown only when clicked) */}
        {showManualInput && (
          <div className="w-full rounded-2xl bg-white/95 backdrop-blur-md border border-white shadow-[0_12px_32px_-8px_rgba(30,58,138,0.12)] p-3 space-y-2.5 animate-pass-in">
            {/* 3 Visitor Group Tabs */}
            <div className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setVisitorMode('STUDENT');
                  setBarcodeInput('');
                  setFeedback({ type: null, message: '' });
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  visitorMode === 'STUDENT'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <GraduationCap className="w-4 h-4 shrink-0" />
                <span>นักศึกษา (10 หลัก)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setVisitorMode('STAFF');
                  setBarcodeInput('');
                  setFeedback({ type: null, message: '' });
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  visitorMode === 'STAFF'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <Briefcase className="w-4 h-4 shrink-0" />
                <span>บุคลากร (รหัสสมาชิกห้องสมุด)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setVisitorMode('EXTERNAL');
                  setBarcodeInput('');
                  setFeedback({ type: null, message: '' });
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  visitorMode === 'EXTERNAL'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" />
                <span>บุคคลภายนอก (0001–0006)</span>
              </button>
            </div>

            {visitorMode === 'EXTERNAL' ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {EXTERNAL_VISITOR_OPTIONS.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => void submitBarcode(item.code, true, 'EXTERNAL')}
                    className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 hover:bg-blue-50 border border-slate-200/80 hover:border-blue-300 text-left transition-all cursor-pointer disabled:opacity-50"
                  >
                    <span className="px-2 py-0.5 rounded-lg bg-blue-600 text-white font-mono text-xs font-bold tabular-nums shrink-0">
                      {item.code}
                    </span>
                    <span className="text-xs sm:text-sm font-medium text-slate-700 leading-tight">
                      {item.label}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitBarcode(
                    barcodeInput,
                    true,
                    visitorMode === 'STAFF' ? 'STAFF' : 'AUTO'
                  );
                }}
                className="w-full flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
              >
                <div
                  className={`relative flex-1 flex items-center gap-2.5 h-12 px-4 rounded-xl bg-slate-50/90 border transition-all ${
                    feedback.type === 'error'
                      ? 'border-rose-300 focus-within:border-rose-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-rose-500/15'
                      : 'border-slate-200/80 focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-500/15'
                  }`}
                >
                  <Keyboard className="w-4 h-4 text-slate-400 shrink-0" />
                  <input
                    id="fallback-student-id"
                    ref={inputRef}
                    type="text"
                    inputMode={visitorMode === 'STUDENT' ? 'numeric' : 'text'}
                    maxLength={visitorMode === 'STUDENT' ? 10 : 20}
                    autoComplete="off"
                    placeholder={
                      visitorMode === 'STAFF'
                        ? 'กรอกรหัสสมาชิกห้องสมุด...'
                        : 'กรอกรหัสนักศึกษา 10 หลัก (หรือ 0001-0006)...'
                    }
                    value={barcodeInput}
                    onChange={(e) => {
                      const val =
                        visitorMode === 'STUDENT'
                          ? e.target.value.replace(/\D/g, '').slice(0, 10)
                          : e.target.value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20);
                      setBarcodeInput(val);
                      if (feedback.type) {
                        setFeedback({ type: null, message: '' });
                      }
                    }}
                    disabled={isSubmitting}
                    className="flex-1 min-w-0 bg-transparent text-sm sm:text-base font-mono font-medium text-slate-800 placeholder:text-slate-400 placeholder:font-sans placeholder:font-normal placeholder:text-xs sm:placeholder:text-sm outline-none focus:outline-none tabular-nums"
                  />
                  {barcodeInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setBarcodeInput('');
                        inputRef.current?.focus();
                      }}
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
                      title="ล้างข้อความ"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`h-12 px-6 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer ${
                    ((visitorMode === 'STUDENT' &&
                      (barcodeInput.length === 10 || /^(000[1-6]|00005)$/.test(barcodeInput))) ||
                      (visitorMode === 'STAFF' && barcodeInput.length >= 3)) &&
                    !isSubmitting
                      ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm'
                      : 'bg-blue-50/90 hover:bg-blue-100 text-blue-700 border border-blue-100/90'
                  }`}
                >
                  <Search className="w-4 h-4" />
                  <span>{isSubmitting ? 'กำลังตรวจสอบ...' : 'บันทึกเข้าใช้'}</span>
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
