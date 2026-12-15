import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { toast } from 'sonner';
import { DashboardLayout, auditorNavItems } from '@/components/DashboardLayout';
import { StepForm, Field, Grid, Chip, NumberStepper, ToggleCard, UploadBox, clearStepProgress, glass, inputCls, type FormStep } from '@/components/StepForm';
import { readDraft, clearDraft, writeDraft, useDraftAutosave, firstTimeThisSession } from '@/lib/formDraft';
import { AutoSavedNote } from '@/components/AutoSavedNote';
import { TermsCheckbox } from '@/components/TermsDialog';
import { TERMS_VERSION } from '@/lib/terms';
import { cn } from '@/lib/utils';

const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar',
  'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka',
  'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

const COMPETENCIES_LIST = [
  'Assets Verification', 'Stock Audits', 'Accounting & Bookkeeping', 'Financial Reporting & Finalization',
  'MIS Reporting & Dashboards', 'Accounts Payable (AP) Management', 'Accounts Receivable (AR) Management',
  'Bank Reconciliation & Cash Management', 'Fixed Assets Accounting & FAR Management', 'Inventory Accounting & Valuation',
  'Costing & Management Accounting', 'Budgeting, Forecasting & FP&A', 'Virtual CFO / Finance Leadership',
  'Working Capital & Cashflow Optimization', 'Taxation – GST Compliance & Advisory', 'Taxation – TDS/TCS Compliance & Advisory',
  'Direct Tax Compliance & Tax Audit Support', 'Bank Audits – Stock, Receivables & DP Assessment',
  'Concurrent Audit (Banking Operations)', 'Statutory Audit Support & Audit Readiness', 'Internal Audit, IFC & Risk Management',
  'SOP Drafting, Process Mapping & Controls Design', 'Compliance Management & Regulatory Reporting',
  'Payroll Processing & Statutory Payroll Compliance (PF/ESI/PT)', 'Treasury & Fund Management',
  'ERP/Accounting Software Implementation & Support', 'Data Analytics & Automation (Excel/VBA/Power Query/Power BI)',
  'Fraud Risk Assessment & Investigations Support', 'Due Diligence & Transaction Advisory',
  'Business Process Improvement & Lean Finance', 'Governance, Documentation & Policy Frameworks', 'Client Relationship & Engagement Management',
];

const QUICK_QUALIFICATIONS = ['CA', 'CMA', 'CS', 'B.Com', 'M.Com', 'MBA', 'CISA', 'DISA'];
const RADIUS_PRESETS = [25, 50, 100, 250, 500];

type FormData = {
  profile_photo_url: string; qualifications: string[]; gst_number: string; resume_url: string;
  experience_years: number; address: string; base_city: string; base_state: string; preferred_states: string[];
  preferred_cities: string[]; willing_to_travel_radius: number; has_manpower: boolean; manpower_count: number;
  competencies: string[]; core_competency: string; has_smartphone: boolean; has_laptop: boolean; has_bike: boolean;
};

const EMPTY: FormData = {
  profile_photo_url: '', qualifications: [], gst_number: '', resume_url: '',
  experience_years: 0, address: '', base_city: '', base_state: '', preferred_states: [],
  preferred_cities: [], willing_to_travel_radius: 50, has_manpower: false, manpower_count: 0,
  competencies: [], core_competency: '', has_smartphone: false, has_laptop: false, has_bike: false,
};

const STEP_KEY = 'profile-setup';


export default function AuditorProfileSetup() {
  const { user, markProfileComplete } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [uploading, setUploading] = useState({ resume: false, profilePhoto: false });
  const [isLoaded, setIsLoaded] = useState(false);

  const [profileStatus, setProfileStatus] = useState<string | null>(null);
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  const [formData, setFormData] = useState<FormData>(EMPTY);
  const [qualificationInput, setQualificationInput] = useState('');
  const [compSearch, setCompSearch] = useState('');
  const [stateSearch, setStateSearch] = useState('');
  const [agreed, setAgreed] = useState(false);

  const draftKey = user?.id ? `profile-setup:${user.id}` : '';
  const legacyDraftKey = user?.id ? `auditor_draft_${user.id}` : '';
  const stepKey = user?.id ? `${STEP_KEY}:${user.id}` : STEP_KEY;
  const isEditable = (profileStatus !== 'approved' && profileStatus !== 'pending') || (profileStatus === 'approved' && isEditing);
  const set = <K extends keyof FormData>(k: K, v: FormData[K]) => setFormData((p) => ({ ...p, [k]: v }));

  /* Keep everything typed on this device (every field, plus the half-typed qualification),
     so a closed browser, a phone restart or a reload never loses it. */
  const draftValue = useMemo(() => ({ ...formData, _qi: qualificationInput }), [formData, qualificationInput]);
  const savedAt = useDraftAutosave(draftKey, draftValue, isLoaded && isEditable);

  const loadProfile = async () => {
    if (!user?.id) return;
    const { data } = await supabase.from('auditor_profiles').select('*').eq('user_id', user.id).maybeSingle();
    const db: any = data || {};
    const status: string | null = data ? (db.profile_status || 'unverified') : null;
    if (data) { setProfileStatus(status); setRejectionReason(db.rejection_reason ?? null); }

    // An unsent draft on this device wins over the saved copy (unless the saved copy is newer,
    // e.g. it was edited on another phone), but only while the profile can be edited.
    let local: any = null;
    let localAt = 0;
    if (status !== 'approved' && status !== 'pending') {
      const found = readDraft<any>(draftKey, legacyDraftKey);
      const dbAt = db.updated_at ? new Date(db.updated_at).getTime() : 0;
      if (found && !(dbAt && dbAt > found.savedAt)) { local = found.data; localAt = found.savedAt; }
    }
    const pick = (k: keyof FormData) => {
      // a value typed here counts even if it is empty or "off": the person may have cleared it on purpose
      if (local && local[k] !== undefined && local[k] !== null) return local[k];
      const d = db[k];
      return d !== undefined && d !== null ? d : EMPTY[k];
    };
    if (local && typeof local._qi === 'string') setQualificationInput(local._qi);
    if (local && localAt && firstTimeThisSession(`profile-setup-${user.id}`)) {
      toast.success('Welcome back. We kept what you had already filled in.');
    }
    setFormData({
      profile_photo_url: pick('profile_photo_url'), qualifications: pick('qualifications'), gst_number: pick('gst_number'),
      resume_url: pick('resume_url'), experience_years: Number(pick('experience_years')) || 0, address: pick('address'),
      base_city: pick('base_city'), base_state: pick('base_state'), preferred_states: pick('preferred_states'),
      preferred_cities: pick('preferred_cities'), willing_to_travel_radius: Number(pick('willing_to_travel_radius')) || 0,
      has_manpower: !!pick('has_manpower'), manpower_count: Number(pick('manpower_count')) || 0,
      competencies: pick('competencies'), core_competency: pick('core_competency'),
      has_smartphone: !!pick('has_smartphone'), has_laptop: !!pick('has_laptop'), has_bike: !!pick('has_bike'),
    });
    setIsLoaded(true);
  };

  useEffect(() => { if (user?.id) loadProfile(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [user?.id]);

  /* ---------- uploads ---------- */
  const uploadFile = async (file: File, type: string) => {
    if (!user) return null;
    const key = type as keyof typeof uploading;
    setUploading((p) => ({ ...p, [key]: true }));
    const ext = file.name.split('.').pop();
    const fileName = `${user.id}/${type}_${Date.now()}.${ext}`;
    try {
      const up = supabase.storage.from('kyc-documents').upload(fileName, file, { upsert: true });
      const timeout = new Promise<any>((_, rej) => setTimeout(() => rej(new Error('Upload timed out. Connection is too slow.')), 30000));
      const { error } = await Promise.race([up, timeout]);
      if (error) throw error;
      return fileName;
    } catch (e: any) {
      toast.error(e.message || 'Upload failed');
      return null;
    } finally {
      setUploading((p) => ({ ...p, [key]: false }));
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, type: 'resume' | 'profilePhoto') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast.error('File too large. Please upload a file smaller than 5MB.'); return; }
    const path = await uploadFile(file, type);
    if (path) {
      setFormData((prev) => {
        const next = { ...prev, [type === 'resume' ? 'resume_url' : 'profile_photo_url']: path };
        // write straight away: the file is already uploaded, so never lose its path
        if (draftKey) writeDraft(draftKey, { ...next, _qi: qualificationInput });
        return next;
      });
      toast.success('File uploaded');
    }
  };

  const handleViewDocument = async (path: string) => {
    if (!path) return;
    try {
      if (path.startsWith('http')) { window.open(path, '_blank'); return; }
      const { data, error } = await supabase.storage.from('kyc-documents').createSignedUrl(path, 3600);
      if (error) throw error;
      if (data?.signedUrl) window.open(data.signedUrl, '_blank');
    } catch {
      toast.error('Could not open the file.');
    }
  };

  /* ---------- small helpers ---------- */
  const addQualification = (raw?: string) => {
    const q = (raw ?? qualificationInput).trim();
    if (!q) return;
    setFormData((p) => (p.qualifications.some((x) => x.toLowerCase() === q.toLowerCase()) ? p : { ...p, qualifications: [...p.qualifications, q] }));
    if (raw === undefined) setQualificationInput('');
  };
  const toggleQualification = (q: string) =>
    setFormData((p) => ({
      ...p,
      qualifications: p.qualifications.some((x) => x.toLowerCase() === q.toLowerCase())
        ? p.qualifications.filter((x) => x.toLowerCase() !== q.toLowerCase())
        : [...p.qualifications, q],
    }));

  const toggleCompetency = (comp: string) => {
    setFormData((p) => {
      if (p.competencies.includes(comp)) {
        const rest = p.competencies.filter((c) => c !== comp);
        return { ...p, competencies: rest, core_competency: p.core_competency === comp ? (rest[0] || '') : p.core_competency };
      }
      if (p.competencies.length >= 5) {
        setTimeout(() => toast.error('You can pick up to 5 skills. Remove one to add another.'), 0);
        return p;
      }
      return { ...p, competencies: [...p.competencies, comp], core_competency: p.core_competency || comp };
    });
  };

  const toggleState = (s: string) =>
    setFormData((p) => ({ ...p, preferred_states: p.preferred_states.includes(s) ? p.preferred_states.filter((x) => x !== s) : [...p.preferred_states, s] }));

  const filteredComps = useMemo(() => {
    const q = compSearch.trim().toLowerCase();
    return q ? COMPETENCIES_LIST.filter((c) => c.toLowerCase().includes(q)) : COMPETENCIES_LIST;
  }, [compSearch]);
  const filteredStates = useMemo(() => {
    const q = stateSearch.trim().toLowerCase();
    return q ? INDIAN_STATES.filter((s) => s.toLowerCase().includes(q)) : INDIAN_STATES;
  }, [stateSearch]);

  /* ---------- saving ---------- */
  const handleSaveDraft = async () => {
    if (!user) return;
    setSavingDraft(true);
    const { error } = await supabase.from('auditor_profiles').upsert({
      user_id: user.id, ...formData,
      profile_status: profileStatus === 'approved' || profileStatus === 'pending' ? 'pending' : 'draft',
    } as any, { onConflict: 'user_id' });
    setSavingDraft(false);
    if (error) { toast.error(error.message); return; }
    clearDraft(draftKey, legacyDraftKey);
    toast.success('Draft saved');
    if (profileStatus === 'approved') { setProfileStatus('pending'); setIsEditing(false); }
  };

  const recordTerms = async () => {
    if ((user as any)?.user_metadata?.terms_accepted_at) return;
    try { await supabase.auth.updateUser({ data: { terms_accepted_at: new Date().toISOString(), terms_version: TERMS_VERSION } }); } catch { /* not critical */ }
  };

  const handleSubmit = async () => {
    if (!user) return;
    setLoading(true);
    const { error } = await supabase.from('auditor_profiles').upsert({ user_id: user.id, ...formData, profile_status: 'pending' } as any, { onConflict: 'user_id' });
    setLoading(false);
    if (error) { toast.error(error.message); return; }
    await recordTerms();
    clearDraft(draftKey, legacyDraftKey);
    clearStepProgress(stepKey);
    toast.success('Profile submitted for approval');
    setProfileStatus('pending');
    setIsEditing(false);
    setAgreed(false);
    // The profile now exists: tell the app, then take the person to the jobs page to start applying.
    markProfileComplete();
    navigate('/auditor/available-jobs', { replace: true });
  };

  const busy = uploading.resume || uploading.profilePhoto;
  const ro = !isEditable;

  /* ---------- the five steps ---------- */
  const steps: FormStep[] = [
    {
      id: 'about', title: 'About you', short: 'About you', hint: 'Your photo, qualifications and experience.',
      content: () => (
        <div className="space-y-6">
          <Grid>
            <UploadBox label="Profile photo" hint="optional" accept="image/*" idleText="Tap to add a photo"
              uploading={uploading.profilePhoto} done={!!formData.profile_photo_url} disabled={ro}
              onFile={(e) => handleFileUpload(e, 'profilePhoto')} onView={() => handleViewDocument(formData.profile_photo_url)} />
            <div className="space-y-5">
              <Field label="Years of experience" required>
                <NumberStepper value={formData.experience_years} onChange={(v) => set('experience_years', v)} max={70} suffix="yrs" disabled={ro} />
              </Field>
              <Field label="GST number" hint="optional, if you have one">
                <Input value={formData.gst_number} onChange={(e) => set('gst_number', e.target.value.toUpperCase())} maxLength={15}
                  placeholder="22AAAAA0000A1Z5" disabled={ro} className={cn(inputCls, 'uppercase')} />
              </Field>
            </div>
          </Grid>

          <Field label="Qualifications" hint="tap the ones you have, or add your own">
            <div className="flex flex-wrap gap-2">
              {QUICK_QUALIFICATIONS.map((q) => (
                <Chip key={q} selected={formData.qualifications.some((x) => x.toLowerCase() === q.toLowerCase())} disabled={ro} onClick={() => toggleQualification(q)}>{q}</Chip>
              ))}
              {formData.qualifications.filter((q) => !QUICK_QUALIFICATIONS.some((x) => x.toLowerCase() === q.toLowerCase())).map((q) => (
                <Chip key={q} selected disabled={ro} onClick={() => toggleQualification(q)}>{q} ×</Chip>
              ))}
            </div>
            {!ro && (
              <div className="mt-2 flex gap-2">
                <Input value={qualificationInput} onChange={(e) => setQualificationInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addQualification(); } }}
                  placeholder="Something else? e.g. Diploma in Forensic Audit" className={inputCls} />
                <Button type="button" onClick={() => addQualification()} disabled={!qualificationInput.trim()}
                  className="h-11 rounded-xl bg-indigo-600 px-5 hover:bg-indigo-700">Add</Button>
              </div>
            )}
          </Field>
        </div>
      ),
    },
    {
      id: 'skills', title: 'Your skills', short: 'Skills', hint: 'Pick up to 5, then mark the one you are best at.',
      validate: () => {
        const p: string[] = [];
        if (formData.competencies.length === 0) p.push('Pick at least one skill.');
        else if (!formData.core_competency) p.push('Tap one of your picked skills to mark it as your core skill.');
        return p;
      },
      content: ({ showErrors }) => (
        <div className="space-y-5">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">Your picks</span>
              <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors', formData.competencies.length >= 5 ? 'bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-700')}>
                {formData.competencies.length} / 5
              </span>
            </div>
            {formData.competencies.length === 0 ? (
              <p className={cn('rounded-xl border border-dashed p-3 text-sm', showErrors ? 'border-red-400 bg-red-50/50 text-red-700' : 'border-indigo-200 text-slate-500')}>
                Nothing picked yet. Choose from the list below.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {formData.competencies.map((c) => {
                    const core = formData.core_competency === c;
                    return (
                      <button key={c} type="button" disabled={ro} onClick={() => set('core_competency', c)} aria-pressed={core}
                        className={cn('rounded-full border px-3.5 py-2 text-left text-sm font-medium leading-tight transition-all active:scale-95 disabled:pointer-events-none',
                          core ? 'pop border-amber-300 bg-gradient-to-r from-amber-400 to-orange-400 text-white shadow-md shadow-amber-500/30'
                            : 'border-indigo-200 bg-indigo-50/80 text-indigo-800 hover:bg-indigo-100')}>
                        {core && <span className="mr-1.5 text-[11px] font-bold uppercase tracking-wide">Core</span>}{c}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-slate-500">Tap a pick to make it your <strong>core skill</strong>. This is what employers see first.</p>
              </>
            )}
          </div>

          <Field label="Add skills">
            <Input value={compSearch} onChange={(e) => setCompSearch(e.target.value)} placeholder="Search skills, e.g. GST, stock, bank" className={inputCls} />
            <div className="mt-2 flex max-h-72 flex-wrap gap-2 overflow-y-auto rounded-xl border border-white/70 bg-white/30 p-3">
              {filteredComps.length === 0 && <p className="text-sm text-slate-500">No match. Try another word.</p>}
              {filteredComps.map((c) => (
                <Chip key={c} selected={formData.competencies.includes(c)} disabled={ro} onClick={() => toggleCompetency(c)}>{c}</Chip>
              ))}
            </div>
          </Field>
        </div>
      ),
    },
    {
      id: 'location', title: 'Where you work', short: 'Location', hint: 'So we can show you assignments near you.',
      validate: () => {
        const p: string[] = [];
        if (!formData.address.trim()) p.push('Enter your full address.');
        if (!formData.base_state) p.push('Choose your state.');
        if (!formData.base_city.trim()) p.push('Enter your city.');
        return p;
      },
      content: ({ showErrors }) => (
        <div className="space-y-6">
          <Field label="Full address" required error={showErrors && !formData.address.trim() && 'Please enter your address'}>
            <Textarea value={formData.address} onChange={(e) => set('address', e.target.value)} disabled={ro} autoComplete="street-address"
              placeholder="House / street, area, pincode"
              className={cn('min-h-[88px] w-full rounded-xl border-white/60 bg-white/40 text-base md:text-sm', showErrors && !formData.address.trim() && 'border-red-400')} />
          </Field>
          <Grid>
            <Field label="State" required error={showErrors && !formData.base_state && 'Please choose a state'}>
              <select value={formData.base_state} onChange={(e) => set('base_state', e.target.value)} disabled={ro}
                className={cn('flex h-11 w-full rounded-xl border border-white/60 bg-white/40 px-3 text-base shadow-inner md:text-sm', showErrors && !formData.base_state && 'border-red-400')}>
                <option value="">Select state</option>
                {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="City" required error={showErrors && !formData.base_city.trim() && 'Please enter your city'}>
              <Input value={formData.base_city} onChange={(e) => set('base_city', e.target.value)} disabled={ro} autoComplete="address-level2"
                className={cn(inputCls, showErrors && !formData.base_city.trim() && 'border-red-400')} />
            </Field>
          </Grid>

          <Field label="How far will you travel?" hint="from your city">
            <div className="mb-2 flex flex-wrap gap-2">
              {RADIUS_PRESETS.map((r) => (
                <Chip key={r} selected={formData.willing_to_travel_radius === r} disabled={ro} onClick={() => set('willing_to_travel_radius', r)}>{r} km</Chip>
              ))}
            </div>
            <NumberStepper value={formData.willing_to_travel_radius} onChange={(v) => set('willing_to_travel_radius', v)} step={10} max={5000} suffix="km" disabled={ro} />
          </Field>

          <Field label="Other states you would work in" hint="optional">
            <Input value={stateSearch} onChange={(e) => setStateSearch(e.target.value)} placeholder="Search a state" className={inputCls} />
            <div className="mt-2 flex max-h-56 flex-wrap gap-2 overflow-y-auto rounded-xl border border-white/70 bg-white/30 p-3">
              {filteredStates.map((s) => (
                <Chip key={s} selected={formData.preferred_states.includes(s)} disabled={ro} onClick={() => toggleState(s)}>{s}</Chip>
              ))}
            </div>
            {formData.preferred_states.length > 0 && <p className="mt-1 text-xs text-slate-500">{formData.preferred_states.length} selected</p>}
          </Field>
        </div>
      ),
    },
    {
      id: 'tools', title: 'Tools & team', short: 'Tools & team', hint: 'Takes ten seconds. Switch on what you have.',
      content: () => (
        <div className="space-y-3">
          <ToggleCard checked={formData.has_smartphone} onChange={(v) => set('has_smartphone', v)} disabled={ro} title="Smartphone" desc="For check-in, photos and live reports" />
          <ToggleCard checked={formData.has_laptop} onChange={(v) => set('has_laptop', v)} disabled={ro} title="Laptop" desc="For reports and working files" />
          <ToggleCard checked={formData.has_bike} onChange={(v) => set('has_bike', v)} disabled={ro} title="Two-wheeler" desc="Helps with assignments spread across sites" />
          <ToggleCard checked={formData.has_manpower} onChange={(v) => setFormData((p) => ({ ...p, has_manpower: v, manpower_count: v ? Math.max(1, p.manpower_count) : 0 }))} disabled={ro} title="I have a team" desc="Extra people available for large audits" />
          {formData.has_manpower && (
            <div className="step-fwd rounded-2xl border border-white/80 bg-white/40 p-4">
              <Field label="How many people besides you?">
                <NumberStepper value={formData.manpower_count} onChange={(v) => set('manpower_count', v)} min={1} max={500} disabled={ro} />
              </Field>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'finish', title: 'Resume & submit', short: 'Resume & submit', hint: 'Last step. Add your resume and review.',
      validate: () => {
        const p: string[] = [];
        if (!formData.resume_url) p.push('Upload your resume (PDF).');
        if (!ro && !agreed) p.push('Accept the Terms & Conditions.');
        return p;
      },
      content: ({ showErrors, goTo }) => (
        <div className="space-y-6">
          <UploadBox label="Resume" required hint="PDF" accept=".pdf" idleText="Tap to upload your resume"
            uploading={uploading.resume} done={!!formData.resume_url} disabled={ro}
            error={showErrors && !formData.resume_url && 'A resume is needed for approval'}
            onFile={(e) => handleFileUpload(e, 'resume')} onView={() => handleViewDocument(formData.resume_url)} />

          <div className={cn(glass, 'divide-y divide-white/60 p-0')}>
            {[
              { label: 'Experience', value: `${formData.experience_years} yrs`, to: 0 },
              { label: 'Qualifications', value: formData.qualifications.join(', ') || 'None added', to: 0 },
              { label: 'Core skill', value: formData.core_competency || 'Not chosen', to: 1 },
              { label: 'Skills picked', value: `${formData.competencies.length} of 5`, to: 1 },
              { label: 'Based in', value: [formData.base_city, formData.base_state].filter(Boolean).join(', ') || 'Not added', to: 2 },
              { label: 'Will travel', value: `${formData.willing_to_travel_radius} km`, to: 2 },
            ].map((r) => (
              <div key={r.label} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-500">{r.label}</p>
                  <p className="truncate text-sm font-medium text-slate-900">{r.value}</p>
                </div>
                <button type="button" onClick={() => goTo(r.to)} className="shrink-0 text-sm font-semibold text-indigo-700 hover:underline">Edit</button>
              </div>
            ))}
          </div>

          {!ro && (
            <TermsCheckbox id="terms-profile" checked={agreed} onChange={setAgreed} error={showErrors && !agreed} />
          )}
        </div>
      ),
    },
  ];

  const statusPill = (() => {
    const base = 'rounded-full px-3 py-1 text-xs font-semibold';
    switch (profileStatus) {
      case 'approved': return <span className={`${base} bg-emerald-100 text-emerald-800`}>Approved</span>;
      case 'pending': return <span className={`${base} bg-amber-100 text-amber-800`}>Pending approval</span>;
      case 'rejected': return <span className={`${base} bg-red-100 text-red-800`}>Rejected</span>;
      default: return <span className={`${base} bg-slate-100 text-slate-700`}>Draft</span>;
    }
  })();

  const headerRight = (
    <div className="flex items-center gap-2">
      {statusPill}
      {isEditable && <AutoSavedNote savedAt={savedAt} />}
      {isEditable && (
        <button type="button" onClick={handleSaveDraft} disabled={savingDraft || loading || busy}
          className="rounded-full px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-white/70 disabled:opacity-50">
          {savingDraft ? 'Saving...' : 'Save draft'}
        </button>
      )}
      {profileStatus === 'approved' && !isEditing && (
        <button type="button" onClick={() => setIsEditing(true)} className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700">
          Edit profile
        </button>
      )}
      {isEditing && (
        <button type="button" onClick={() => { setIsEditing(false); loadProfile(); }} className="rounded-full px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-white/70">
          Cancel
        </button>
      )}
    </div>
  );

  const topNote = (
    <div className="space-y-4 empty:hidden">
      {profileStatus === 'rejected' && rejectionReason && (
        <Alert variant="destructive" className="mb-4 rounded-2xl"><AlertTitle>Profile rejected</AlertTitle><AlertDescription>{rejectionReason}</AlertDescription></Alert>
      )}
      {profileStatus === 'pending' && (
        <Alert className="mb-4 rounded-2xl border-white/50 border-l-4 border-l-blue-500 bg-blue-100/30 text-blue-900 backdrop-blur-2xl">
          <AlertTitle>Submitted. We are reviewing it.</AlertTitle>
          <AlertDescription>You will get a notification as soon as it is approved.</AlertDescription>
        </Alert>
      )}
    </div>
  );

  return (
    <DashboardLayout title="My Profile" navItems={auditorNavItems} activeTab="my-profile">
      <div className="mx-auto w-full max-w-3xl py-4 sm:py-6">
        {!isLoaded ? (
          <div className={`${glass} animate-pulse p-8 text-center text-sm text-slate-600`}>Loading your profile...</div>
        ) : (
          <StepForm
            steps={steps}
            storageKey={stepKey}
            freeJump={ro}
            disabled={busy}
            submitting={loading}
            submittingLabel="Submitting..."
            submitLabel={isEditable ? 'Submit for approval' : null}
            onSubmit={handleSubmit}
            headerRight={headerRight}
            topNote={topNote}
          />
        )}
      </div>
    </DashboardLayout>
  );
}