import React, { useRef, useState } from 'react';
import { api, type Customer } from '../lib/api';

/** the contact details on a project or quote that is about to be saved */
export interface TypedContact {
  /** the customer picked from the list, if one was */
  customerId: string | null;
  name: string;
  phone: string;
  email: string;
  /** a quote's days of credit, and what it says for the customer's paperwork (a project has none of these) */
  creditDays?: number;
  address?: string;
  taxId?: string;
  branch?: string;
}

interface Difference {
  label: string;
  kept: string;
  typed: string;
}

const samePhone = (a: string, b: string) => a.replace(/\D/g, '') === b.replace(/\D/g, '');
const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** the same text, however it is spaced or broken into lines */
const sameText = (a: string, b: string) => a.replace(/\s+/g, ' ').trim() === b.replace(/\s+/g, ' ').trim();

/** what the customer's record says differently; a field the customer has empty is not a difference (it is simply filled in) */
function differences(customer: Customer, typed: TypedContact): Difference[] {
  const out: Difference[] = [];
  if (typed.phone.trim() && customer.phone && !samePhone(typed.phone, customer.phone)) out.push({ label: 'เบอร์โทรศัพท์', kept: customer.phone, typed: typed.phone.trim() });
  if (typed.email.trim() && customer.email && !sameEmail(typed.email, customer.email)) out.push({ label: 'อีเมล', kept: customer.email, typed: typed.email.trim() });
  const credit = typed.creditDays ?? 0;
  if (credit > 0 && customer.creditDays > 0 && credit !== customer.creditDays) out.push({ label: 'เครดิต', kept: `${customer.creditDays} วัน`, typed: `${credit} วัน` });
  for (const [label, mine, kept] of [
    ['ที่อยู่', typed.address, customer.address],
    ['เลขประจำตัวผู้เสียภาษี', typed.taxId, customer.taxId],
    ['สำนักงาน/สาขา', typed.branch, customer.branch],
  ] as const) {
    const value = (mine ?? '').trim();
    if (value && kept?.trim() && !sameText(value, kept)) out.push({ label, kept: kept.trim(), typed: value });
  }
  return out;
}

/**
 * Before saving a project or quote: when its phone number or email (or a quote's days of credit, address, tax id or
 * office/branch) differs from what the customer's record holds, asks whether the customer should be updated or the
 * new details are for this job only.
 *
 * `ask` resolves to true (update the customer), false (this job only, or nothing to ask) or
 * null (the dialog was closed: do not save). Pass `unchangedFrom` when editing, so a document whose
 * contact details were left as they were does not ask again every time it is saved.
 */
export function useCustomerContactPrompt() {
  const [open, setOpen] = useState<{ customer: Customer; diffs: Difference[] } | null>(null);
  const answer = useRef<(value: boolean | null) => void>(() => {});

  const ask = async (typed: TypedContact, unchangedFrom?: TypedContact): Promise<boolean | null> => {
    if (
      unchangedFrom && unchangedFrom.customerId === typed.customerId && unchangedFrom.name === typed.name && unchangedFrom.phone === typed.phone && unchangedFrom.email === typed.email &&
      (unchangedFrom.creditDays ?? 0) === (typed.creditDays ?? 0) && (unchangedFrom.address ?? '') === (typed.address ?? '') &&
      (unchangedFrom.taxId ?? '') === (typed.taxId ?? '') && (unchangedFrom.branch ?? '') === (typed.branch ?? '')
    ) return false;
    let customers: Customer[];
    try {
      customers = await api.customers();
    } catch {
      return false; // the save itself will report a lost connection
    }
    const name = typed.name.trim().toLowerCase();
    // a name typed without picking is matched to a customer by the server the same way
    const customer = typed.customerId ? customers.find((c) => c.id === typed.customerId) : name ? customers.find((c) => c.name.trim().toLowerCase() === name) : undefined;
    const diffs = customer ? differences(customer, typed) : [];
    if (!customer || diffs.length === 0) return false;
    return new Promise((resolve) => {
      answer.current = (value) => {
        setOpen(null);
        resolve(value);
      };
      setOpen({ customer, diffs });
    });
  };

  const node = open ? (
    <div className="fixed inset-0 z-50 bg-[#221A33]/40 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={() => answer.current(null)}>
      <div role="dialog" aria-modal="true" aria-label="อัปเดตข้อมูลลูกค้า" className="bg-white rounded-[24px] shadow-soft-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-semibold text-ink mb-1">{open.diffs.every((d) => d.label === 'เบอร์โทรศัพท์' || d.label === 'อีเมล') ? 'ข้อมูลติดต่อไม่ตรงกับที่จำไว้' : 'ข้อมูลลูกค้าไม่ตรงกับที่จำไว้'}</h3>
        <p className="text-sm text-ink-muted mb-4">
          ข้อมูลที่กรอกต่างจากที่บันทึกไว้ของ <span className="font-medium text-ink">{open.customer.name}</span> ต้องการให้จำข้อมูลใหม่กับลูกค้ารายนี้ด้วยหรือไม่
        </p>
        <div className="space-y-3">
          {open.diffs.map((d) => (
            <div key={d.label} className="rounded-2xl bg-[#F7F6FA] p-4 text-sm">
              <p className="pb-label">{d.label}</p>
              <p className="text-ink-muted break-words">ที่จำไว้: {d.kept}</p>
              <p className="text-ink font-medium break-words">ที่กรอก: {d.typed}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-ink-muted mt-4">โปรเจ็กต์และใบเสนอราคาเก่าของลูกค้ารายนี้จะไม่ถูกแก้</p>
        <div className="flex flex-col sm:flex-row gap-2 justify-end mt-6">
          <button type="button" onClick={() => answer.current(false)} className="pb-btn-secondary">ใช้กับงานนี้เท่านั้น</button>
          <button type="button" onClick={() => answer.current(true)} className="pb-btn-primary">อัปเดตข้อมูลลูกค้า</button>
        </div>
      </div>
    </div>
  ) : null;

  return { ask, node };
}

/** the customer a project or quote was tied to when it was opened or when it was picked, under the name it had then */
export interface LinkedCustomer {
  id: string;
  name: string;
}

/** what a save sends about its customer: which one (null: the server matches the name or adds a customer), and whether that one takes the name typed */
export interface CustomerChoice {
  customerId: string | null;
  renameCustomer: boolean;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Before saving a project or quote: when the customer's name was typed over after a customer was picked (or the record
 * was opened with one), asks whether it is that customer under a new name (their record takes the name; their older
 * jobs and quotes keep theirs) or another customer: a new one, or the one already listed under that name.
 *
 * `ask` resolves to the customer the save should send, or null (closed or cancelled: do not save). Nothing is asked
 * when no customer was linked, when one is still picked, or when the name typed is the linked customer's again.
 */
export function useCustomerRenamePrompt() {
  const [open, setOpen] = useState<{ linked: LinkedCustomer; to: string; other: Customer | null } | null>(null);
  const answer = useRef<(value: CustomerChoice | null) => void>(() => {});

  const ask = async (linked: LinkedCustomer | null, customerId: string | null, name: string): Promise<CustomerChoice | null> => {
    const typed = name.trim();
    if (customerId || !linked || !typed) return { customerId, renameCustomer: false };
    if (sameName(typed, linked.name)) return { customerId: linked.id, renameCustomer: false };
    let customers: Customer[] = [];
    try {
      customers = await api.customers();
    } catch {
      // the save itself will report a lost connection
    }
    const other = customers.find((c) => c.id !== linked.id && sameName(c.name, typed)) ?? null;
    return new Promise((resolve) => {
      answer.current = (value) => {
        setOpen(null);
        resolve(value);
      };
      setOpen({ linked, to: typed, other });
    });
  };

  const node = open ? (
    <div className="fixed inset-0 z-50 bg-[#221A33]/40 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={() => answer.current(null)}>
      <div role="dialog" aria-modal="true" aria-label="เปลี่ยนชื่อลูกค้า" className="bg-white rounded-[24px] shadow-soft-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-lg font-semibold text-ink mb-1">เปลี่ยนชื่อลูกค้า</h3>
        <p className="text-sm text-ink-muted mb-4">ชื่อลูกค้าที่กรอกต่างจากลูกค้าที่เลือกไว้ ต้องการให้เป็นลูกค้าคนเดิมที่เปลี่ยนชื่อ หรือเป็นลูกค้าคนอื่น</p>
        <div className="rounded-2xl bg-[#F7F6FA] p-4 text-sm">
          <p className="text-ink-muted break-words">ชื่อเดิม: {open.linked.name}</p>
          <p className="text-ink font-medium break-words">ชื่อใหม่: {open.to}</p>
        </div>
        {open.other && (
          <p className="text-sm text-ink mt-3">มีลูกค้าชื่อ <span className="font-medium">{open.other.name}</span> อยู่ในรายชื่อแล้ว</p>
        )}
        <p className="text-xs text-ink-muted mt-4">เปลี่ยนชื่อลูกค้าเดิมแล้ว โปรเจ็กต์และใบเสนอราคาเก่าของลูกค้ารายนี้ยังใช้ชื่อเดิม</p>
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 justify-end mt-6">
          <button type="button" onClick={() => answer.current(null)} className="pb-btn-secondary">ยกเลิก</button>
          <button type="button" onClick={() => answer.current({ customerId: open.other?.id ?? null, renameCustomer: false })} className="pb-btn-secondary">
            {open.other ? `ใช้ลูกค้า ${open.other.name} ที่มีอยู่` : 'สร้างเป็นลูกค้าใหม่'}
          </button>
          <button type="button" onClick={() => answer.current({ customerId: open.linked.id, renameCustomer: true })} className="pb-btn-primary">เปลี่ยนชื่อลูกค้าเดิม</button>
        </div>
      </div>
    </div>
  ) : null;

  return { ask, node };
}
