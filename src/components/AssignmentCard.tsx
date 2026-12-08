import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { GraduationCap, MapPin, Share2, Clock, CalendarDays, ShieldCheck, Users, ArrowUpRight, Navigation } from 'lucide-react';

/* eslint-disable @typescript-eslint/no-explicit-any, react-refresh/only-export-components */

/** Start downloading the details page code before the tap lands (same chunk the router lazy-loads). */
export const preloadAssignmentDetail = () => { void import('@/pages/AssignmentDetail'); };

const inr = (n: number) => Number(n).toLocaleString('en-IN');

/** The saved, sequential code from the database (e.g. SC000123). */
export const assignmentCode = (a: any): string => a?.assignment_code || '';

/** Number of calendar days on site (inclusive); falls back to null if dates are missing. */
export function assignmentDays(a: any): number | null {
  const start = a.start_date || a.audit_date;
  const end = a.end_date || a.audit_date;
  if (!start || !end) return null;
  const ms = new Date(end).getTime() - new Date(start).getTime();
  return Math.max(1, Math.round(ms / 86_400_000) + 1);
}

/** Pay as { amount, unit } for the headline figure. */
export function payParts(a: any): { amount: string; unit: string } {
  const type = a.rate_type || 'fixed';
  const rate = Number(a.rate_amount ?? a.fees ?? 0);
  if (type === 'per_day') {
    const lo = Number(a.budget_min || 0);
    const hi = Number(a.budget_max || 0);
    return { amount: lo && hi && hi !== lo ? `₹${inr(lo)}–${inr(hi)}` : `₹${inr(rate)}`, unit: 'per day' };
  }
  if (type === 'per_month') return { amount: `₹${inr(rate)}`, unit: 'per month' };
  return { amount: `₹${inr(Number(a.fees || 0))}`, unit: 'fixed fee' };
}

/** The pay chip: "Rs. 700-800 Man Day", "Rs. 25,000 / Month" or "Rs. 6,000 Fixed". */
export function payLabel(a: any): string {
  const type = a.rate_type || 'fixed';
  const rate = Number(a.rate_amount ?? a.fees ?? 0);
  if (type === 'per_day') {
    const lo = Number(a.budget_min || 0);
    const hi = Number(a.budget_max || 0);
    return lo && hi && hi !== lo ? `Rs. ${inr(lo)}-${inr(hi)} Man Day` : `Rs. ${inr(rate)} Man Day`;
  }
  if (type === 'per_month') return `Rs. ${inr(rate)} / Month`;
  return `Rs. ${inr(Number(a.fees || 0))} Fixed`;
}

const TONES: Record<string, string> = {
  indigo: 'bg-indigo-100 text-indigo-700',
  green: 'bg-emerald-100 text-emerald-700',
  amber: 'bg-amber-100 text-amber-700',
  slate: 'bg-slate-200 text-slate-600',
};

export function AssignmentCard({
  a, onOpen, statusLabel, statusTone = 'indigo', showClient = false, footer,
}: {
  a: any;
  onOpen: (job: any) => void;
  /** Optional status chip, e.g. "Upcoming" or "Completed". */
  statusLabel?: string;
  statusTone?: 'indigo' | 'green' | 'amber' | 'slate';
  /** Show the client and branch (only for jobs allotted to the viewer). */
  showClient?: boolean;
  /** Optional extra row under the card (e.g. a Withdraw button). */
  footer?: React.ReactNode;
}) {
  const days = assignmentDays(a);
  const seats = Number(a.resources_required) || 1;
  const pay = payParts(a);
  const type = a.rate_type || 'fixed';
  const accent = type === 'per_day' ? 'bg-indigo-600' : type === 'per_month' ? 'bg-violet-600' : 'bg-emerald-600';

  const openMap = () => {
    // Open jobs: city/state only. Allotted jobs carry the full address.
    const q = encodeURIComponent(showClient && a.address ? [a.address, a.city, a.state, a.pincode].filter(Boolean).join(', ') : [a.city, a.state].filter(Boolean).join(', '));
    window.open(`https://www.google.com/maps/search/?api=1&query=${q}`, '_blank', 'noopener,noreferrer');
  };

  const share = async () => {
    const url = `${window.location.origin}/assignment/${a.id}`;
    const text = `${a.audit_type} in ${a.city}, ${a.state} on StockCheck360 Audit Flow`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'StockCheck360 Audit Flow', text, url });
      } else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        toast.success('Link copied');
      }
    } catch {
      /* share sheet dismissed */
    }
  };

  return (
    <article className="group relative flex w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-white/60 bg-white/55 shadow-[0_8px_32px_rgba(67,56,202,0.12)] backdrop-blur-xl backdrop-saturate-150 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/70 hover:shadow-[0_12px_40px_rgba(67,56,202,0.2)]">
      <div className={`h-1.5 w-full ${accent} opacity-90`} />

      <div className="flex flex-1 flex-col p-4">
        {/* Title + code */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              {a.industry || 'Confidential client'}
            </p>
            <h3 className="mt-0.5 break-words text-base font-semibold leading-snug text-slate-900">{a.audit_type}</h3>
            {showClient && a.client_name && (
              <p className="mt-0.5 break-words text-sm text-slate-700">{a.client_name}{a.branch_name ? ` · ${a.branch_name}` : ''}</p>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <span className="rounded-md border border-dashed border-slate-400/60 bg-white/40 px-2 py-1 font-mono text-xs text-slate-600">
              {assignmentCode(a)}
            </span>
            {statusLabel && (
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${TONES[statusTone]}`}>{statusLabel}</span>
            )}
          </div>
        </div>

        {/* Location */}
        <div className="mt-2 flex items-center gap-1.5 text-sm text-slate-700">
          <MapPin className="h-4 w-4 shrink-0 text-indigo-600" />
          <span className="break-words">{a.city}, {a.state}</span>
        </div>

        {/* Pay */}
        <div className="mt-3 flex items-end gap-2 rounded-xl border border-white/70 bg-white/50 px-3 py-1.5 shadow-inner">
          <span className="text-xl font-bold tracking-tight text-slate-900">{pay.amount}</span>
          <span className="pb-1 text-sm text-slate-500">{pay.unit}</span>
        </div>

        {/* Facts */}
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div className="flex items-start gap-2">
            <CalendarDays className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <div>
              <dt className="text-xs text-slate-500">Starts</dt>
              <dd className="font-medium text-slate-900">{a.audit_date ? format(new Date(a.audit_date), 'd MMM yyyy') : 'TBA'}</dd>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <div>
              <dt className="text-xs text-slate-500">Duration</dt>
              <dd className="font-medium text-slate-900">
                {days ? `${days} ${days === 1 ? 'day' : 'days'}` : a.duration || 'Flexible'}
              </dd>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <div className="min-w-0">
              <dt className="text-xs text-slate-500">Eligibility</dt>
              <dd className="break-words font-medium text-slate-900">{a.qualification_required || 'Open to all'}</dd>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Users className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <div>
              <dt className="text-xs text-slate-500">Team size</dt>
              <dd className="font-medium text-slate-900">{seats === 1 ? 'Solo' : `${seats} auditors`}</dd>
            </div>
          </div>
        </dl>

        {/* Actions */}
        <div className="mt-3 flex items-center gap-2 border-t border-white/60 pt-3">
          <Button
            className="h-9 min-w-0 flex-1 rounded-lg bg-indigo-600/90 px-3 text-sm font-semibold shadow-md shadow-indigo-500/30 hover:bg-indigo-600"
            onClick={() => onOpen(a)}
            onMouseEnter={preloadAssignmentDetail}
            onTouchStart={preloadAssignmentDetail}
            onFocus={preloadAssignmentDetail}
          >
            View details <ArrowUpRight className="ml-1.5 h-4 w-4" />
          </Button>
          <Button
            variant="outline" size="icon" aria-label="Show on map" title="Show on map"
            className="h-9 w-9 shrink-0 rounded-lg border-white/70 bg-white/50 text-slate-700 backdrop-blur hover:bg-white/80"
            onClick={openMap}
          >
            <Navigation className="h-4 w-4" />
          </Button>
          <Button
            variant="outline" size="icon" aria-label="Share" title="Share with a friend"
            className="h-9 w-9 shrink-0 rounded-lg border-white/70 bg-white/50 text-slate-700 backdrop-blur hover:bg-white/80"
            onClick={share}
          >
            <Share2 className="h-4 w-4" />
          </Button>
        </div>

        <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Managed by StockCheck360
        </p>
        {footer}
      </div>
    </article>
  );
}