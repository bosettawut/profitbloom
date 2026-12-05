import React from 'react';

/**
 * The tick that puts the shop's signature on this quote or receipt, as a row beside its dates. Without a signature in
 * Settings there is nothing to put, so it cannot be ticked and says where to add one.
 */
export function SignatureTick({
  has,
  checked,
  disabled = false,
  onChange,
}: {
  /** whether the shop has a signature in Settings */
  has: boolean;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="grid grid-cols-[8.5rem_minmax(0,1fr)] items-start gap-3">
      <span className="text-sm font-medium text-ink py-1">ลายเซ็น</span>
      <div className="py-1">
        <label className={`inline-flex items-center gap-2 text-sm ${has ? 'text-ink cursor-pointer' : 'text-ink-muted'}`}>
          <input
            type="checkbox"
            checked={has && checked}
            disabled={disabled || !has}
            onChange={(e) => onChange(e.target.checked)}
            className="w-4 h-4 accent-[#673AB7]"
          />
          ใส่ลายเซ็นของร้าน
        </label>
        {!has && <p className="text-xs text-ink-muted mt-1">ยังไม่มีรูปลายเซ็น เพิ่มได้ที่หน้าตั้งค่า</p>}
      </div>
    </div>
  );
}
