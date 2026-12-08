import { useState, useEffect, useLayoutEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout, auditorNavItems } from '@/components/DashboardLayout';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';

const glass = 'rounded-2xl border border-white/50 bg-gradient-to-br from-white/50 via-white/25 to-white/10 shadow-[0_8px_32px_rgba(31,38,135,0.18),inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(255,255,255,0.2)] backdrop-blur-xl';
const inputCls = 'h-11 w-full min-w-0 rounded-xl border-white/60 bg-white/30 text-base shadow-inner backdrop-blur-md placeholder:text-slate-500/70 focus-visible:bg-white/50 md:text-sm';

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className={`${glass} min-w-0 p-4 sm:p-6`}>
      <h3 className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold text-slate-900 sm:text-lg">
        {title}
        {note && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700">{note}</span>}
      </h3>
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Field({ label, hint, approval, wide, children }: { label: string; hint?: string; approval?: boolean; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`min-w-0 space-y-1.5 ${wide ? 'sm:col-span-2' : ''}`}>
      <Label className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium text-slate-700">
        {label}
        {hint && <span className="text-xs font-normal text-muted-foreground">({hint})</span>}
        {approval && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700">Needs approval</span>}
      </Label>
      {children}
    </div>
  );
}

function UploadBox({ label, approval, uploading, done, accept, idleText, onFile, disabled }: {
  label: string; approval?: boolean; uploading: boolean; done: boolean; accept: string; idleText: string;
  onFile: (e: React.ChangeEvent<HTMLInputElement>) => void; disabled: boolean;
}) {
  return (
    <Field label={label} approval={approval}>
      <label className={`flex h-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-indigo-300/60 bg-white/25 backdrop-blur-md text-center transition-colors hover:bg-white/80 sm:h-32 ${disabled ? 'pointer-events-none opacity-60' : ''}`}>
        {uploading ? <span className="animate-pulse text-sm text-muted-foreground">Uploading...</span>
          : done ? <span className="text-sm font-medium text-green-700">Uploaded · tap to replace</span>
            : <span className="text-sm font-medium">{idleText}</span>}
        <input type="file" accept={accept} className="sr-only" onChange={onFile} disabled={disabled} />
      </label>
    </Field>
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

  const [formData, setFormData] = useState({
    full_name: '', phone: '', qualifications: '', pan_card: '', gst_number: '',
    experience_years: 0, preferred_states: '', preferred_cities: '',
    base_city: '', base_state: '', willing_to_travel_radius: 0,
    has_manpower: false, manpower_count: 0, competencies: '', core_competency: '',
    address: '', resume_url: '', profile_photo_url: ''
  });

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

      setFormData({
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
      });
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

  return (
    <DashboardLayout title="Edit Profile" navItems={auditorNavItems} activeTab="my-profile">
      <div className="relative isolate mx-auto w-full max-w-4xl min-w-0 space-y-4 py-1 pb-24 sm:pb-6">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <div className="absolute -left-16 top-10 h-72 w-72 rounded-full bg-indigo-400/50 blur-3xl" />
          <div className="absolute right-0 top-1/3 h-80 w-80 rounded-full bg-sky-300/50 blur-3xl" />
          <div className="absolute bottom-10 left-1/4 h-72 w-72 rounded-full bg-violet-400/40 blur-3xl" />
        </div>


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

        <Section title="Personal information">
          <Field label="Full name"><Input name="full_name" value={formData.full_name} onChange={handleChange} autoComplete="name" className={inputCls} /></Field>
          <Field label="Phone number"><Input name="phone" type="tel" inputMode="tel" value={formData.phone} onChange={handleChange} autoComplete="tel" className={inputCls} /></Field>
          <Field label="Full address" approval wide><Textarea name="address" value={formData.address} onChange={handleChange} className="min-h-[88px] w-full rounded-xl border-white/70 bg-white/70 text-base md:text-sm" /></Field>
        </Section>

        <Section title="Professional background">
          <Field label="Core competency" approval><Input name="core_competency" value={formData.core_competency} onChange={handleChange} placeholder="e.g. Statutory Audit, Stock Audit" className={inputCls} /></Field>
          <Field label="Years of experience">{num('experience_years', formData.experience_years)}</Field>
          <Field label="PAN number"><Input name="pan_card" value={formData.pan_card} onChange={handleChange} maxLength={10} className={`${inputCls} uppercase`} /></Field>
          <Field label="GST number" hint="optional"><Input name="gst_number" value={formData.gst_number} onChange={handleChange} maxLength={15} className={`${inputCls} uppercase`} /></Field>
          <Field label="Qualifications" hint="comma separated" approval wide><Input name="qualifications" value={formData.qualifications} onChange={handleChange} placeholder="e.g. CA, B.Com, MBA" className={inputCls} /></Field>
          <Field label="Other competencies" hint="comma separated" approval wide><Input name="competencies" value={formData.competencies} onChange={handleChange} placeholder="e.g. Tax Audit, Forensic Audit" className={inputCls} /></Field>
        </Section>

        <Section title="Location & travel">
          <Field label="Base state"><Input name="base_state" value={formData.base_state} onChange={handleChange} className={inputCls} /></Field>
          <Field label="Base city"><Input name="base_city" value={formData.base_city} onChange={handleChange} className={inputCls} /></Field>
          <Field label="Travel radius (km)">{num('willing_to_travel_radius', formData.willing_to_travel_radius)}</Field>
          <Field label="Preferred states" hint="comma separated"><Input name="preferred_states" value={formData.preferred_states} onChange={handleChange} placeholder="e.g. Delhi, Haryana" className={inputCls} /></Field>
          <Field label="Preferred cities" hint="comma separated" wide><Input name="preferred_cities" value={formData.preferred_cities} onChange={handleChange} placeholder="e.g. New Delhi, Gurgaon" className={inputCls} /></Field>
        </Section>

        <Section title="Team & manpower" note="Needs approval">
          <div className="flex min-w-0 items-start gap-3 sm:col-span-2">
            <Checkbox id="has_manpower" className="mt-0.5 h-5 w-5 shrink-0" checked={formData.has_manpower} onCheckedChange={(c) => setFormData(prev => ({ ...prev, has_manpower: !!c }))} />
            <Label htmlFor="has_manpower" className="min-w-0 cursor-pointer leading-snug">I have a team / additional manpower available for large audits</Label>
          </div>
          {formData.has_manpower && <Field label="Team size (people)">{num('manpower_count', formData.manpower_count)}</Field>}
        </Section>

        <Section title="Profile documents">
          <UploadBox label="Profile photo" accept="image/*" idleText="Upload image"
            uploading={uploadingField === 'profile_photo_url'} done={!!formData.profile_photo_url}
            onFile={(e) => handleFileUpload(e, 'profile_photo_url')} disabled={uploadingField !== null} />
          <UploadBox label="Professional resume" approval accept=".pdf,.doc,.docx" idleText="Upload PDF / Doc"
            uploading={uploadingField === 'resume_url'} done={!!formData.resume_url}
            onFile={(e) => handleFileUpload(e, 'resume_url')} disabled={uploadingField !== null} />
        </Section>

        {/* Sticky on phones so Save is always reachable */}
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/60 bg-white/70 p-3 backdrop-blur-xl sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
          <Button size="lg" className="h-12 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 font-semibold shadow-lg hover:from-indigo-700 hover:to-violet-700 sm:ml-auto sm:flex sm:w-auto sm:px-10" onClick={handleSave} disabled={saving || uploadingField !== null}>
            {saving ? 'Saving...' : profileStatus === 'pending' ? 'Update draft changes' : 'Save profile'}
          </Button>
        </div>
      </div>
    </DashboardLayout>
  );
}