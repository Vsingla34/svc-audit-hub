import { useState, useEffect, useLayoutEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout, auditorNavItems } from '@/components/DashboardLayout';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

const glass = 'rounded-2xl border border-white/50 bg-gradient-to-br from-white/50 via-white/25 to-white/10 shadow-[0_8px_32px_rgba(31,38,135,0.18),inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(255,255,255,0.2)] backdrop-blur-xl';
const inputCls = 'h-11 w-full min-w-0 rounded-xl border-white/60 bg-white/30 text-base shadow-inner backdrop-blur-md placeholder:text-slate-500/70 focus-visible:bg-white/50 md:text-sm';

const DOCS: { key: string; label: string; required: boolean; accept: string; idle: string }[] = [
  { key: 'aadhaar_front_url', label: 'Aadhaar front', required: true, accept: 'image/*,.pdf', idle: 'Upload file' },
  { key: 'aadhaar_back_url', label: 'Aadhaar back', required: true, accept: 'image/*,.pdf', idle: 'Upload file' },
  { key: 'pan_card_url', label: 'PAN card', required: true, accept: 'image/*,.pdf', idle: 'Upload file' },
  { key: 'cancelled_cheque_url', label: 'Cancelled cheque', required: true, accept: 'image/*,.pdf', idle: 'Upload file' },
  { key: 'upi_qr_url', label: 'UPI QR', required: false, accept: 'image/*', idle: 'Upload image' },
];

export default function BankKycDetails() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [bankStatus, setBankStatus] = useState<string>('unverified');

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

      setFormData({
        bank_account_no: getValue('bank_account_no'),
        ifsc_code: getValue('ifsc_code'),
        pan_number: getValue('pan_number'),
        aadhaar_number: getValue('aadhaar_number'),
        pan_card_url: getValue('pan_card_url'),
        cancelled_cheque_url: getValue('cancelled_cheque_url'),
        upi_qr_url: getValue('upi_qr_url'),
        aadhaar_front_url: getValue('aadhaar_front_url'),
        aadhaar_back_url: getValue('aadhaar_back_url')
      });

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

  const field = (id: string, label: string, input: React.ReactNode) => (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium text-slate-700">{label} <span className="text-red-500">*</span></Label>
      {input}
    </div>
  );

  return (
    <DashboardLayout title="Bank & KYC Details" navItems={auditorNavItems} activeTab="bank-kyc">
      <div className="relative isolate mx-auto w-full max-w-4xl min-w-0 space-y-4 py-1 pb-24 sm:pb-6">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <div className="absolute -left-16 top-10 h-72 w-72 rounded-full bg-indigo-400/50 blur-3xl" />
          <div className="absolute right-0 top-1/3 h-80 w-80 rounded-full bg-sky-300/50 blur-3xl" />
          <div className="absolute bottom-10 left-1/4 h-72 w-72 rounded-full bg-violet-400/40 blur-3xl" />
        </div>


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

        <section className={`${glass} min-w-0 p-4 sm:p-6`}>
          <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">Payout details &amp; KYC</h2>
          <p className="mt-1 text-sm text-slate-600">Securely provide your banking information to receive audit payouts.</p>

          <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            {field('bank_account_no', 'Bank account number',
              <Input id="bank_account_no" name="bank_account_no" value={formData.bank_account_no} onChange={handleChange} type="password" inputMode="numeric" autoComplete="off" placeholder="Enter account number" className={inputCls} />)}
            {field('ifsc_code', 'IFSC code',
              <Input id="ifsc_code" name="ifsc_code" value={formData.ifsc_code} onChange={handleChange} placeholder="e.g. HDFC0001234" maxLength={11} autoCapitalize="characters" className={`${inputCls} uppercase`} />)}
            {field('pan_number', 'PAN number',
              <Input id="pan_number" name="pan_number" value={formData.pan_number} onChange={handleChange} placeholder="ABCDE1234F" maxLength={10} autoCapitalize="characters" className={`${inputCls} uppercase`} />)}
            {field('aadhaar_number', 'Aadhaar number',
              <Input id="aadhaar_number" name="aadhaar_number" value={formData.aadhaar_number} onChange={handleChange} placeholder="1234 5678 9012" maxLength={14} inputMode="numeric" className={inputCls} />)}
          </div>
        </section>

        <section className={`${glass} min-w-0 p-4 sm:p-6`}>
          <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">Document verification</h2>
          <div className="mt-5 grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {DOCS.map((d) => {
              const value = (formData as any)[d.key] as string;
              return (
                <div key={d.key} className="min-w-0 space-y-2">
                  <Label htmlFor={d.key} className="text-sm font-medium text-slate-700">
                    {d.label} {d.required ? <span className="text-red-500">*</span> : <span className="text-xs font-normal text-muted-foreground">(optional)</span>}
                  </Label>
                  <label
                    htmlFor={d.key}
                    className={`flex h-24 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-2 text-center transition-colors ${value ? 'border-green-500/70 bg-green-50/50 hover:bg-green-50/80' : 'border-indigo-300/60 bg-white/25 backdrop-blur-md hover:bg-white/50'
                      } ${uploadingField !== null ? 'pointer-events-none opacity-60' : ''}`}
                  >
                    {uploadingField === d.key ? <span className="animate-pulse text-sm text-muted-foreground">Uploading...</span>
                      : value ? <><span className="text-sm font-medium text-green-700">Uploaded</span><span className="mt-0.5 text-[11px] text-muted-foreground">Tap to replace</span></>
                        : <span className="text-sm font-medium">{d.idle}</span>}
                  </label>
                  <input id={d.key} type="file" accept={d.accept} className="sr-only" onChange={(e) => handleFileUpload(e, d.key)} disabled={uploadingField !== null} />
                  {value && (
                    <Button type="button" variant="outline" size="sm" onClick={() => handleViewDocument(value)} className="h-9 w-full rounded-lg border-indigo-200 bg-white/60 text-indigo-700 hover:bg-white/90">
                      View document
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/60 bg-white/70 p-3 backdrop-blur-xl sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
          <Button size="lg" className="h-12 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 font-semibold shadow-lg hover:from-indigo-700 hover:to-violet-700 sm:ml-auto sm:flex sm:w-auto sm:px-10" onClick={handleSave} disabled={saving || uploadingField !== null}>
            {saving ? 'Saving...' : bankStatus === 'pending' ? 'Update draft changes' : 'Submit for approval'}
          </Button>
        </div>
      </div>
    </DashboardLayout>
  );
}