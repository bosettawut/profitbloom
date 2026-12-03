import React, { useEffect, useRef } from 'react';
import { ListPlus, Plus, RefreshCw, X } from 'lucide-react';

interface LineDetailsProps {
  /** the lines of detail the customer reads under the quote line's name (never costs) */
  details: string[];
  /** a line that follows a job's heading: the heading's items, ready to show ("ชื่อ จำนวน หน่วย") */
  rows?: string[];
  onChange: (details: string[]) => void;
}

const link = 'inline-flex items-center gap-1 text-sm font-medium text-[#673AB7] hover:text-[#35235e] disabled:opacity-60';

/**
 * Lines of detail under one quote line, printed on the quote and its PDF (not on a receipt). A line that follows a
 * job's heading can show the heading's items with one press, as a copy the shop then edits or trims: what the job
 * says later does not change them until "ดึงรายการจากโปรเจ็กต์ใหม่" is pressed.
 */
export function LineDetails({ details, rows, onChange }: LineDetailsProps) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  /** a line was just added: its box takes the focus once it is there */
  const focusLast = useRef(false);
  useEffect(() => {
    if (!focusLast.current) return;
    focusLast.current = false;
    inputs.current[details.length - 1]?.focus();
  }, [details.length]);

  const canShowRows = !!rows && rows.length > 0;
  const add = () => {
    focusLast.current = true;
    onChange([...details, '']);
  };
  const fromJob = () => {
    if (!rows) return;
    const edited = details.some((d) => d.trim()) && details.join('\n') !== rows.join('\n');
    if (edited && !window.confirm('แทนรายละเอียดที่แก้ไว้ด้วยรายการจากโปรเจ็กต์ตอนนี้เลยหรือไม่?')) return;
    onChange([...rows]);
  };

  if (details.length === 0) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        {canShowRows && (
          <button type="button" onClick={() => onChange([...rows!])} className={link}>
            <ListPlus className="w-4 h-4" /> แสดงรายการในหัวข้อ
          </button>
        )}
        <button type="button" onClick={add} className={link}>
          <Plus className="w-4 h-4" /> เพิ่มรายละเอียด
        </button>
      </div>
    );
  }

  return (
    <div className="mt-2" role="group" aria-label="รายละเอียดใต้รายการ">
      <p className="text-xs text-ink-muted mb-1.5">รายละเอียดที่ลูกค้าเห็น (ไม่แสดงต้นทุน)</p>
      <ul className="space-y-1.5">
        {details.map((d, n) => (
          <li key={n} className="flex items-center gap-2">
            <span aria-hidden className="text-ink-muted shrink-0">•</span>
            <input
              ref={(el) => {
                inputs.current[n] = el;
              }}
              className="pb-input pb-input-sm min-w-0 flex-1"
              aria-label={`รายละเอียดที่ ${n + 1}`}
              maxLength={300}
              value={d}
              placeholder="เช่น ดอกกุหลาบขาว 600 ดอก"
              onChange={(e) => onChange(details.map((x, i) => (i === n ? e.target.value : x)))}
              onKeyDown={(e) => {
                // Enter starts the next line, as in a list
                if (e.key === 'Enter') {
                  e.preventDefault();
                  add();
                }
              }}
            />
            <button type="button" onClick={() => onChange(details.filter((_, i) => i !== n))} aria-label="ลบรายละเอียด" title="ลบรายละเอียด" className="p-1.5 rounded-full text-ink-muted hover:text-rose-600 hover:bg-rose-50 shrink-0">
              <X className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" onClick={add} className={link}>
          <Plus className="w-4 h-4" /> เพิ่มรายละเอียด
        </button>
        {canShowRows && (
          <button type="button" onClick={fromJob} className={link}>
            <RefreshCw className="w-4 h-4" /> ดึงรายการจากโปรเจ็กต์ใหม่
          </button>
        )}
      </div>
    </div>
  );
}
