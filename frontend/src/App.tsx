import React, { useState, useEffect, useCallback, useRef, Suspense, lazy } from 'react';
import {
  BookOpen,
  Home,
  BarChart3,
  Info,
  Clock,
  ArrowUp,
} from 'lucide-react';
import { LiveCheckinTerminal } from './components/LiveCheckinTerminal';
import { decodeStudentBarcode, getBangkokNow, VisitorType } from './utils/decoder';
import { ScanEvent, DashboardStats, AccessLogItem } from './types';

// Lazy-load heavy views (Charts / 300-row table / About) so homepage loads instantly
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const AboutView = lazy(() =>
  import('./components/AboutView').then((m) => ({ default: m.AboutView }))
);

const THAI_MONTHS_SHORT = [
  'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.',
];

function formatThaiHeaderClock(date: Date): string {
  // Format reliably in Asia/Bangkok time with Buddhist Era year
  const bkkStr = date.toLocaleString('en-US', { timeZone: 'Asia/Bangkok' });
  const bkk = new Date(bkkStr);
  const day = bkk.getDate();
  const month = THAI_MONTHS_SHORT[bkk.getMonth()];
  const yearBE = bkk.getFullYear() + 543;
  const hours = String(bkk.getHours()).padStart(2, '0');
  const minutes = String(bkk.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${yearBE}  ${hours}:${minutes} น.`;
}

const PENDING_QUEUE_KEY = 'sskru_pending_scans_queue';

interface PendingScanItem {
  code: string;
  visitorType: VisitorType;
}

function readPendingQueue(): PendingScanItem[] {
  try {
    const raw = localStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((x) => {
        if (typeof x === 'string') return { code: x, visitorType: 'AUTO' as VisitorType };
        if (x && typeof x.code === 'string') {
          return { code: x.code, visitorType: (x.visitorType || 'AUTO') as VisitorType };
        }
        return null;
      })
      .filter((x): x is PendingScanItem => x !== null);
  } catch {
    return [];
  }
}

function writePendingQueue(queue: PendingScanItem[]) {
  try {
    localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(queue.slice(-200)));
  } catch {
    // ignore storage quota errors
  }
}

type AppView = 'checkin' | 'dashboard' | 'about';

export const App: React.FC = () => {
  // Navigation / View state: 'checkin' (หน้าหลัก), 'dashboard' (สถิติและประวัติ), 'about' (เกี่ยวกับห้องสมุด)
  const [currentView, setCurrentView] = useState<AppView>(() => {
    const hash = window.location.hash;
    if (hash === '#dashboard' || hash === '#stats') return 'dashboard';
    if (hash === '#about') return 'about';
    return 'checkin';
  });

  const [nowClock, setNowClock] = useState<string>(() => formatThaiHeaderClock(new Date()));
  const [latestScan, setLatestScan] = useState<ScanEvent | null>(null);
  const [showScanPass, setShowScanPass] = useState<boolean>(false);
  const [recentLogs, setRecentLogs] = useState<AccessLogItem[]>([]);
  const [todayUniqueStudents, setTodayUniqueStudents] = useState<number>(0);
  const [stats, setStats] = useState<DashboardStats>({
    today_total_scans: 0,
    today_granted_scans: 0,
    today_denied_scans: 0,
    today_unique_students: 0,
    peak_hour: 'N/A',
    top_year_level: '-',
    top_faculty: '-',
    hourly_distribution: [],
    faculty_distribution: [],
    year_distribution: [],
    last_updated: new Date().toISOString(),
  });
  const [isRefreshingStats, setIsRefreshingStats] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => readPendingQueue().length);
  const lastSeenRemoteKeyRef = useRef<string | null>(null);
  const lastLocalScanCodeRef = useRef<{ code: string; at: number } | null>(null);

  // Live clock for top bar (updates every 15s so minute stays accurate)
  useEffect(() => {
    const updateClock = () => setNowClock(formatThaiHeaderClock(new Date()));
    updateClock();
    const timer = setInterval(updateClock, 15000);
    return () => clearInterval(timer);
  }, []);

  // Sync view with hash in URL (รองรับปุ่ม Back/Forward ของเบราว์เซอร์)
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash;
      if (hash === '#dashboard' || hash === '#stats') {
        setCurrentView('dashboard');
      } else if (hash === '#about') {
        setCurrentView('about');
      } else {
        setCurrentView('checkin');
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigateTo = (view: AppView) => {
    setCurrentView(view);
    if (view === 'dashboard') {
      window.location.hash = '#dashboard';
    } else if (view === 'about') {
      window.location.hash = '#about';
    } else {
      history.pushState('', document.title, window.location.pathname + window.location.search);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Monitor Scroll for Back-to-Top Button
  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 400);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Enforce Clean Light Mode
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    document.body.className = 'theme-light bg-[#f1f5f9] text-slate-900 antialiased';
  }, []);

  // 0. Fetch ONLY lightweight today unique count for Homepage (ไม่โหลดสถิติ/กราฟ/ประวัติ)
  const fetchTodayUniqueCount = useCallback(async () => {
    try {
      const res = await fetch('/api/today-count');
      if (res.ok) {
        const data = await res.json();
        if (typeof data.today_unique_students === 'number') {
          setTodayUniqueStudents(data.today_unique_students);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch today unique count:', err);
    }
  }, []);

  // 1. Fetch Dashboard Stats & Recent Logs in one serverless call (โหลดเฉพาะตอนเข้าหน้า "สถิติและประวัติ")
  const fetchDashboardData = useCallback(async () => {
    setIsRefreshingStats(true);
    try {
      const res = await fetch('/api/stats');
      if (res.ok) {
        const data = await res.json();
        if (data.stats) {
          setStats(data.stats);
          setTodayUniqueStudents(data.stats.today_unique_students ?? 0);
        }
        if (Array.isArray(data.recent_logs)) {
          setRecentLogs(data.recent_logs);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch dashboard data:', err);
    } finally {
      setIsRefreshingStats(false);
    }
  }, []);

  // Flush any offline/failed scans queued in localStorage
  const flushPendingScans = useCallback(async () => {
    const queue = readPendingQueue();
    if (queue.length === 0) return;

    const remaining: PendingScanItem[] = [];
    for (const item of queue) {
      try {
        const res = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ barcode: item.code, visitor_type: item.visitorType || 'AUTO' }),
        });
        if (!res.ok && res.status >= 500) {
          remaining.push(item);
        }
      } catch {
        remaining.push(item);
      }
    }

    writePendingQueue(remaining);
    setPendingSyncCount(remaining.length);
    if (remaining.length < queue.length) {
      fetchTodayUniqueCount();
    }
  }, [fetchTodayUniqueCount]);

  // Initial mount: Load ONLY the minimal unique count & retry any pending offline scans
  useEffect(() => {
    fetchTodayUniqueCount();
    flushPendingScans();

    const handleOnline = () => {
      void flushPendingScans();
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [fetchTodayUniqueCount, flushPendingScans]);

  // Auto-poll Google Sheets every 3s on Homepage so Wokwi / ESP32 scans pop up automatically
  useEffect(() => {
    if (currentView !== 'checkin') return;

    const pollLatestFromSheets = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await fetch('/api/stats');
        if (!res.ok) return;
        const data = await res.json();
        if (data?.stats) {
          setStats(data.stats);
          if (typeof data.stats.today_unique_students === 'number') {
            setTodayUniqueStudents(data.stats.today_unique_students);
          }
        }
        const logs = Array.isArray(data?.recent_logs) ? data.recent_logs : [];
        if (logs.length === 0) return;

        const top = logs[0];
        const key = `${top.student_code}|${top.access_time}`;

        // First load: just record baseline without popping up historical scan
        if (lastSeenRemoteKeyRef.current === null) {
          lastSeenRemoteKeyRef.current = key;
          return;
        }

        if (key !== lastSeenRemoteKeyRef.current) {
          lastSeenRemoteKeyRef.current = key;

          // Skip re-popping if this exact student was just scanned locally in the last 10s
          const recentLocal = lastLocalScanCodeRef.current;
          if (
            recentLocal &&
            recentLocal.code === top.student_code &&
            Date.now() - recentLocal.at < 10000
          ) {
            return;
          }

          setLatestScan({
            student_code: top.student_code || '',
            entry_year: top.entry_year || '-',
            study_year: top.study_year || '-',
            degree_level: top.degree_level || '-',
            faculty: top.faculty || '-',
            department: top.department || '-',
            access_time: top.access_time || new Date().toISOString(),
            status: 'RECORDED',
            message: 'บันทึกข้อมูลเข้าห้องสมุดสำเร็จ',
          });
          setShowScanPass(true);
        }
      } catch {
        // ignore transient polling errors
      }
    };

    void pollLatestFromSheets();
    const timer = setInterval(() => {
      void pollLatestFromSheets();
    }, 3000);

    return () => clearInterval(timer);
  }, [currentView]);

  // Load heavy Stats & Logs ONLY when user enters 'dashboard'
  useEffect(() => {
    if (currentView === 'dashboard') {
      fetchDashboardData();
    }
  }, [currentView, fetchDashboardData]);

  // Refresh Stats & Logs
  const handleRefreshAll = useCallback(async () => {
    await fetchDashboardData();
  }, [fetchDashboardData]);

  // 2. Barcode Scanner / Manual Entry Handler (0.05s Instant UI + Background Google Sheets Sync)
  const handleScanBarcode = async (
    barcode: string,
    visitorType: VisitorType = 'AUTO'
  ): Promise<boolean> => {
    const cleanCode = barcode.trim();
    if (!cleanCode) return false;

    // Instant client-side validation & decode (< 1ms)
    const localDecoded = decodeStudentBarcode(cleanCode, { visitorType });
    if (!localDecoded.is_valid) {
      return false;
    }

    const now = getBangkokNow();
    const instantEvent: ScanEvent = {
      student_code: localDecoded.student_code,
      entry_year: localDecoded.entry_year,
      study_year: localDecoded.study_year,
      degree_level: localDecoded.degree_level,
      faculty: localDecoded.faculty,
      department: localDecoded.department,
      access_time: now.iso,
      status: 'RECORDED',
      message: 'บันทึกข้อมูลเข้าห้องสมุดสำเร็จ',
    };

    // Show In-Place Pass IMMEDIATELY without blocking consecutive scans
    lastLocalScanCodeRef.current = { code: instantEvent.student_code, at: Date.now() };
    setLatestScan(instantEvent);
    setShowScanPass(true);

    // Optimistically prepend to recentLogs if on dashboard
    if (currentView === 'dashboard') {
      const optimisticLog: AccessLogItem = {
        id: Date.now(),
        student_code: instantEvent.student_code,
        study_year: instantEvent.study_year,
        entry_year: instantEvent.entry_year,
        degree_level: instantEvent.degree_level,
        faculty: instantEvent.faculty,
        department: instantEvent.department,
        access_time: instantEvent.access_time,
        status: 'RECORDED',
      };
      setRecentLogs((prev) => [optimisticLog, ...prev.slice(0, 299)]);
    }

    // Sync to Google Sheets quietly in the background (with offline retry queue)
    void (async () => {
      try {
        const res = await fetch('/api/scan', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ barcode: cleanCode, visitor_type: visitorType }),
        });

        if (res.ok) {
          const data = await res.json();
          if (typeof data.today_unique_students === 'number') {
            setTodayUniqueStudents(data.today_unique_students);
          }
          if (currentView === 'dashboard') {
            fetchDashboardData();
          }
          if (readPendingQueue().length > 0) {
            void flushPendingScans();
          }
        } else if (res.status >= 500) {
          const nextQueue = [...readPendingQueue(), { code: cleanCode, visitorType }];
          writePendingQueue(nextQueue);
          setPendingSyncCount(nextQueue.length);
        }
      } catch (err) {
        console.warn('Background Google Sheets sync failed, queued for retry:', err);
        const nextQueue = [...readPendingQueue(), { code: cleanCode, visitorType }];
        writePendingQueue(nextQueue);
        setPendingSyncCount(nextQueue.length);
      }
    })();

    return true;
  };

  return (
    <div className="min-h-screen bg-[#f1f5f9] text-slate-900 flex flex-col font-sans">
      {/* ========================================================================= */}
      {/* TOP HEADER - Clean, Minimal Navigation matching Reference Design         */}
      {/* ========================================================================= */}
      <header className="bg-white border-b border-slate-200/90 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 sm:py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
          {/* Top Row on Mobile: Brand & Compact Mobile Clock */}
          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-2.5 sm:gap-3.5 cursor-pointer select-none min-w-0"
              onClick={() => navigateTo('checkin')}
              title="คลิกเพื่อกลับสู่หน้าหลัก"
            >
              <div className="text-blue-600 flex items-center justify-center shrink-0">
                <BookOpen className="w-7 h-7 sm:w-8 sm:h-8 stroke-[2.2]" />
              </div>
              <div className="h-7 sm:h-9 w-[2px] bg-blue-600/80 rounded-full shrink-0" />
              <div className="min-w-0">
                <h1 className="text-base sm:text-xl font-bold text-slate-900 tracking-tight leading-tight truncate">
                  ระบบบันทึกเวลาเข้าใช้ห้องสมุด
                </h1>
                <p className="text-[11px] sm:text-sm text-slate-500 font-medium leading-tight mt-0.5 truncate">
                  มหาวิทยาลัยราชภัฏศรีสะเกษ (SSKRU Library)
                </p>
              </div>
            </div>

            {/* Compact Live Clock on Mobile (< 640px) */}
            <div className="flex sm:hidden items-center gap-1 text-[11px] text-slate-500 font-medium whitespace-nowrap bg-slate-50 border border-slate-200/80 px-2 py-1 rounded-lg shrink-0">
              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
              <span>{nowClock.split('  ')[1] || nowClock}</span>
            </div>
          </div>

          {/* Navigation Tabs & Desktop Live Clock */}
          <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3">
            <nav
              className="w-full sm:w-auto grid grid-cols-3 sm:flex items-center gap-1 sm:gap-2"
              aria-label="Primary Navigation"
            >
              <button
                onClick={() => navigateTo('checkin')}
                className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 text-[11px] sm:text-sm rounded-full transition-all whitespace-nowrap cursor-pointer ${
                  currentView === 'checkin'
                    ? 'bg-blue-50 text-blue-600 font-bold'
                    : 'text-slate-600 hover:text-blue-600 hover:bg-slate-50 font-semibold'
                }`}
              >
                <Home className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>หน้าหลัก</span>
              </button>

              <button
                onClick={() => navigateTo('dashboard')}
                className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 text-[11px] sm:text-sm rounded-full transition-all whitespace-nowrap cursor-pointer ${
                  currentView === 'dashboard'
                    ? 'bg-blue-50 text-blue-600 font-bold'
                    : 'text-slate-600 hover:text-blue-600 hover:bg-slate-50 font-semibold'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>สถิติและประวัติ</span>
              </button>

              <button
                onClick={() => navigateTo('about')}
                className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 text-[11px] sm:text-sm rounded-full transition-all whitespace-nowrap cursor-pointer ${
                  currentView === 'about'
                    ? 'bg-blue-50 text-blue-600 font-bold'
                    : 'text-slate-600 hover:text-blue-600 hover:bg-slate-50 font-semibold'
                }`}
              >
                <Info className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>เกี่ยวกับห้องสมุด</span>
              </button>
            </nav>

            <div className="hidden sm:block h-5 w-px bg-slate-200 mx-1" />

            {/* Live Date & Time on Tablet/Desktop (>= 640px) */}
            <div className="hidden sm:flex items-center gap-1.5 text-xs sm:text-sm text-slate-600 font-medium whitespace-nowrap select-none pl-1">
              <Clock className="w-4 h-4 text-slate-400 shrink-0" />
              <span>{nowClock}</span>
            </div>
          </div>
        </div>
      </header>

      {/* ========================================================================= */}
      {/* MAIN VIEW CONTROLLER                                                      */}
      {/* ========================================================================= */}
      {currentView === 'checkin' ? (
        /* 1. หน้าหลัก: จุดบันทึกการเข้าใช้ห้องสมุดแบบเต็มจอ (Formal Library Hero + In-Place Pass) */
        <main className="flex-1 flex flex-col w-full">
          <LiveCheckinTerminal
            latestScan={latestScan}
            todayUniqueStudents={todayUniqueStudents}
            topYearLevel={stats.top_year_level}
            topFaculty={stats.top_faculty}
            onScan={handleScanBarcode}
            showPass={showScanPass}
            onDismissPass={() => setShowScanPass(false)}
          />
        </main>
      ) : currentView === 'dashboard' ? (
        /* 2. หน้าแยก: สรุปสถิติ & ประวัติการเข้าใช้งานล่าสุด (โหลดเฉพาะเมื่อกดเข้ามา) */
        <main className="flex-1">
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-24 text-slate-500 font-medium">
                กำลังโหลดข้อมูลสถิติและประวัติ...
              </div>
            }
          >
            <DashboardView
              stats={stats}
              recentLogs={recentLogs}
              isRefreshing={isRefreshingStats}
              onRefreshAll={handleRefreshAll}
              onBackToCheckin={() => navigateTo('checkin')}
            />
          </Suspense>
        </main>
      ) : (
        /* 3. หน้าแยก: เกี่ยวกับห้องสมุด */
        <main className="flex-1">
          <Suspense
            fallback={
              <div className="flex items-center justify-center py-24 text-slate-500 font-medium">
                กำลังโหลดข้อมูล...
              </div>
            }
          >
            <AboutView onBackToCheckin={() => navigateTo('checkin')} />
          </Suspense>
        </main>
      )}

      {/* Floating Back-to-Top Pill Button (เฉพาะในหน้า Dashboard เมื่อเลื่อนจอ) */}
      {showBackToTop && currentView === 'dashboard' && (
        <button
          onClick={scrollToTop}
          className="fixed bottom-16 sm:bottom-20 right-4 sm:right-8 z-40 pl-2 pr-4 py-2 rounded-full bg-white/90 hover:bg-blue-50/95 backdrop-blur-md text-slate-700 hover:text-blue-700 border border-slate-200/90 hover:border-blue-200 shadow-md shadow-slate-900/5 transition-all active:scale-95 flex items-center gap-2 text-xs sm:text-sm font-semibold animate-fadeIn cursor-pointer"
          title="กลับขึ้นด้านบน"
        >
          <span className="w-7 h-7 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <ArrowUp className="w-4 h-4" />
          </span>
          <span className="hidden sm:inline">ขึ้นด้านบน</span>
        </button>
      )}

      {/* Subtle Pending Offline Sync Notice (Only visible if internet dropped) */}
      {pendingSyncCount > 0 && (
        <div className="fixed bottom-16 right-4 z-40 px-3.5 py-2 rounded-xl bg-amber-50/95 border border-amber-200 text-amber-900 text-xs font-medium shadow-sm flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
          <span>รอซิงก์เข้า Google Sheets ({pendingSyncCount} รายการ)</span>
        </div>
      )}

      {/* Clean Minimalist Footer */}
      <footer className="border-t border-slate-200/80 bg-white/90 py-4 text-xs sm:text-sm text-slate-500 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 font-medium text-slate-600 text-center sm:text-left">
            <BookOpen className="w-4 h-4 text-blue-600 shrink-0 hidden sm:inline" />
            <span>หอสมุดกลาง สำนักวิทยบริการและเทคโนโลยีสารสนเทศ • มหาวิทยาลัยราชภัฏศรีสะเกษ</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs sm:text-sm text-slate-500 font-medium whitespace-nowrap">
            <Clock className="w-4 h-4 text-slate-400 shrink-0" />
            <span>เปิดให้บริการ จันทร์ – ศุกร์ เวลา 08:00 – 16:00 น.</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default App;
