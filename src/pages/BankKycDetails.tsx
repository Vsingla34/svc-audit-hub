import { useState, useEffect, useLayoutEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout, auditorNavItems } from '@/components/DashboardLayout';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import { StepForm, Field, UploadBox, clearStepProgress, inputCls, type FormStep } from '@/components/StepForm';
import { readDraft, clearDraft, useDraftAutosave, firstTimeThisSession } from '@/lib/formDraft';
import { AutoSavedNote } from '@/components/AutoSavedNote';
import { TermsCheckbox } from '@/components/TermsDialog';
import { TERMS_VERSION } from '@/lib/terms';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';


const DOCS: { key: string; label: string; required: boolean; accept: string; idle: string }[] = [
  { key: 'aadhaar_front_url', label: 'Aadhaar front', required: true, accept: 'image/*,.pdf', idle: 'Upload file' },
  { key: 'aadhaar_back_url', label: 'Aadhaar back', required: true, accept: 'image/*,.pdf', idle: 'Upload file' },
  { key: 'pan_card_url', label: 'PAN card', required: true, accept: 'image/*,.pdf', idle: 'Upload file' },
  { key: 'cancelled_cheque_url', label: 'Cancelled cheque', required: true, accept: 'image/*,.pdf', idle: 'Upload file' },
  { key: 'upi_qr_url', label: 'UPI QR', required: false, accept: 'image/*', idle: 'Upload image' },
];

const SENSITIVE = ['bank_account_no', 'pan_number', 'aadhaar_number'] as const;

export default function BankKycDetails() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [bankStatus, setBankStatus] = useState<string>('unverified');
  const [showAcc, setShowAcc] = useState(false);
  const [consent, setConsent] = useState(false);

  const [formData, setFormData] = useState({
    bank_account_no: '',
    ifsc_code: '',
    pan_number: '',
    aadhaar_number: '',
    pan_card_url: '',
    cancelled_cheque_url: '',
    upi_qr_url: '',
    aadhaar_front_url: '',
    aadhaar_back_url: ''
  });
  const [baseJson, setBaseJson] = useState('');   // the form exactly as stored on the server

  /* Kept on this device until submitted. The account number, PAN and Aadhaar are the exceptions:
     they are held for this browser session only (a reload is safe, closing the browser wipes them). */
  const draftKey = user?.id ? `bank-kyc:${user.id}` : '';
  const stepKey = user?.id ? `bank-kyc:${user.id}` : 'bank-kyc';
  const dirty = useMemo(() => !!baseJson && JSON.stringify(formData) !== baseJson, [formData, baseJson]);
  const savedAt = useDraftAutosave(draftKey, formData, dirty, SENSITIVE);
  useEffect(() => { if (draftKey && baseJson && !dirty) clearDraft(draftKey); }, [dirty, baseJson, draftKey]);

  // Cached + prefetched after login, so opening this page shows the form immediately.
  const { data: rows, isLoading: loading, isError } = useQuery({
    queryKey: ['bank-kyc-edit', user?.id],
    queryFn: async () => {
      const { data: bankData } = await supabase.from('bank_kyc_details').select('*').eq('user_id', user?.id).maybeSingle();
      const { data: audProfile } = await supabase.from('auditor_profiles').select('bank_status, pending_bank_data').eq('user_id', user?.id).maybeSingle();
      return { bankData, audProfile } as { bankData: any; audProfile: any };
    },
    enabled: !!user?.id,
  });

  useEffect(() => { if (isError) toast.error('Failed to load banking details'); }, [isError]);
  useLayoutEffect(() => { if (rows) applyRows(rows.bankData, rows.audProfile); }, [rows]);

  const applyRows = (bankData: any, audProfile: any) => {
    {
      setBankStatus(audProfile?.bank_status || 'unverified');

      const isPending = audProfile?.bank_status === 'pending';
      const draft = audProfile?.pending_bank_data || {};

      // If they have a pending draft, load that into the form. Otherwise, load live data.
      const getValue = (key: string) => {
        if (isPending && draft[key] !== undefined && draft[key] !== null) return draft[key];
        return bankData?.[key] || '';
      };

      const base = {
        bank_account_no: getValue('bank_account_no'),
        ifsc_code: getValue('ifsc_code'),
        pan_number: getValue('pan_number'),
        aadhaar_number: getValue('aadhaar_number'),
        pan_card_url: getValue('pan_card_url'),
        cancelled_cheque_url: getValue('cancelled_cheque_url'),
        upi_qr_url: getValue('upi_qr_url'),
        aadhaar_front_url: getValue('aadhaar_front_url'),
        aadhaar_back_url: getValue('aadhaar_back_url')
      };
      setBaseJson(JSON.stringify(base));
      const found = user?.id ? readDraft<typeof base>(`bank-kyc:${user.id}`) : null;
      if (found) {
        const merged: any = { ...base };
        (Object.keys(base) as (keyof typeof base)[]).forEach((k) => { if (found.data[k] !== undefined && found.data[k] !== null) merged[k] = found.data[k]; });
        setFormData(merged);
        if (JSON.stringify(merged) !== JSON.stringify(base) && firstTimeThisSession(`bank-kyc-${user!.id}`)) {
          const missing = ['bank_account_no', 'pan_number', 'aadhaar_number'].some((k) => !merged[k] && !(base as any)[k]);
          toast(missing ? 'Welcome back. Your progress is kept. Please re-enter your account, PAN and Aadhaar numbers (we never store those on the device).' : 'Welcome back. We kept your progress.', {
            action: { label: 'Discard', onClick: () => { clearDraft(`bank-kyc:${user!.id}`); setFormData(base); } },
          });
        }
      } else {
        setFormData(base);
      }

    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, fieldName: string) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setUploadingField(fieldName);
    try {
      const fileExt = file.name.split('.').pop();
      const filePath = `${user.id}/bank-kyc/${fieldName}-${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('kyc-documents')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      setFormData(prev => ({ ...prev, [fieldName]: filePath }));
      toast.success(`${fieldName.replace(/_/g, ' ')} uploaded successfully!`);
    } catch (error: any) {
      toast.error(`Upload failed: ${error.message}`);
    } finally {
      setUploadingField(null);
      e.target.value = '';
    }
  };

  // Securely preview an uploaded document using temporary signed URLs
  const handleViewDocument = async (path: string) => {
    if (!path) return;
    try {
      if (path.startsWith('http')) {
        window.open(path, '_blank');
        return;
      }

      toast('Generating secure document link...');

      const { data, error } = await supabase.storage
        .from('kyc-documents')
        .createSignedUrl(path, 3600); // 1-hour expiration

      if (error) throw error;
      if (data?.signedUrl) {
        window.open(data.signedUrl, '_blank');
      }
    } catch (error: any) {
      toast.error('Failed to load document preview.');
    }
  };

  const handleSave = async () => {
    if (!user) return;
    setSaving(true);

    try {
      if (
        !formData.bank_account_no ||
        !formData.ifsc_code ||
        !formData.pan_number ||
        !formData.aadhaar_number ||
        !formData.pan_card_url ||
        !formData.cancelled_cheque_url ||
        !formData.aadhaar_front_url ||
        !formData.aadhaar_back_url
      ) {
        throw new Error("Please fill in all required text fields and upload all mandatory documents.");
      }

      // NEW LOGIC: Save the form strictly into the pending_bank_data draft column
      const draftPayload = { ...formData };

      // Ensure an auditor_profile exists first, if not, create it
      const { data: existingProfile } = await supabase.from('auditor_profiles').select('id').eq('user_id', user.id).maybeSingle();

      if (existingProfile) {
        const { error } = await supabase.from('auditor_profiles').update({
          bank_status: 'pending',
          pending_bank_data: draftPayload
        }).eq('user_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('auditor_profiles').insert([{
          user_id: user.id,
          bank_status: 'pending',
          pending_bank_data: draftPayload
        }]);
        if (error) throw error;
      }

      queryClient.invalidateQueries({ queryKey: ['bank-kyc-edit', user.id] });
      queryClient.invalidateQueries({ queryKey: ['bank-kyc'] });
      setBankStatus('pending');
      setConsent(false);
      clearDraft(draftKey);
      clearStepProgress(stepKey);
      try { await supabase.auth.updateUser({ data: { kyc_consent_at: new Date().toISOString(), kyc_consent_version: TERMS_VERSION } }); } catch { /* not critical */ }
      toast.success('Details saved! Submitted for Admin Approval.');
    } catch (error: any) {
      toast.error(error.message || 'Failed to save details');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout title="Bank & KYC Details" navItems={auditorNavItems} activeTab="bank-kyc">
        <div className="flex items-center justify-center py-20 text-muted-foreground animate-pulse">Loading your details...</div>
      </DashboardLayout>
    );
  }

  const aadhaarDigits = formData.aadhaar_number.replace(/\D/g, '');
  const accOk = formData.bank_account_no.replace(/\D/g, '').length >= 6;
  const ifscOk = /^[A-Z]{4}0[A-Z0-9]{6}$/.test(formData.ifsc_code.trim().toUpperCase());
  const panOk = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(formData.pan_number.trim().toUpperCase());
  const aadhaarOk = aadhaarDigits.length === 12;
  const missingDocs = DOCS.filter((d) => d.required && !(formData as any)[d.key]);

  const err = (show: boolean, bad: boolean, msg: string) => (show && bad ? msg : false);
  const red = (show: boolean, bad: boolean) => (show && bad ? 'border-red-400' : '');

  const steps: FormStep[] = [
    {
      id: 'bank', title: 'Bank account', short: 'Bank', hint: 'Where we send your payouts. The account must be in your name.',
      validate: () => {
        const p: string[] = [];
        if (!accOk) p.push('Enter your bank account number.');
        if (!ifscOk) p.push('Enter a valid IFSC code (11 characters, like HDFC0001234).');
        return p;
      },
      content: ({ showErrors }) => (
        <div className="grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Bank account number" required error={err(showErrors, !accOk, 'Please enter your account number')}>
            <div className="relative">
              <Input id="bank_account_no" name="bank_account_no" value={formData.bank_account_no} onChange={handleChange}
                type={showAcc ? 'text' : 'password'} inputMode="numeric" autoComplete="off" placeholder="Enter account number"
                className={`${inputCls} pr-16 ${red(showErrors, !accOk)}`} />
              <button type="button" onClick={() => setShowAcc((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-indigo-700 hover:bg-white/70">
                {showAcc ? 'Hide' : 'Show'}
              </button>
            </div>
          </Field>
          <Field label="IFSC code" required error={err(showErrors, !ifscOk, 'IFSC has 11 characters, for example HDFC0001234')}>
            <Input id="ifsc_code" name="ifsc_code" value={formData.ifsc_code}
              onChange={(e) => setFormData((p) => ({ ...p, ifsc_code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))}
              placeholder="e.g. HDFC0001234" maxLength={11} autoCapitalize="characters"
              className={`${inputCls} uppercase ${red(showErrors, !ifscOk)}`} />
            {formData.ifsc_code && ifscOk && <p className="pop text-xs font-medium text-emerald-700">Looks good ✓</p>}
          </Field>
        </div>
      ),
    },
    {
      id: 'identity', title: 'Identity', short: 'Identity', hint: 'PAN and Aadhaar, used to verify you and to report tax.',
      validate: () => {
        const p: string[] = [];
        if (!panOk) p.push('Enter a valid PAN (like ABCDE1234F).');
        if (!aadhaarOk) p.push('Enter your 12-digit Aadhaar number.');
        return p;
      },
      content: ({ showErrors }) => (
        <div className="grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="PAN number" required error={err(showErrors, !panOk, 'PAN looks like ABCDE1234F')}>
            <Input id="pan_number" name="pan_number" value={formData.pan_number}
              onChange={(e) => setFormData((p) => ({ ...p, pan_number: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))}
              placeholder="ABCDE1234F" maxLength={10} autoCapitalize="characters"
              className={`${inputCls} uppercase ${red(showErrors, !panOk)}`} />
            {formData.pan_number && panOk && <p className="pop text-xs font-medium text-emerald-700">Looks good ✓</p>}
          </Field>
          <Field label="Aadhaar number" required error={err(showErrors, !aadhaarOk, 'Aadhaar has 12 digits')}>
            <Input id="aadhaar_number" name="aadhaar_number" value={formData.aadhaar_number}
              onChange={(e) => {
                const d = e.target.value.replace(/\D/g, '').slice(0, 12);
                setFormData((p) => ({ ...p, aadhaar_number: d.replace(/(\d{4})(?=\d)/g, '$1 ') }));
              }}
              placeholder="1234 5678 9012" maxLength={14} inputMode="numeric"
              className={`${inputCls} ${red(showErrors, !aadhaarOk)}`} />
            {aadhaarOk && <p className="pop text-xs font-medium text-emerald-700">Looks good ✓</p>}
          </Field>
        </div>
      ),
    },
    {
      id: 'documents', title: 'Documents & consent', short: 'Documents', hint: 'Clear photos or PDFs, each under 5 MB.',
      validate: () => {
        const p: string[] = [];
        if (missingDocs.length) p.push(`Upload: ${missingDocs.map((d) => d.label).join(', ')}.`);
        if (!consent) p.push('Accept the KYC & data consent.');
        return p;
      },
      content: ({ showErrors }) => (
        <div className="space-y-6">
          <div className="grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2">
            {DOCS.map((d) => {
              const value = (formData as any)[d.key] as string;
              return (
                <UploadBox key={d.key} label={d.label} required={d.required} hint={d.required ? undefined : 'optional'}
                  accept={d.accept} idleText={d.idle} uploading={uploadingField === d.key} done={!!value}
                  disabled={uploadingField !== null} error={showErrors && d.required && !value && 'Required'}
                  onFile={(e) => handleFileUpload(e, d.key)} onView={() => handleViewDocument(value)} />
              );
            })}
          </div>
          <TermsCheckbox id="kyc-consent" kind="kyc" checked={consent} onChange={setConsent} error={showErrors && !consent} />
        </div>
      ),
    },
  ];

  return (
    <DashboardLayout title="Bank & KYC Details" navItems={auditorNavItems} activeTab="bank-kyc">
      <div className="mx-auto w-full max-w-4xl min-w-0 space-y-6 pb-24 sm:pb-6">


        {bankStatus === 'pending' ? (
          <Alert className="rounded-2xl border-white/50 border-l-4 border-l-blue-500 bg-blue-100/30 text-blue-900 backdrop-blur-2xl">
            <AlertTitle>Bank updates pending review</AlertTitle>
            <AlertDescription>Your banking/KYC changes are awaiting admin approval. The form shows your drafted changes; you can edit and resubmit.</AlertDescription>
          </Alert>
        ) : (
          <Alert className="rounded-2xl border-white/50 border-l-4 border-l-slate-400 bg-white/30 text-slate-600 backdrop-blur-2xl">
            <AlertTitle>Information</AlertTitle>
            <AlertDescription>Your bank details are live. If you edit and save, your payout profile will need admin re-approval.</AlertDescription>
          </Alert>
        )}

        <StepForm
          steps={steps}
          storageKey={stepKey}
          headerRight={<AutoSavedNote savedAt={savedAt} />}
          disabled={uploadingField !== null}
          submitting={saving}
          submittingLabel="Saving..."
          submitLabel={bankStatus === 'pending' ? 'Update draft changes' : 'Submit for approval'}
          onSubmit={handleSave}
        />
      </div>
    </DashboardLayout>
  );
}