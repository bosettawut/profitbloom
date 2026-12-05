import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, FileText, Save, Trash2, X } from 'lucide-react';
import { api, quoteChangeOf, type Project, type ProjectStatus, type SavedProject, type User } from '../../lib/api';
import { health, learnings } from '../../lib/decision';
import { PROJECT_TYPES, rulesOf, toJob } from '../../lib/job';
import { statusPill, struck } from '../ProjectItem';
import { HealthPanel, RiskList } from './HealthPanel';
import { useCategoryPrompt } from './CategoryPrompt';
import { useQuoteChangePrompt } from './QuoteChangePrompt';
import { CostsStage } from './CostsStage';
import { SimulateStage } from './SimulateStage';
import { DeliverStage } from './DeliverStage';
import { ReviewStage } from './ReviewStage';
import { CustomerPicker } from '../CustomerPicker';
import { useCustomerContactPrompt, useCustomerRenamePrompt, type LinkedCustomer } from '../CustomerContactPrompt';
import { DateField } from '../DateField';
import { useLeaveGuard } from '../../lib/leave';
import { PROJECT_STATUS_OPTIONS, projectStatusBlock, StatusDialog } from '../StatusDialog';

export type Stage = 'check' | 'quote' | 'simulate' | 'deliver' | 'review';

const STAGES: Array<{ id: Stage; step: string; title: string; hint: string }> = [
  { id: 'check', step: '1', title: 'เช็คสุขภาพงาน', hint: 'Pre-check' },
  { id: 'quote', step: '2', title: 'ต้นทุนและราคา', hint: 'Build Quote' },
  { id: 'simulate', step: '3', title: 'จำลองสถานการณ์', hint: 'Simulate' },
  { id: 'deliver', step: '4', title: 'ติดตามต้นทุนจริง', hint: 'Deliver' },
  { id: 'review', step: '5', title: 'สรุปหลังงาน', hint: 'Review' },
];



interface Props {
  project: Project;
  user: User;
  onBack: () => void;
  onUpdate: (p: Project & { updateCustomer?: boolean; confirmQuoteChange?: boolean }) => Promise<SavedProject>;
  onDelete: (id: string) => Promise<void>;
  onCreateQuote: (p: Project) => void;
  /** opens the quote tied to this job */
  onOpenQuote: (quoteId: string) => void;
  startStage?: Stage;
}

export function JobWorkspace({ project, user, onBack, onUpdate, onDelete, onCreateQuote, onOpenQuote, startStage }: Props) {
  const [draft, setDraft] = useState<Project>(project);
  const [stage, setStage] = useState<Stage>(startStage ?? (['approved', 'completed'].includes(project.status) ? 'deliver' : 'check'));
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [quoteCheck, setQuoteCheck] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [history, setHistory] = useState<Project[]>([]);

  useEffect(() => setDraft(project), [project]);
  useEffect(() => {
    api.projects().then(setHistory).catch(() => {});
  }, []);

  const rules = useMemo(() => rulesOf(user), [user]);
  const job = useMemo(() => toJob(draft), [draft]);
  const h = useMemo(() => health(job, rules), [job, rules]);
  const lessons = useMemo(() => learnings(history.filter((p) => p.reviewApplied && p.id !== draft.id).map(toJob)), [history, draft.id]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(project);
  /** what the save buttons say: the job's quote changes with it (its customer, name and date, and a tied quote's lines), so the button says so */
  const saveLabel = project.quote ? 'บันทึกและอัปเดตใบเสนอราคา' : 'บันทึกการเปลี่ยนแปลง';

  const patch = (p: Partial<Project>) => setDraft((d) => ({ ...d, ...p }));
  const flash = (t: string) => {
    setToast(t);
    setTimeout(() => setToast(''), 3000);
  };

  const contactPrompt = useCustomerContactPrompt();
  const renamePrompt = useCustomerRenamePrompt();
  /** the job's customer as saved (or the one picked since), under its name then: typing over the name later asks on saving */
  const linked = useRef<LinkedCustomer | null>(null);
  useEffect(() => {
    linked.current = project.customerId ? { id: project.customerId, name: project.client } : null;
  }, [project.customerId, project.client]);
  const categoryPrompt = useCategoryPrompt();
  const quoteChangePrompt = useQuoteChangePrompt();

  const save = async (override?: Partial<Project>) => {
    if (!draft.title.trim()) return flash('กรุณากรอกชื่องาน');
    // filled-in cost rows with no category: a dialog asks whether to go back and choose (on the costs tab), or to save all the same
    if (!(await categoryPrompt.ask(draft.costItems, 'บันทึกเลย'))) {
      setStage('quote');
      return false;
    }
    const choice = await renamePrompt.ask(linked.current, draft.customerId, draft.client);
    if (choice === null) return false;
    const contact = (p: Project) => ({ customerId: p.customerId, name: p.client, phone: p.phone, email: p.email });
    const updateCustomer = await contactPrompt.ask({ ...contact(draft), customerId: choice.customerId }, contact(project));
    if (updateCustomer === null) return false;
    const send = (confirmQuoteChange = false) => onUpdate({ ...draft, ...override, ...choice, updateCustomer, ...(confirmQuoteChange ? { confirmQuoteChange } : {}) });
    setSaving(true);
    try {
      let saved: SavedProject;
      try {
        saved = await send();
      } catch (err) {
        // the job's quote is already with the customer and this save would change it: nothing was saved, and the user decides
        const change = quoteChangeOf(err);
        if (!change) throw err;
        setSaving(false);
        if (!(await quoteChangePrompt.ask(change))) return false;
        setSaving(true);
        saved = await send(true);
      }
      flash(
        saved.quoteUpdated && saved.quote
          ? project.status === 'rejected' && saved.status === 'quote_created'
            ? `บันทึกแล้ว ใบเสนอราคา ${saved.quote.code} เปลี่ยนตามราคาใหม่ สถานะกลับเป็น "สร้างใบเสนอราคาแล้ว" รอส่งใหม่`
            : `บันทึกแล้ว ใบเสนอราคา ${saved.quote.code} เปลี่ยนตามแล้ว`
          : 'บันทึกแล้ว',
      );
      return true;
    } catch (err) {
      flash((err as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  // any way off the page asks first while a change is unsaved (the back button here, the menu, the browser's back button)
  const leave = useLeaveGuard(() => (dirty ? 'มีการแก้ไขที่ยังไม่บันทึก ออกจากหน้านี้เลยหรือไม่?' : ''));
  const back = onBack;

  const remove = async () => {
    if (!window.confirm(`ลบงาน "${project.title}" ใช่หรือไม่?`)) return;
    // the job is gone with whatever was changed on it: nothing to ask on the way out
    leave.pass();
    try {
      await onDelete(project.id);
      onBack();
    } catch (err) {
      leave.stay();
      flash((err as Error).message);
    }
  };

  /** Quote Health Check runs before every quote. */
  const startQuote = () => setQuoteCheck(true);
  /** the job already has its quote: unsaved changes are saved first, so the quote that opens is up to date */
  const openQuote = async () => {
    if (!project.quote) return;
    if (dirty && !(await save())) return;
    leave.pass();
    onOpenQuote(project.quote.id);
  };
  const continueToQuote = async () => {
    if (dirty && !(await save())) return;
    setQuoteCheck(false);
    leave.pass();
    onCreateQuote({ ...project, ...draft });
  };

  const infoField = (label: string, key: keyof Project, type = 'text') => (
    <div>
      <label className="pb-label">{label}</label>
      {type === 'date' ? (
        <DateField label={label} className="pb-input-sm" value={(draft[key] as string) ?? ''} onChange={(v) => patch({ [key]: v } as Partial<Project>)} clearable={false} />
      ) : (
        <input className="pb-input pb-input-sm" type={type} value={(draft[key] as string) ?? ''} onChange={(e) => patch({ [key]: e.target.value } as Partial<Project>)} />
      )}
    </div>
  );

  return (
    <div className="pb-framed p-5 md:p-10 pb-32 md:pb-28">
      {/* Header */}
      {/* the way back to the list, on a light purple pill so it is easy to find, apart from the page's solid purple buttons */}
      <button onClick={back} className="inline-flex items-center gap-2 rounded-full bg-[#EDE7F6] text-[#5E35B1] ring-1 ring-inset ring-[#C4B5FD] hover:bg-[#E3DAF3] hover:text-[#4527A0] pl-3.5 pr-[1.125rem] py-[0.5625rem] text-base font-medium mb-4 transition-colors">
        <ArrowLeft className="w-5 h-5" /> โปรเจ็กต์ทั้งหมด
      </button>
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-6">
        <div className="min-w-0">
          <p className="text-sm text-ink-muted">{draft.code} · {draft.projectType}</p>
          <h1 className={`text-2xl md:text-[1.75rem] font-semibold text-ink tracking-tight truncate ${struck(project.status)}`}>{draft.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* the status is chosen in the same dialog as on the projects list; it is saved with the rest of the page */}
          <button
            type="button"
            onClick={() => setStatusOpen(true)}
            aria-label="สถานะงาน"
            title="เปลี่ยนสถานะ"
            className={`self-stretch inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ${statusPill(draft.status)}`}
          >
            {PROJECT_STATUS_OPTIONS.find((o) => o.id === draft.status)?.name ?? draft.statusText}
            <ChevronDown className="w-4 h-4 opacity-60" aria-hidden />
          </button>
          {/* while something is unsaved, saving it is the main thing to do here, beside the quote */}
          {dirty && (
            <>
              <button onClick={() => setDraft(project)} disabled={saving} className="pb-btn-secondary !py-2 disabled:opacity-60">
                <X className="w-4 h-4" /> ยกเลิกการแก้ไข
              </button>
              <button onClick={() => save()} disabled={saving} className="pb-btn-primary !py-2 disabled:opacity-60">
                <Save className="w-4 h-4" /> {saving ? 'กำลังบันทึก...' : saveLabel}
              </button>
            </>
          )}
          {project.quote ? (
            <button onClick={openQuote} disabled={saving} title={`${project.quote.code} · ${project.quote.statusText}`} className={`${dirty ? 'pb-btn-secondary' : 'pb-btn-primary'} !py-2 disabled:opacity-60`}>
              <FileText className="w-4 h-4" /> เปิดใบเสนอราคา
            </button>
          ) : (
            <button onClick={startQuote} className={`${dirty ? 'pb-btn-secondary' : 'pb-btn-primary'} !py-2`}>
              <FileText className="w-4 h-4" /> สร้างใบเสนอราคา
            </button>
          )}
          <button onClick={remove} aria-label="ลบงาน" title="ลบงาน" className="p-2.5 rounded-full text-ink-muted hover:text-rose-600 hover:bg-rose-50">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Journey: one job, five steps, one set of data */}
      <nav className="no-scrollbar flex gap-2 overflow-x-auto -mx-1 px-1 pb-1 mb-6" aria-label="ขั้นตอนของงาน">
        {STAGES.map((s) => (
          <button
            key={s.id}
            onClick={() => setStage(s.id)}
            aria-current={stage === s.id ? 'step' : undefined}
            className={`shrink-0 flex items-center gap-2.5 pl-2 pr-4 py-2 rounded-full transition-colors ${
              stage === s.id ? 'bg-white shadow-card text-ink' : 'text-ink-muted hover:text-ink hover:bg-white/60'
            }`}
          >
            <span className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center ${stage === s.id ? 'bg-[#673AB7] text-white' : 'bg-[#F1F0F5]'}`}>{s.step}</span>
            <span className="text-sm font-medium whitespace-nowrap">{s.title}</span>
            <span className="hidden 2xl:inline text-xs text-ink-muted whitespace-nowrap">{s.hint}</span>
          </button>
        ))}
      </nav>

      {stage === 'check' && (
        <div className="grid xl:grid-cols-[1.4fr_1fr] gap-5">
          <HealthPanel h={h} budget={draft.budget} />
          <div className="pb-card p-5 md:p-6 space-y-3 self-start">
            <h3 className="text-base md:text-lg font-semibold text-ink">ข้อมูลงาน</h3>
            {infoField('ชื่องาน', 'title')}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="pb-label">ประเภทงาน</label>
                <select className="pb-input pb-input-sm" value={draft.projectType} onChange={(e) => patch({ projectType: e.target.value })}>
                  {PROJECT_TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
              </div>
              {infoField('วันที่จัดงาน', 'eventDate', 'date')}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="pb-label">ลูกค้า</label>
                <CustomerPicker
                  className="pb-input pb-input-sm"
                  value={draft.client}
                  placeholder="ชื่อหน่วยงาน/ชื่อบริษัท/ชื่อลูกค้า"
                  onChange={(client) => patch({ client, customerId: null })}
                  onPick={(c) => {
                    linked.current = { id: c.id, name: c.name };
                    patch({ customerId: c.id, client: c.name, phone: c.phone, email: c.email });
                  }}
                />
              </div>
              {infoField('เบอร์โทร', 'phone', 'tel')}
            </div>
            {infoField('อีเมลลูกค้า', 'email', 'email')}
            <div>
              <label className="pb-label">หมายเหตุ</label>
              <textarea className="pb-input" rows={3} value={draft.notes} onChange={(e) => patch({ notes: e.target.value })} />
            </div>
            <button onClick={() => setStage('quote')} className="pb-btn-secondary w-full">แก้ต้นทุนและราคา →</button>
          </div>
        </div>
      )}
      {stage === 'quote' && <CostsStage draft={draft} patch={patch} rules={rules} h={h} lessons={lessons} />}
      {stage === 'simulate' && <SimulateStage draft={draft} job={job} rules={rules} patch={patch} />}
      {stage === 'deliver' && <DeliverStage draft={draft} job={job} rules={rules} patch={patch} />}
      {stage === 'review' && (
        <ReviewStage
          job={job}
          rules={rules}
          applied={draft.reviewApplied}
          onCheckFirst={() => setStage('deliver')}
          onApply={async () => {
            // the lessons are kept; the job is finished by its receipt (issued on the quote's page), not here
            if (await save({ reviewApplied: true })) flash('บันทึกบทเรียนแล้ว งานถัดไประบบจะช่วยเตือนให้เผื่อต้นทุน');
          }}
        />
      )}

      {/* Unsaved changes bar */}
      {dirty && (
        // on a phone the bar spans the screen and the save button takes the room left; on wider screens (sm and up) it sits centred under the page
        <div role="status" aria-label="มีการแก้ไขที่ยังไม่บันทึก" className="fixed bottom-24 md:bottom-6 left-3 right-3 sm:right-auto sm:left-1/2 sm:-translate-x-1/2 md:left-[calc(50%+var(--content-shift,8rem))] z-40 flex items-center gap-1 sm:gap-2 md:gap-3 bg-ink text-white rounded-full pl-2 sm:pl-4 md:pl-6 pr-2 py-2 shadow-soft-xl">
          <span className="hidden sm:inline text-base font-medium whitespace-nowrap">มีการแก้ไขที่ยังไม่บันทึก</span>
          <button onClick={() => setDraft(project)} disabled={saving} aria-label="ยกเลิกการแก้ไข" className="shrink-0 px-3 py-2 text-sm text-white/75 hover:text-white whitespace-nowrap disabled:opacity-60">
            <span className="sm:hidden">ยกเลิก</span>
            <span className="hidden sm:inline">ยกเลิกการแก้ไข</span>
          </button>
          <button onClick={() => save()} disabled={saving} className="flex-1 sm:flex-none min-w-0 inline-flex items-center justify-center gap-2 px-3 min-[360px]:px-4 sm:px-5 py-2.5 rounded-full bg-[#673AB7] hover:bg-[#5b32a3] text-white text-sm sm:text-base font-semibold leading-tight text-center sm:whitespace-nowrap shadow-[0_6px_16px_-6px_rgba(103,58,183,0.8)] disabled:opacity-60">
            {/* below 360px the icon makes way, so the label stays on one line */}
            <Save className="hidden min-[360px]:block w-4 h-4 shrink-0" />
            {saving ? 'กำลังบันทึก...' : saveLabel}
          </button>
        </div>
      )}

      {/* Quote Health Check */}
      {quoteCheck && (
        <div className="fixed inset-0 z-50 bg-[#221A33]/40 backdrop-blur-[2px] flex items-center justify-center p-4" onClick={() => setQuoteCheck(false)}>
          <div className="bg-white rounded-[24px] shadow-soft-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4 mb-1">
              <h3 className="text-lg font-semibold text-ink">Quote Health Check</h3>
              <button onClick={() => setQuoteCheck(false)} aria-label="ปิด" className="p-1.5 rounded-full text-ink-muted hover:bg-[#F1F0F5]"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-sm text-ink-muted mb-4">ตรวจความเสี่ยงก่อนส่งใบเสนอราคา</p>
            <div className="grid grid-cols-2 gap-2 mb-4 text-sm">
              {[
                ['ราคาขาย', h.price],
                ['ต้นทุนรวม', h.cost],
                ['กำไรคาดการณ์', h.profit],
              ].map(([l, v]) => (
                <div key={l as string} className="rounded-xl bg-[#F7F6FA] px-3 py-2">
                  <p className="text-xs text-ink-muted">{l as string}</p>
                  <p className="font-semibold text-ink">฿{Math.round(v as number).toLocaleString('th-TH')}</p>
                </div>
              ))}
              <div className="rounded-xl bg-[#F7F6FA] px-3 py-2">
                <p className="text-xs text-ink-muted">Margin</p>
                <p className="font-semibold text-ink">{h.margin.toFixed(1)}%</p>
              </div>
            </div>
            {h.risks.length > 0 && <p className="text-sm font-semibold text-rose-600 mb-2">ตรวจพบ {h.risks.length} จุดเสี่ยง</p>}
            <RiskList risks={h.risks} />
            <div className="mt-5 flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
              {h.risks.length > 0 && (
                <button onClick={continueToQuote} className="pb-btn-secondary">สร้างใบเสนอราคาต่อ</button>
              )}
              {h.risks.length > 0 ? (
                <button onClick={() => { setQuoteCheck(false); setStage('quote'); }} className="pb-btn-primary">แก้ไขก่อนส่ง</button>
              ) : (
                <button onClick={continueToQuote} className="pb-btn-primary">สร้างใบเสนอราคา</button>
              )}
            </div>
          </div>
        </div>
      )}

      {renamePrompt.node}
      {contactPrompt.node}
      {quoteChangePrompt.node}
      {statusOpen && (
        <StatusDialog
          title="เปลี่ยนสถานะโปรเจ็กต์"
          subject={draft.title}
          options={PROJECT_STATUS_OPTIONS}
          current={draft.status}
          // what can be chosen depends on the job as saved (its quote, its status), as the server decides on save
          blocked={(id) => (id === project.status ? null : projectStatusBlock(project)(id))}
          note={project.quote ? `ใบเสนอราคา ${project.quote.code} จะเปลี่ยนสถานะตามเมื่อบันทึก` : undefined}
          onPick={(id) => {
            patch({ status: id as ProjectStatus });
            setStatusOpen(false);
          }}
          onClose={() => setStatusOpen(false)}
        />
      )}
      {categoryPrompt.node}
      {toast && <div className="fixed top-5 left-1/2 -translate-x-1/2 bg-ink text-white px-5 py-3 rounded-full shadow-soft-xl z-50 animate-toast text-sm">{toast}</div>}
    </div>
  );
}
