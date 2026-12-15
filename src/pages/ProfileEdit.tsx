import { useState, useEffect, useLayoutEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout, auditorNavItems } from '@/components/DashboardLayout';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { StepForm, ToggleCard, UploadBox, clearStepProgress, type FormStep } from '@/components/StepForm';
import { readDraft, clearDraft, useDraftAutosave, firstTimeThisSession } from '@/lib/formDraft';
import { AutoSavedNote } from '@/components/AutoSavedNote';
import { toast } from 'sonner';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';

const inputCls = 'h-11 w-full min-w-0 rounded-xl border-white/60 bg-white/30 text-base shadow-inner backdrop-blur-md placeholder:text-slate-500/70 focus-visible:bg-white/50 md:text-sm';

const SENSITIVE = ['pan_card'] as const;

function G({ children }: { children: React.ReactNode }) {
  return <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>;
}

function Field({ label, hint, approval, wide, error, children }: { label: string; hint?: string; approval?: boolean; wide?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div className={`min-w-0 space-y-1.5 ${wide ? 'sm:col-span-2' : ''}`}>
      <Label className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-slate-700">
        {label}
        {hint && <span className="text-xs font-normal text-muted-foreground">({hint})</span>}
        {approval && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700">Needs approval</span>}
      </Label>
      {children}
      {error && <p role="alert" className="step-fwd text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

export default function ProfileEdit() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  const [profileStatus, setProfileStatus] = useState<string>('unverified');
  const [originalSensitiveData, setOriginalSensitiveData] = useState<any>({});
  const [baseJson, setBaseJson] = useState('');   // the form exactly as stored on the server

  const [formData, setFormData] = useState({
    full_name: '', phone: '', qualifications: '', pan_card: '', gst_number: '',
    experience_years: 0, preferred_states: '', preferred_cities: '',
    base_city: '', base_state: '', willing_to_travel_radius: 0,
    has_manpower: false, manpower_count: 0, competencies: '', core_competency: '',
    address: '', resume_url: '', profile_photo_url: ''
  });

  /* Everything typed here is kept on this device until it is saved, so a closed browser or
     a phone restart never loses it. The PAN is kept for this browser session only. */
  const draftKey = user?.id ? `profile-edit:${user.id}` : '';
  const stepKey = user?.id ? `profile-edit:${user.id}` : 'profile-edit';
  const dirty = useMemo(() => !!baseJson && JSON.stringify(formData) !== baseJson, [formData, baseJson]);
  const savedAt = useDraftAutosave(draftKey, formData, dirty, SENSITIVE);
  useEffect(() => { if (draftKey && baseJson && !dirty) clearDraft(draftKey); }, [dirty, baseJson, draftKey]);

  // Cached + prefetched after login, so opening this page shows the form immediately.
  const { data: rows, isLoading: loading, isError } = useQuery({
    queryKey: ['profile-edit', user?.id],
    queryFn: async () => {
      const { data: profile } = await supabase.from('profiles').select('*').eq('id', user?.id).single();
      const { data: audProfile } = await supabase.from('auditor_profiles').select('*').eq('user_id', user?.id).maybeSingle();
      return { profile, audProfile } as { profile: any; audProfile: any };
    },
    enabled: !!user?.id,
  });

  useEffect(() => { if (isError) toast.error('Failed to load profile data'); }, [isError]);
  useLayoutEffect(() => { if (rows) applyRows(rows.profile, rows.audProfile); }, [rows]);

  const applyRows = (profile: any, audProfile: any) => {
    {
      // Store a snapshot of ONLY the live fields that require approval for comparison
      setOriginalSensitiveData({
        qualifications: audProfile?.qualifications?.join(', ') || '',
        resume_url: audProfile?.resume_url || '',
        has_manpower: audProfile?.has_manpower ?? false,
        manpower_count: audProfile?.manpower_count || 0,
        competencies: audProfile?.competencies?.join(', ') || '',
        core_competency: audProfile?.core_competency || '',
        address: audProfile?.address || '',
      });

      const isPending = audProfile?.profile_status === 'pending';
      const draft = audProfile?.pending_profile_data || {};

      // FIXED: Properly handle booleans and numbers to prevent type mismatch crashes
      const getValue = (key: string, isArray = false) => {
        if (isPending && draft[key] !== undefined && draft[key] !== null) {
          return isArray && Array.isArray(draft[key]) ? draft[key].join(', ') : draft[key];
        }
        const val = audProfile?.[key];
        if (typeof val === 'boolean' || typeof val === 'number') return val;
        return isArray && Array.isArray(val) ? val.join(', ') : (val || '');
      };

      const base = {
        full_name: profile?.full_name || '',
        phone: profile?.phone || '',
        qualifications: getValue('qualifications', true),
        pan_card: getValue('pan_card'),
        gst_number: getValue('gst_number'),
        experience_years: getValue('experience_years'),
        preferred_states: getValue('preferred_states', true),
        preferred_cities: getValue('preferred_cities', true),
        base_city: getValue('base_city'),
        base_state: getValue('base_state'),
        willing_to_travel_radius: getValue('willing_to_travel_radius'),
        has_manpower: getValue('has_manpower'),
        manpower_count: getValue('manpower_count'),
        competencies: getValue('competencies', true),
        core_competency: getValue('core_competency'),
        address: getValue('address'),
        resume_url: getValue('resume_url'),
        profile_photo_url: getValue('profile_photo_url')
      };
      setBaseJson(JSON.stringify(base));
      // unsaved changes from an earlier visit on this device are put back on top
      const found = user?.id ? readDraft<typeof base>(`profile-edit:${user.id}`) : null;
      if (found) {
        const merged: any = { ...base };
        (Object.keys(base) as (keyof typeof base)[]).forEach((k) => { if (found.data[k] !== undefined && found.data[k] !== null) merged[k] = found.data[k]; });
        setFormData(merged);
        if (JSON.stringify(merged) !== JSON.stringify(base) && firstTimeThisSession(`profile-edit-${user!.id}`)) {
          toast('Welcome back. We kept your unsaved changes.', {
            action: { label: 'Discard', onClick: () => { clearDraft(`profile-edit:${user!.id}`); setFormData(base); } },
          });
        }
      } else {
        setFormData(base);
      }
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData(prev => ({ ...prev, [name]: checked }));
    } else {
      setFormData(prev => ({ ...prev, [name]: value }));
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, fieldName: string) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setUploadingField(fieldName);

    try {
      const fileExt = file.name.split('.').pop();
      const filePath = `${user.id}/profile/${fieldName}-${Date.now()}.${fileExt}`;
      const { error: uploadError } = await supabase.storage.from('kyc-documents').upload(filePath, file);
      if (uploadError) throw uploadError;

      setFormData(prev => ({ ...prev, [fieldName]: filePath }));
      toast.success('File uploaded successfully!');
    } catch (error: any) {
      toast.error(`Upload failed: ${error.message}`);
    } finally {
      setUploadingField(null);
      e.target.value = '';
    }
  };

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);

    try {
      let requiresReapproval = false;
      const currentManpowerCount = formData.has_manpower ? Number(formData.manpower_count) : 0;

      // Check if sensitive fields changed
      if (
        formData.qualifications !== originalSensitiveData.qualifications ||
        formData.resume_url !== originalSensitiveData.resume_url ||
        formData.has_manpower !== originalSensitiveData.has_manpower ||
        currentManpowerCount !== originalSensitiveData.manpower_count ||
        formData.competencies !== originalSensitiveData.competencies ||
        formData.core_competency !== originalSensitiveData.core_competency ||
        formData.address !== originalSensitiveData.address
      ) {
        requiresReapproval = true;
      }

      // 1. Update profiles table (Name & Phone) instantly
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ full_name: formData.full_name, phone: formData.phone })
        .eq('id', user.id);
      if (profileError) throw profileError;

      // 2. Map fields that update INSTANTLY (Non-sensitive)
      const instantPayload = {
        experience_years: Number(formData.experience_years) || 0,
        pan_card: formData.pan_card || null,
        gst_number: formData.gst_number || null,
        preferred_states: formData.preferred_states.split(',').map(s => s.trim()).filter(Boolean),
        preferred_cities: formData.preferred_cities.split(',').map(s => s.trim()).filter(Boolean),
        base_city: formData.base_city || null,
        base_state: formData.base_state || null,
        willing_to_travel_radius: Number(formData.willing_to_travel_radius) || 0,
        profile_photo_url: formData.profile_photo_url || null,
      };

      // 3. Map fields that go to the DRAFT JSON for review
      const draftPayload = {
        qualifications: formData.qualifications.split(',').map(s => s.trim()).filter(Boolean),
        resume_url: formData.resume_url || null,
        has_manpower: formData.has_manpower,
        manpower_count: currentManpowerCount,
        competencies: formData.competencies.split(',').map(s => s.trim()).filter(Boolean),
        core_competency: formData.core_competency || null,
        address: formData.address || null,
      };

      const updatePayload: any = { ...instantPayload };

      if (requiresReapproval) {
        // Send sensitive data to the new JSON column and trigger admin view
        updatePayload.profile_status = 'pending';
        updatePayload.pending_profile_data = draftPayload;
      } else {
        // No approval needed, merge into live columns
        Object.assign(updatePayload, draftPayload);
      }

      const { data: existing } = await supabase.from('auditor_profiles').select('id').eq('user_id', user.id).maybeSingle();

      if (existing) {
        const { error } = await supabase.from('auditor_profiles').update(updatePayload).eq('user_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('auditor_profiles').insert([{ user_id: user.id, ...updatePayload }]);
        if (error) throw error;
      }

      if (requiresReapproval) {
        setProfileStatus('pending');
        toast.success('Profile saved! Submitted for Admin Approval.');
      } else {
        toast.success('Profile updated instantly!');
      }

      clearDraft(draftKey);
      clearStepProgress(stepKey);
      queryClient.invalidateQueries({ queryKey: ['profile-edit', user.id] });
      queryClient.invalidateQueries({ queryKey: ['auditor-profile'] });
      navigate('/dashboard');
    } catch (error: any) {
      toast.error(error.message || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <DashboardLayout title="Edit Profile" navItems={auditorNavItems} activeTab="my-profile"><div className="flex items-center justify-center py-20 text-muted-foreground animate-pulse">Loading profile...</div></DashboardLayout>;

  const num = (name: string, value: number) => (
    <Input type="number" inputMode="numeric" min={0} name={name} value={value} onChange={handleChange} className={inputCls} />
  );

  const steps: FormStep[] = [
    {
      id: 'personal', title: 'Personal information', short: 'Personal', hint: 'Your name, phone and address.',
      validate: () => (formData.full_name.trim() ? [] : ['Enter your full name.']),
      content: ({ showErrors }) => (
        <G>
          <Field label="Full name" error={showErrors && !formData.full_name.trim() ? 'Please enter your name' : undefined}>
            <Input name="full_name" value={formData.full_name} onChange={handleChange} autoComplete="name" className={`${inputCls} ${showErrors && !formData.full_name.trim() ? 'border-red-400' : ''}`} />
          </Field>
          <Field label="Phone number"><Input name="phone" type="tel" inputMode="tel" value={formData.phone} onChange={handleChange} autoComplete="tel" className={inputCls} /></Field>
          <Field label="Full address" approval wide><Textarea name="address" value={formData.address} onChange={handleChange} className="min-h-[88px] w-full rounded-xl border-white/70 bg-white/70 text-base md:text-sm" /></Field>
        </G>
      ),
    },
    {
      id: 'professional', title: 'Professional background', short: 'Professional', hint: 'Your skills, experience and registrations.',
      content: () => (
        <G>
          <Field label="Core competency" approval><Input name="core_competency" value={formData.core_competency} onChange={handleChange} placeholder="e.g. Statutory Audit, Stock Audit" className={inputCls} /></Field>
          <Field label="Years of experience">{num('experience_years', formData.experience_years)}</Field>
          <Field label="PAN number"><Input name="pan_card" value={formData.pan_card} onChange={handleChange} maxLength={10} className={`${inputCls} uppercase`} /></Field>
          <Field label="GST number" hint="optional"><Input name="gst_number" value={formData.gst_number} onChange={handleChange} maxLength={15} className={`${inputCls} uppercase`} /></Field>
          <Field label="Qualifications" hint="comma separated" approval wide><Input name="qualifications" value={formData.qualifications} onChange={handleChange} placeholder="e.g. CA, B.Com, MBA" className={inputCls} /></Field>
          <Field label="Other competencies" hint="comma separated" approval wide><Input name="competencies" value={formData.competencies} onChange={handleChange} placeholder="e.g. Tax Audit, Forensic Audit" className={inputCls} /></Field>
        </G>
      ),
    },
    {
      id: 'location', title: 'Location & travel', short: 'Location', hint: 'Where you are based and where you will work.',
      content: () => (
        <G>
          <Field label="Base state"><Input name="base_state" value={formData.base_state} onChange={handleChange} className={inputCls} /></Field>
          <Field label="Base city"><Input name="base_city" value={formData.base_city} onChange={handleChange} className={inputCls} /></Field>
          <Field label="Travel radius (km)">{num('willing_to_travel_radius', formData.willing_to_travel_radius)}</Field>
          <Field label="Preferred states" hint="comma separated"><Input name="preferred_states" value={formData.preferred_states} onChange={handleChange} placeholder="e.g. Delhi, Haryana" className={inputCls} /></Field>
          <Field label="Preferred cities" hint="comma separated" wide><Input name="preferred_cities" value={formData.preferred_cities} onChange={handleChange} placeholder="e.g. New Delhi, Gurgaon" className={inputCls} /></Field>
        </G>
      ),
    },
    {
      id: 'team', title: 'Team & manpower', short: 'Team', hint: 'Changes here need admin approval.',
      content: () => (
        <div className="space-y-4">
          <ToggleCard checked={formData.has_manpower} onChange={(v) => setFormData(prev => ({ ...prev, has_manpower: v }))}
            title="I have a team" desc="Additional manpower available for large audits" />
          {formData.has_manpower && (
            <div className="step-fwd">
              <Field label="Team size (people)">{num('manpower_count', formData.manpower_count)}</Field>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'documents', title: 'Profile documents', short: 'Documents', hint: 'Your photo and resume.',
      content: () => (
        <G>
          <UploadBox label="Profile photo" accept="image/*" idleText="Upload image"
            uploading={uploadingField === 'profile_photo_url'} done={!!formData.profile_photo_url}
            onFile={(e) => handleFileUpload(e, 'profile_photo_url')} disabled={uploadingField !== null} />
          <UploadBox label="Professional resume" hint="needs approval" accept=".pdf,.doc,.docx" idleText="Upload PDF / Doc"
            uploading={uploadingField === 'resume_url'} done={!!formData.resume_url}
            onFile={(e) => handleFileUpload(e, 'resume_url')} disabled={uploadingField !== null} />
        </G>
      ),
    },
  ];

  return (
    <DashboardLayout title="Edit Profile" navItems={auditorNavItems} activeTab="my-profile">
      <div className="mx-auto w-full max-w-4xl min-w-0 space-y-6 pb-24 sm:pb-6">


        {profileStatus === 'pending' ? (
          <Alert className="rounded-2xl border-white/50 border-l-4 border-l-blue-500 bg-blue-100/30 text-blue-900 backdrop-blur-2xl">
            <AlertTitle>Profile updates pending review</AlertTitle>
            <AlertDescription>Your changes are awaiting admin approval. The form shows your drafted changes.</AlertDescription>
          </Alert>
        ) : (
          <Alert className="rounded-2xl border-white/50 border-l-4 border-l-amber-500 bg-amber-100/30 text-amber-900 backdrop-blur-2xl">
            <AlertTitle>Approval requirements</AlertTitle>
            <AlertDescription>Changes to <strong>qualifications, resume, manpower, competencies and address</strong> need admin re-approval. Everything else updates instantly.</AlertDescription>
          </Alert>
        )}

        <StepForm
          steps={steps}
          storageKey={stepKey}
          headerRight={<AutoSavedNote savedAt={savedAt} />}
          freeJump
          disabled={uploadingField !== null}
          submitting={saving}
          submittingLabel="Saving..."
          submitLabel={profileStatus === 'pending' ? 'Update draft changes' : 'Save profile'}
          onSubmit={handleSave}
        />
      </div>
    </DashboardLayout>
  );
}