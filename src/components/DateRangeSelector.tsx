import React from 'react';
import { CalendarRange, RotateCcw } from 'lucide-react';
import type { FiscalMonth } from '../types/sales';
import { FISCAL_MONTHS } from '../utils/formatters';

interface DateRangeSelectorProps {
  startMonth: FiscalMonth;
  endMonth: FiscalMonth;
  activeMonth: FiscalMonth;
  onChange: (start: FiscalMonth, end: FiscalMonth) => void;
}

interface PresetSpec {
  id: string;
  label: string;
  start: FiscalMonth;
  end: FiscalMonth;
}

export const DateRangeSelector: React.FC<DateRangeSelectorProps> = ({
  startMonth,
  endMonth,
  activeMonth,
  onChange,
}) => {
  const startIdx = FISCAL_MONTHS.indexOf(startMonth);
  const endIdx = FISCAL_MONTHS.indexOf(endMonth);
  const isFullFy = startMonth === 'Apr-26' && endMonth === 'Mar-27';

  const presets: PresetSpec[] = [
    { id: 'fy', label: 'Full FY', start: 'Apr-26', end: 'Mar-27' },
    { id: 'ytd', label: 'YTD', start: 'Apr-26', end: activeMonth },
    { id: 'q1', label: 'Q1', start: 'Apr-26', end: 'Jun-26' },
    { id: 'q2', label: 'Q2', start: 'Jul-26', end: 'Sep-26' },
    { id: 'q3', label: 'Q3', start: 'Oct-26', end: 'Dec-26' },
    { id: 'q4', label: 'Q4', start: 'Jan-27', end: 'Mar-27' },
  ];

  const handleStartChange = (nextStart: FiscalMonth) => {
    const nextIdx = FISCAL_MONTHS.indexOf(nextStart);
    onChange(nextStart, nextIdx > endIdx ? nextStart : endMonth);
  };

  const handleEndChange = (nextEnd: FiscalMonth) => {
    const nextIdx = FISCAL_MONTHS.indexOf(nextEnd);
    onChange(nextIdx < startIdx ? nextEnd : startMonth, nextEnd);
  };

  const monthSpan = Math.max(1, endIdx - startIdx + 1);

  return (
    <section
      aria-label="Fiscal Date Range Filter"
      className="bg-white border border-[#DDE3EC] rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#5A6B82]">
          <CalendarRange className="w-4 h-4 text-[#2E8B84]" />
          <span>Date Range</span>
        </div>

        <div className="flex items-center gap-1.5">
          <label htmlFor="dash-start-month" className="sr-only">
            Start month
          </label>
          <select
            id="dash-start-month"
            aria-label="Start month"
            value={startMonth}
            onChange={(e) => handleStartChange(e.target.value as FiscalMonth)}
            className="min-h-[36px] px-2.5 py-1 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-[#10233F] font-mono font-medium focus:outline-none focus:border-[#2E8B84]"
          >
            {FISCAL_MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <span className="text-xs text-[#6B7C93] font-mono">to</span>

          <label htmlFor="dash-end-month" className="sr-only">
            End month
          </label>
          <select
            id="dash-end-month"
            aria-label="End month"
            value={endMonth}
            onChange={(e) => handleEndChange(e.target.value as FiscalMonth)}
            className="min-h-[36px] px-2.5 py-1 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-[#10233F] font-mono font-medium focus:outline-none focus:border-[#2E8B84]"
          >
            {FISCAL_MONTHS.map((m, idx) => (
              <option key={m} value={m} disabled={idx < startIdx}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <span className="text-xs font-mono tabular-nums text-[#5A6B82]">
          ({monthSpan} {monthSpan === 1 ? 'month' : 'months'})
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          role="group"
          aria-label="Fiscal period presets"
          className="inline-flex flex-wrap items-center border border-[#DDE3EC] rounded-lg p-0.5 bg-[#F8FAFC]"
        >
          {presets.map((preset) => {
            const isActive =
              preset.start === startMonth &&
              preset.end === endMonth &&
              !(preset.id === 'ytd' && activeMonth === 'Mar-27');
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange(preset.start, preset.end)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#10233F] text-white'
                    : 'text-[#5A6B82] hover:text-[#10233F]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {!isFullFy && (
          <button
            type="button"
            onClick={() => onChange('Apr-26', 'Mar-27')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#5A6B82] hover:text-[#10233F] border border-[#DDE3EC] rounded-lg bg-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>
    </section>
  );
};
