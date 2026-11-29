import React, { useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Activity, GraduationCap, Building2 } from 'lucide-react';
import { HourlyStat, FacultyStat, YearLevelStat } from '../types';

interface Props {
  hourlyData: HourlyStat[];
  facultyData: FacultyStat[];
  yearData?: YearLevelStat[];
  peakHour?: string;
}

const YEAR_COLORS: Record<string, string> = {
  'ปี 1': 'bg-blue-500',
  'ปี 2': 'bg-emerald-500',
  'ปี 3': 'bg-amber-500',
  'ปี 4': 'bg-indigo-500',
  'ปี 4+': 'bg-rose-500',
};

export const StatsCharts: React.FC<Props> = React.memo(({
  hourlyData,
  facultyData,
  yearData = [],
  peakHour = 'N/A',
}) => {
  const totalYearVisits = useMemo(() => {
    return yearData.reduce((acc, curr) => acc + curr.count, 0) || 1;
  }, [yearData]);

  const totalFacultyVisits = useMemo(() => {
    return facultyData.reduce((acc, curr) => acc + curr.count, 0) || 1;
  }, [facultyData]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left 8 Cols: Hourly Traffic Density */}
      <div className="lg:col-span-8 rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-7 shadow-xs flex flex-col justify-between">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
          <div>
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Activity className="w-5 h-5 text-blue-600 shrink-0" />
              <span>จำนวนผู้เข้าใช้บริการรายชั่วโมง (08:00 – 16:00 น.)</span>
            </h3>
            <p className="text-sm text-slate-500 mt-0.5 font-medium">
              เปรียบเทียบความหนาแน่นตลอดช่วงเวลาเปิดให้บริการวันนี้
            </p>
          </div>
          {peakHour && peakHour !== 'N/A' && peakHour !== '-' && (
            <span className="self-start sm:self-auto text-xs sm:text-sm font-bold px-3.5 py-1.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 whitespace-nowrap">
              หนาแน่นสุด {peakHour} น.
            </span>
          )}
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={hourlyData} margin={{ top: 10, right: 12, left: -24, bottom: 0 }}>
              <defs>
                <linearGradient id="softAreaGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
              <XAxis
                dataKey="hour"
                stroke="#94a3b8"
                tick={{ fill: '#475569', fontSize: 13, fontWeight: 500 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                stroke="#94a3b8"
                tick={{ fill: '#475569', fontSize: 13, fontWeight: 500 }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <Tooltip
                formatter={(value) => [`${value} ครั้ง`, 'จำนวนเข้าใช้']}
                labelFormatter={(label) => `เวลา ${label} น.`}
                contentStyle={{
                  backgroundColor: '#ffffff',
                  borderColor: '#e2e8f0',
                  borderRadius: '0.875rem',
                  fontSize: '14px',
                  boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.06)',
                  color: '#0f172a',
                  fontWeight: '600',
                }}
                labelStyle={{ color: '#0f172a', fontWeight: 'bold', marginBottom: '2px' }}
                itemStyle={{ color: '#2563eb' }}
              />
              <Area
                type="monotone"
                dataKey="count"
                name="จำนวนเข้าใช้"
                stroke="#2563eb"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#softAreaGradient)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Right 4 Cols: Year Level & Top Faculty Breakdown */}
      <div className="lg:col-span-4 rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-7 shadow-xs flex flex-col justify-between space-y-6">
        {/* Year Level Breakdown */}
        <div>
          <h4 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-3.5">
            <GraduationCap className="w-4 h-4 text-blue-600 shrink-0" />
            <span>สัดส่วนตามชั้นปี</span>
          </h4>

          {yearData.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-5">ยังไม่มีข้อมูลการสแกนวันนี้</p>
          ) : (
            <div className="space-y-2.5">
              {yearData.map((item) => {
                const percent = Math.round((item.count / totalYearVisits) * 100);
                const colorClass = YEAR_COLORS[item.year] || 'bg-indigo-500';
                return (
                  <div key={item.year}>
                    <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-slate-700 mb-1">
                      <span>{item.year}</span>
                      <span className="text-slate-500 font-mono">
                        {item.count} ครั้ง ({percent}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${colorClass} transition-all duration-500`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top Faculty Breakdown */}
        <div className="border-t border-slate-100 pt-5">
          <h4 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-3.5">
            <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
            <span>สัดส่วนตามคณะ (อันดับสูงสุด)</span>
          </h4>

          {facultyData.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-4">ยังไม่มีข้อมูลคณะวันนี้</p>
          ) : (
            <div className="space-y-2.5">
              {facultyData.slice(0, 5).map((fac) => {
                const percent = Math.round((fac.count / totalFacultyVisits) * 100);
                return (
                  <div key={fac.name}>
                    <div className="flex items-center justify-between text-xs sm:text-sm font-semibold text-slate-700 mb-1 gap-2">
                      <span className="truncate flex-1 min-w-0" title={fac.name}>
                        {fac.name}
                      </span>
                      <span className="text-slate-500 font-mono whitespace-nowrap">
                        {fac.count} ({percent}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-600/85 transition-all duration-500"
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
