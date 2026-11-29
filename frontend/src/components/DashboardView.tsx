import React from 'react';
import {
  Users,
  ScanLine,
  GraduationCap,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { StatsCharts } from './StatsCharts';
import { RecentLogsTable } from './RecentLogsTable';
import { DashboardStats, AccessLogItem } from '../types';

interface Props {
  stats: DashboardStats;
  recentLogs: AccessLogItem[];
  isRefreshing: boolean;
  onRefreshAll: () => Promise<void>;
  apiBaseUrl?: string;
  onBackToCheckin: () => void;
}

export const DashboardView: React.FC<Props> = ({
  stats,
  recentLogs,
  isRefreshing,
  onRefreshAll,
}) => {
  const topFaculty = React.useMemo(() => {
    if (!stats.faculty_distribution || stats.faculty_distribution.length === 0) return null;
    return [...stats.faculty_distribution].sort((a, b) => b.count - a.count)[0];
  }, [stats.faculty_distribution]);

  const topYear = React.useMemo(() => {
    if (!stats.year_distribution || stats.year_distribution.length === 0) return null;
    return [...stats.year_distribution].sort((a, b) => b.count - a.count)[0];
  }, [stats.year_distribution]);

  const updatedTime = React.useMemo(() => {
    if (!stats.last_updated) return null;
    const d = new Date(stats.last_updated);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [stats.last_updated]);

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8 animate-fadeIn">
      {/* 1. Clean Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200/80">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            สรุปสถิติและประวัติการเข้าใช้บริการ
          </h2>
          <p className="text-sm sm:text-base text-slate-500 font-medium mt-1">
            ภาพรวมผู้เข้าใช้ห้องสมุดประจำวันนี้
            {updatedTime ? ` • อัปเดตล่าสุด ${updatedTime} น.` : ''}
          </p>
        </div>

        <button
          onClick={onRefreshAll}
          disabled={isRefreshing}
          className="self-start sm:self-auto flex items-center gap-2 px-4 py-2.5 text-sm font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-all shadow-2xs active:scale-95 disabled:opacity-50 cursor-pointer"
          title="รีเฟรชข้อมูลล่าสุด"
        >
          <RefreshCw className={`w-4 h-4 text-blue-600 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>{isRefreshing ? 'กำลังโหลด...' : 'รีเฟรชข้อมูล'}</span>
        </button>
      </div>

      {/* 2. 4 Key Metric Cards — ขาวสะอาด อ่านง่าย เน้นตัวเลขสำคัญ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* KPI 1: นักศึกษาไม่ซ้ำคนวันนี้ (สำคัญสุด) */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-sm sm:text-base font-bold text-slate-600">
              ผู้เข้าใช้วันนี้ (ไม่ซ้ำคน)
            </span>
            <div className="p-2.5 rounded-2xl bg-blue-50 text-blue-600">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-5">
            <div className="flex items-baseline gap-2">
              <span className="text-4xl sm:text-5xl font-bold text-slate-900 font-mono tracking-tight tabular-nums">
                {stats.today_unique_students}
              </span>
              <span className="text-base sm:text-lg text-slate-500 font-bold">คน</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 font-medium mt-1.5">
              นับตามรหัสนักศึกษาจริง
            </p>
          </div>
        </div>

        {/* KPI 2: จำนวนการสแกนทั้งหมดวันนี้ */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-sm sm:text-base font-bold text-slate-600">
              จำนวนครั้งที่เข้าใช้
            </span>
            <div className="p-2.5 rounded-2xl bg-emerald-50 text-emerald-600">
              <ScanLine className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-5">
            <div className="flex items-baseline gap-2">
              <span className="text-4xl sm:text-5xl font-bold text-slate-900 font-mono tracking-tight tabular-nums">
                {stats.today_total_scans}
              </span>
              <span className="text-base sm:text-lg text-slate-500 font-bold">ครั้ง</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 font-medium mt-1.5">
              ยอดบันทึกการสแกนทั้งหมดวันนี้
            </p>
          </div>
        </div>

        {/* KPI 3: ช่วงเวลาที่มีผู้เข้าใช้มากที่สุด */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-sm sm:text-base font-bold text-slate-600">
              ช่วงเวลาที่คนเข้ามากที่สุด
            </span>
            <div className="p-2.5 rounded-2xl bg-amber-50 text-amber-600">
              <Clock className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-5">
            {stats.peak_hour && stats.peak_hour !== 'N/A' && stats.peak_hour !== '-' ? (
              <>
                <span className="text-xl sm:text-2xl xl:text-[1.65rem] font-bold text-slate-900 font-mono tracking-tight block whitespace-nowrap tabular-nums">
                  {stats.peak_hour} น.
                </span>
                <p className="text-xs sm:text-sm text-slate-500 font-medium mt-2">
                  ช่วงเวลาที่มีความหนาแน่นสูงสุด
                </p>
              </>
            ) : (
              <>
                <span className="text-2xl font-bold text-slate-400 block">08:00 - 16:00 น.</span>
                <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
                  ยังไม่มีสถิติช่วงเวลาในวันนี้
                </p>
              </>
            )}
          </div>
        </div>

        {/* KPI 4: กลุ่มผู้เข้าใช้หลัก (ชั้นปี & คณะอันดับ 1) */}
        <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-sm sm:text-base font-bold text-slate-600">
              กลุ่มผู้เข้าใช้มากที่สุด
            </span>
            <div className="p-2.5 rounded-2xl bg-indigo-50 text-indigo-600">
              <GraduationCap className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-5">
            {topYear ? (
              <>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl sm:text-4xl font-bold text-slate-900">
                    {topYear.year}
                  </span>
                  <span className="text-sm font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-lg">
                    {stats.today_total_scans > 0
                      ? `${Math.round((topYear.count / stats.today_total_scans) * 100)}%`
                      : '0%'}
                  </span>
                </div>
                <p
                  className="text-xs sm:text-sm text-slate-500 font-medium mt-2 truncate"
                  title={topFaculty?.name || ''}
                >
                  {topFaculty ? `คณะหลัก: ${topFaculty.name}` : 'ชั้นปีที่เข้าใช้งานสูงสุด'}
                </p>
              </>
            ) : (
              <>
                <span className="text-2xl font-bold text-slate-400 block">ยังไม่มีข้อมูล</span>
                <p className="text-xs sm:text-sm text-slate-400 mt-1.5">
                  รอการบันทึกเข้าใช้ในวันนี้
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 3. Interactive Insights Charts */}
      <StatsCharts
        hourlyData={stats.hourly_distribution}
        facultyData={stats.faculty_distribution}
        yearData={stats.year_distribution || []}
        peakHour={stats.peak_hour}
      />

      {/* 4. Attendance Logs Table */}
      <RecentLogsTable
        logs={recentLogs}
        onRefresh={onRefreshAll}
      />
    </div>
  );
};
