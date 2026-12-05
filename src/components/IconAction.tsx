import React from 'react';
import type { LucideIcon } from 'lucide-react';

/**
 * One of the actions in the icon row beside a quote's or a receipt's total: its icon in a light purple circle
 * (light red for one that undoes something), its name under it in the same colour.
 */
export function IconAction({
  icon: Icon,
  tone = 'purple',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; tone?: 'purple' | 'red' }) {
  const red = tone === 'red';
  return (
    <button
      type="button"
      {...props}
      className={`group flex flex-col items-center gap-1.5 min-w-[4.5rem] px-2 py-2 rounded-2xl text-xs font-medium transition-colors disabled:opacity-60 ${
        red ? 'text-rose-600' : 'text-[#5E35B1]'
      } ${className}`}
    >
      <span
        className={`flex items-center justify-center w-11 h-11 rounded-full ring-1 ring-inset transition-colors ${
          red
            ? 'bg-rose-50 ring-rose-200 text-rose-600 group-hover:bg-rose-100 group-disabled:group-hover:bg-rose-50'
            : 'bg-[#EDE7F6] ring-[#D1C4E9] text-[#673AB7] group-hover:bg-[#E3DAF3] group-disabled:group-hover:bg-[#EDE7F6]'
        }`}
      >
        <Icon className="w-[1.375rem] h-[1.375rem]" aria-hidden />
      </span>
      {children}
    </button>
  );
}
