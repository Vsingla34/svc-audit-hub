import { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  ArrowLeft, MapPin, Calendar, Clock, Info, Laptop,
  CheckCircle2, FileText, Upload, FileCheck, ExternalLink, Navigation, Shield, Lock, IndianRupee, AlertTriangle, ClipboardList
} from 'lucide-react';
import { format, isPast, isToday } from 'date-fns';
import { DashboardLayout, auditorNavItems, adminNavItems } from '@/components/DashboardLayout';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useProfileValidation } from '@/hooks/useProfileValidation';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { assignmentDays, payLabel, payParts } from '@/components/AssignmentCard';

export default function AssignmentDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, userRole } = useAuth();
  // Anyone who is not an admin can apply; the database enforces who is actually allowed.
  // Only employees apply. Employers and super admins never see the Apply button.
  const isApplicant = !!userRole ? !['admin', 'super_admin'].includes(userRole.toLowerCase()) : true;
  const { toast } = useToast();
  const routerLocation = useLocation();

  // The list screen hands over the job summary it already has, so the page paints instantly
  // and the full record fills in a moment later.
  const seed = (routerLocation.state as { preview?: any } | null)?.preview;
  const seeded = seed && seed.id === id ? { ...seed, _seed: true } : null;

  const [assignment, setAssignment] = useState<any>(seeded);
  const [loading, setLoading] = useState(!seeded);
  const [hasApplied, setHasApplied] = useState(false);

  // Validation States
  const [isBankKycComplete, setIsBankKycComplete] = useState(false);
  const [bankStatus, setBankStatus] = useState<string>('unverified');
  const [profileStatus, setProfileStatus] = useState<string>('unverified');
  const { isComplete: profileComplete, missingFields } = useProfileValidation();

  // Application Dialog State
  const [applyDialogOpen, setApplyDialogOpen] = useState(false);
  // Which verification step is missing when the auditor taps Apply.
  const [gate, setGate] = useState<null | 'kyc' | 'kyc_rejected' | 'profile_pending' | 'profile_rejected' | 'profile_incomplete'>(null);
  const [interestReason, setInterestReason] = useState('');
  const [submittingApp, setSubmittingApp] = useState(false);

  // Report Submission State
  const [reportSignedUrl, setReportSignedUrl] = useState<string | null>(null);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [uploadingReport, setUploadingReport] = useState(false);
  const [completionStatus, setCompletionStatus] = useState<string>('completed');
  const [incompleteReason, setIncompleteReason] = useState('');
  const [completionRemarks, setCompletionRemarks] = useState('');
  const [selectedReportFile, setSelectedReportFile] = useState<File | null>(null);

  useEffect(() => {
    if (id) {
      fetchAssignmentDetails();
    }
    if (user && isApplicant) {
      checkBankKycStatus();
      fetchAuditorProfileStatus();
    }
  }, [id, user, userRole]);

  const checkBankKycStatus = async () => {
    if (!user) return;
    try {
      const { data } = await supabase
        .from('bank_kyc_details')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      setIsBankKycComplete(!!data);
      if (data?.status) setBankStatus(data.status);
    } catch (error) {
      console.error('Error checking KYC:', error);
    }
  };

  const fetchAuditorProfileStatus = async () => {
    if (!user) return;
    try {
      const { data } = await supabase
        .from('auditor_profiles')
        .select('profile_status')
        .eq('user_id', user.id)
        .maybeSingle();
      if (data?.profile_status) setProfileStatus(data.profile_status);
    } catch (error) {
      console.error('Error fetching profile status:', error);
    }
  };

  const fetchAssignmentDetails = async () => {
    try {
      if (!assignment) setLoading(true);

      // One round trip: the full record, the safe preview and the application check run together.
      const [fullRes, previewRes, appRes] = await Promise.all([
        supabase.from('assignments').select('*').eq('id', id).maybeSingle(),
        (supabase as any).rpc('get_job_preview', { _id: id }),
        user && isApplicant
          ? supabase.from('applications').select('id').eq('assignment_id', id).eq('auditor_id', user.id).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      let job: any = fullRes.data;
      if (!job) {
        // Not yet verified: the database only lets us see the non-identifying preview of an open job.
        if (previewRes.error) throw previewRes.error;
        if (!previewRes.data) throw new Error('Assignment not found');
        job = { ...previewRes.data, _preview: true };
      }
      setAssignment(job);
      if (appRes.data) setHasApplied(true);

      if (job.report_url && !job.report_url.startsWith('http')) {
        const { data, error: signError } = await supabase.storage
          .from('kyc-documents')
          .createSignedUrl(job.report_url, 3600);
        if (!signError && data) {
          setReportSignedUrl(data.signedUrl);
        }
      }
    } catch (error: any) {
      console.error('Error fetching assignment:', error);
      toast({ title: 'Error', description: 'Could not load assignment details', variant: 'destructive' });
      navigate('/dashboard');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyClick = () => {
    if (!user) return;

    // KYC first: it is the step the auditor can complete right now.
    if (!isBankKycComplete) { setGate('kyc'); return; }
    if (bankStatus === 'rejected') { setGate('kyc_rejected'); return; }
    if (profileStatus === 'rejected') { setGate('profile_rejected'); return; }
    if (profileStatus !== 'approved') { setGate('profile_pending'); return; }
    if (!profileComplete) { setGate('profile_incomplete'); return; }

    setInterestReason('');
    setApplyDialogOpen(true);
  };

  const gateCopy = {
    kyc: { title: 'Submit your KYC to apply', text: 'You can browse every assignment, but applying needs your bank and KYC details on file. It only takes a few minutes.', cta: 'Submit KYC & bank details', to: '/bank-kyc' },
    kyc_rejected: { title: 'KYC needs attention', text: 'Your bank or KYC details were rejected. Please correct them and submit again before applying.', cta: 'Update KYC & bank details', to: '/bank-kyc' },
    profile_pending: { title: 'Profile approval pending', text: 'Your KYC is in. Our admin team still has to approve your profile before you can apply. You will be notified once it is done.', cta: 'Check profile status', to: '/profile-setup' },
    profile_rejected: { title: 'Profile was rejected', text: 'Your profile was not approved. Please review it, make the corrections and resubmit.', cta: 'Review profile', to: '/profile-setup' },
    profile_incomplete: { title: 'Finish your profile', text: `Please complete your profile before applying. Missing: ${missingFields.join(', ') || 'a few details'}.`, cta: 'Complete profile', to: '/profile-setup' },
  } as const;

  const submitApplication = async () => {
    if (!user || !id) return;

    if (!interestReason.trim()) {
      toast({ title: "Reason Required", description: "Please explain why you are interested in this assignment.", variant: "destructive" });
      return;
    }

    setSubmittingApp(true);
    try {
      // The applicant cap, the 'open' status check, verification and block
      // checks are all enforced by the database now (validate_application
      // trigger), and applicant_count is maintained by the sync_applicant_count
      // trigger.
      //
      // The old code read applicant_count, compared it in JS, then wrote
      // count + 1 back. That write was silently rejected by RLS for a
      // non-allotted auditor and the error was never checked, so the counter
      // never moved and the cap never actually fired. Read-then-write also
      // loses updates when two auditors apply at the same moment.
      const { error } = await supabase
        .from('applications')
        .insert({
          assignment_id: id,
          auditor_id: user.id,
          interest_reason: interestReason,
        });

      if (error) {
        // Postgres raises these with a readable message from the trigger.
        const msg = error.message || '';
        if (msg.includes('already reached')) {
          toast({ title: "Limit Reached", description: "This assignment has already reached its applicant limit.", variant: "destructive" });
        } else if (msg.includes('no longer open')) {
          toast({ title: "No Longer Open", description: "This assignment is no longer accepting applications.", variant: "destructive" });
        } else if (msg.includes('must be approved')) {
          toast({ title: "Verification Required", description: "Your profile and bank KYC must be approved before applying.", variant: "destructive" });
        } else if (msg.includes('blocked')) {
          toast({ title: "Account Blocked", description: "Your account is currently blocked from applying.", variant: "destructive" });
        } else if (msg.includes('duplicate key')) {
          toast({ title: "Already Applied", description: "You have already applied to this assignment.", variant: "destructive" });
        } else {
          throw error;
        }
        setApplyDialogOpen(false);
        fetchAssignmentDetails();
        return;
      }

      // The 'application_received' timeline entry is written by the
      // log_application_activity_trg trigger, so it cannot be skipped or forged.

      toast({ title: "Applied Successfully", description: "The client will be notified." });
      setHasApplied(true);
      setApplyDialogOpen(false);

    } catch (error: any) {
      toast({ title: "Application Failed", description: error.message, variant: "destructive" });
    } finally {
      setSubmittingApp(false);
    }
  };

  const handleReportSubmit = async () => {
    if (!assignment || !selectedReportFile) {
      toast({ title: 'Error', description: 'Please select a file', variant: 'destructive' });
      return;
    }
    if (completionStatus === 'incomplete' && !incompleteReason.trim()) {
      toast({ title: 'Error', description: 'Please provide a reason', variant: 'destructive' });
      return;
    }

    setUploadingReport(true);
    try {
      const fileExt = selectedReportFile.name.split('.').pop();
      const fileName = `report-${assignment.id}-${Date.now()}.${fileExt}`;
      const filePath = `${user?.id}/reports/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('kyc-documents')
        .upload(filePath, selectedReportFile);
      if (uploadError) throw uploadError;

      const updateData: any = {
        report_url: filePath,
        completion_status: completionStatus,
        completion_remarks: completionRemarks || null,
      };

      if (completionStatus === 'completed') {
        updateData.status = 'completed';
        updateData.completed_at = new Date().toISOString();
      } else {
        updateData.incomplete_reason = incompleteReason;
      }

      const { error: updateError } = await supabase
        .from('assignments')
        .update(updateData)
        .eq('id', assignment.id);
      if (updateError) throw updateError;

      toast({ title: "Success", description: 'Report submitted successfully!' });
      setReportDialogOpen(false);
      fetchAssignmentDetails();
    } catch (error: any) {
      toast({ title: 'Error', description: error.message, variant: 'destructive' });
    } finally {
      setUploadingReport(false);
    }
  };

  const navItems = isApplicant ? auditorNavItems : adminNavItems;

  if (loading) {
    return (
      <DashboardLayout title="Assignment Details" navItems={navItems}>
        <div className="flex h-[50vh] items-center justify-center">
          <p className="text-muted-foreground animate-pulse">Loading assignment details...</p>
        </div>
      </DashboardLayout>
    );
  }

  if (!assignment) return null;

  const isAllottedToMe = assignment.allotted_to === user?.id;
  const isAdmin = ['admin', 'super_admin'].includes(String(userRole).toLowerCase());
  // Super admins see every client name. An employer sees the client only on a job he posted.
  const isSuperAdmin = String(userRole).toLowerCase() === 'super_admin';
  const isMine = !!user && assignment.created_by === user.id;
  const canViewClientName = isSuperAdmin || (isAdmin && isMine) || isAllottedToMe;

  const displayTitle = canViewClientName
    ? (assignment.client_name || 'Unnamed Client')
    : (assignment.industry || 'Confidential Client');

  const displaySubtitle = canViewClientName
    ? assignment.branch_name
    : 'Branch details hidden until allotment';

  const auditDate = new Date(assignment.audit_date);
  const isActive = isToday(auditDate) || isPast(auditDate);
  const totalPayout = (assignment.fees || 0) + (assignment.ope || 0) + (assignment.reimbursement_food || 0) + (assignment.reimbursement_courier || 0) + (assignment.reimbursement_conveyance || 0);

  const applyButtonText = 'Apply Now';
  const isApplyDisabled = submittingApp;

  const days = assignmentDays(assignment);
  const pay = payParts(assignment);
  const glass =
    'rounded-2xl border border-white/60 bg-white/55 shadow-[0_8px_32px_rgba(67,56,202,0.10)] backdrop-blur-xl backdrop-saturate-150';
  const reimbursementTotal =
    Number(assignment.ope || 0) + Number(assignment.reimbursement_food || 0) +
    Number(assignment.reimbursement_courier || 0) + Number(assignment.reimbursement_conveyance || 0);
  const endDate = assignment.end_date || assignment.audit_date;
  const infoRows: [string, React.ReactNode][] = [
    ['Managed by', 'StockCheck360'],
    ['Assignment ID', assignment.assignment_code || '—'],
    ['Assignment type', (days ?? 1) >= 30 ? 'Long term' : 'Short term'],
    ['Nature of assignment', assignment.audit_type],
    ['Industry', assignment.industry || 'Not specified'],
    ['Resources required', Number(assignment.resources_required) || 1],
    ['Start date', format(auditDate, 'dd/MM/yyyy')],
    ['End date', endDate ? format(new Date(endDate), 'dd/MM/yyyy') : '—'],
    ['Duration', days ? `${days} ${days === 1 ? 'Day' : 'Days'}` : assignment.duration || 'Flexible'],
    ['Required qualification', assignment.qualification_required || 'Not specified'],
    ['Laptop required', assignment.laptop_required || assignment.requires_laptop ? 'Yes' : 'No'],
    ['Smartphone required', assignment.requires_smartphone ? 'Yes' : 'No'],
    ['Two-wheeler required', assignment.requires_bike ? 'Yes' : 'No'],
    ['Payout', payLabel(assignment)],
    ['Reimbursement', reimbursementTotal > 0 ? `Up to ₹${reimbursementTotal.toLocaleString('en-IN')}` : 'No'],
  ];

  const applyControl =
    isApplicant ? (
      hasApplied ? (
        <Button className="w-full cursor-default bg-green-600 hover:bg-green-700" disabled>
          <CheckCircle2 className="mr-2 h-4 w-4" /> Applied
        </Button>
      ) : (
        <Button
          className="h-11 w-full rounded-xl bg-indigo-600/90 text-base font-semibold shadow-md shadow-indigo-500/30 hover:bg-indigo-600"
          onClick={handleApplyClick}
          disabled={isApplyDisabled}
        >
          {applyButtonText}
        </Button>
      )
    ) : (
      <Button className="w-full" variant="outline" disabled>
        {assignment.status === 'open' ? 'Open for Applications' : assignment.status}
      </Button>
    );

  return (
    <DashboardLayout title="Assignment Details" navItems={navItems}>
      <div className="mx-auto max-w-6xl space-y-4">
        <Button variant="ghost" onClick={() => navigate(-1)} className="gap-2">
          <ArrowLeft className="h-4 w-4" /> Back to Jobs
        </Button>

        {isAllottedToMe && !isActive && (
          <Alert className="border-amber-200 bg-amber-50">
            <Lock className="h-4 w-4 text-amber-600" />
            <AlertTitle className="text-amber-800">Assignment Scheduled</AlertTitle>
            <AlertDescription className="text-amber-700">
              This audit is scheduled for <strong>{format(auditDate, 'dd MMMM yyyy')}</strong>.
              Actions like reporting and completion will become available on that day.
            </AlertDescription>
          </Alert>
        )}

        {/* ---------- Header ---------- */}
        <div className={`${glass} p-5`}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {assignment.assignment_code && (
                  <span className="rounded-md border border-dashed border-slate-400/60 bg-white/40 px-2 py-0.5 font-mono text-xs text-slate-600">
                    {assignment.assignment_code}
                  </span>
                )}
                <Badge className="bg-indigo-600/90 capitalize">{assignment.audit_type}</Badge>
                {!canViewClientName && (
                  <Badge variant="secondary" className="flex items-center gap-1 bg-white/60">
                    <Shield className="h-3 w-3" /> Confidential
                  </Badge>
                )}
              </div>
              <h2 className="break-words text-2xl font-bold tracking-tight text-slate-900">{displayTitle}</h2>
              {canViewClientName && assignment.branch_name && (
                <p className="mt-1 text-sm text-slate-600">Branch: {displaySubtitle}</p>
              )}
            </div>
            <div className="shrink-0 rounded-2xl border border-white/70 bg-white/50 px-4 py-3 text-left shadow-inner sm:text-right">
              <div className="text-2xl font-bold text-slate-900">{pay.amount}</div>
              <div className="text-sm text-slate-500">{pay.unit}</div>
            </div>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">

            {/* ---------- Location ---------- */}
            <section className={`${glass} p-5`}>
              <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
                <MapPin className="h-5 w-5 text-indigo-600" /> Location
              </h3>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-lg font-medium text-slate-900">{assignment.city}, {assignment.state}</p>
                  {assignment.address ? (
                    <p className="mt-1 break-words text-sm text-slate-600">
                      {assignment.address}{assignment.pincode ? ` - ${assignment.pincode}` : ''}
                    </p>
                  ) : assignment._preview ? (
                    <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
                      <Lock className="h-3.5 w-3.5" /> Exact address is shared once you are verified and selected.
                    </p>
                  ) : null}
                </div>
                <Button
                  className="shrink-0 rounded-xl bg-indigo-600/90 shadow-md shadow-indigo-500/30 hover:bg-indigo-600"
                  onClick={() => {
                    const query = assignment.address
                      ? `${assignment.address}, ${assignment.city}, ${assignment.state} ${assignment.pincode || ''}, India`
                      : `${assignment.city}, ${assignment.state}, India`;
                    window.open(`https://maps.google.com/?q=${encodeURIComponent(query)}`);
                  }}
                >
                  <Navigation className="mr-2 h-4 w-4" /> Directions
                </Button>
              </div>
            </section>

            {/* ---------- Assignment information ---------- */}
            <section className={`${glass} p-5`}>
              <h3 className="mb-2 flex items-center gap-2 text-base font-semibold text-slate-900">
                <ClipboardList className="h-5 w-5 text-indigo-600" /> Assignment information
              </h3>
              <dl className="divide-y divide-white/60">
                {infoRows.map(([label, value]) => (
                  <div key={label} className="flex items-start justify-between gap-6 py-2.5">
                    <dt className="text-sm text-slate-500">{label}</dt>
                    <dd className="max-w-[60%] break-words text-right text-sm font-medium text-slate-900">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* ---------- Payout breakdown ---------- */}
            <section className={`${glass} p-5`}>
              <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
                <IndianRupee className="h-5 w-5 text-indigo-600" /> Payout &amp; allowances
              </h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  [pay.unit === 'fixed fee' ? 'Base fee' : `Rate (${pay.unit})`, pay.amount],
                  ['OPE limit', assignment.ope > 0 ? `₹${Number(assignment.ope).toLocaleString('en-IN')}` : null],
                  ['Food limit', assignment.reimbursement_food > 0 ? `₹${Number(assignment.reimbursement_food).toLocaleString('en-IN')}` : null],
                  ['Conveyance', assignment.reimbursement_conveyance > 0 ? `₹${Number(assignment.reimbursement_conveyance).toLocaleString('en-IN')}` : null],
                  ['Courier', assignment.reimbursement_courier > 0 ? `₹${Number(assignment.reimbursement_courier).toLocaleString('en-IN')}` : null],
                ].filter(([, v]) => v).map(([label, v]) => (
                  <div key={label as string} className="rounded-xl border border-white/70 bg-white/50 p-3">
                    <div className="text-xs text-slate-500">{label}</div>
                    <div className="mt-0.5 font-semibold text-slate-900">{v}</div>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-sm text-slate-600">
                <span className="text-slate-500">Reimbursement guidelines: </span>
                {assignment.reimbursement || 'Standard company policy applies.'}
              </p>
            </section>

            {/* ---------- Additional information / terms ---------- */}
            {assignment.additional_info && (
              <section className={`${glass} p-5`}>
                <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-slate-900">
                  <Info className="h-5 w-5 text-indigo-600" /> Additional information
                </h3>
                <p className="whitespace-pre-line break-words text-sm leading-relaxed text-slate-700">
                  {assignment.additional_info}
                </p>
              </section>
            )}

            {isAllottedToMe && isActive && (
              <section className="mt-8 border-t pt-6">
                <h3 className="text-lg font-semibold mb-3 flex items-center gap-2">
                  <FileText className="h-5 w-5 text-primary" /> Report & Completion
                </h3>
                <div className="bg-muted/10 border rounded-xl p-6">
                  {assignment.report_url ? (
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <FileCheck className="h-8 w-8 text-green-600" />
                        <div>
                          <p className="font-medium">Report Submitted</p>
                          <p className="text-sm text-muted-foreground">Status: {assignment.completion_status}</p>
                        </div>
                      </div>
                      <Button variant="outline" onClick={() => reportSignedUrl && window.open(reportSignedUrl, '_blank')}>
                        <ExternalLink className="h-4 w-4 mr-2" /> View Report
                      </Button>
                    </div>
                  ) : (
                    <div className="text-center">
                      <p className="text-muted-foreground mb-4">Audit complete? Submit your report here.</p>
                      <Button onClick={() => setReportDialogOpen(true)}>
                        <Upload className="h-4 w-4 mr-2" /> Submit Report
                      </Button>
                    </div>
                  )}
                </div>
              </section>
            )}

          </div>

          {/* ---------- Apply (desktop sidebar) ---------- */}
          <aside className="hidden space-y-4 lg:block">
            <div className={`${glass} sticky top-2 space-y-4 p-5`}>
              <div className="space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-500"><Calendar className="h-4 w-4" /> Starts</span>
                  <span className="font-semibold text-slate-900">{format(auditDate, 'd MMM yyyy')}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-slate-500"><Clock className="h-4 w-4" /> Duration</span>
                  <span className="font-semibold text-slate-900">{days ? `${days} ${days === 1 ? 'day' : 'days'}` : assignment.duration || 'TBD'}</span>
                </div>
              </div>
              {applyControl}
            </div>
            {isAllottedToMe && (
              <Card className={!isActive ? 'opacity-60 grayscale' : ''}>
                <CardHeader><CardTitle className="text-base">Quick Actions</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <Button
                    className="w-full justify-start"
                    variant="outline"
                    disabled={!isActive}
                    onClick={() => {
                      const query = assignment.address
                        ? `${assignment.address}, ${assignment.city}, ${assignment.state} ${assignment.pincode || ''}, India`
                        : `${assignment.city}, ${assignment.state}, India`;
                      window.open(`https://maps.google.com/?q=${encodeURIComponent(query)}`);
                    }}
                  >
                    <Navigation className="h-4 w-4 mr-2" /> Navigate to Location
                  </Button>
                </CardContent>
              </Card>
            )}

          </aside>
        </div>

        {/* ---------- Apply (mobile, pinned to the bottom) ---------- */}
        <div className="sticky bottom-2 z-20 lg:hidden">
          <div className={`${glass} p-3`}>{applyControl}</div>
        </div>
      </div>

      <Dialog open={gate !== null} onOpenChange={(o) => !o && setGate(null)}>
        <DialogContent className="max-w-sm text-center">
          {gate && (
            <>
              <DialogHeader className="items-center">
                <div className="mb-2 flex h-16 w-16 items-center justify-center rounded-full bg-amber-100">
                  <AlertTriangle className="h-8 w-8 text-amber-600" />
                </div>
                <DialogTitle className="text-xl">{gateCopy[gate].title}</DialogTitle>
                <DialogDescription>{gateCopy[gate].text}</DialogDescription>
              </DialogHeader>
              <div className="mt-2 flex flex-col gap-3">
                <Button onClick={() => navigate(gateCopy[gate].to)}>{gateCopy[gate].cta}</Button>
                <Button variant="outline" onClick={() => setGate(null)}>Not now</Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={applyDialogOpen} onOpenChange={setApplyDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Apply for Assignment</DialogTitle>
            <DialogDescription>
              To help us select the best auditor, please tell us why you are a good fit.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="reason">Why are you interested?</Label>
              <Textarea
                id="reason"
                placeholder="e.g., I have 3 years of experience in stock audits..."
                value={interestReason}
                onChange={(e) => setInterestReason(e.target.value)}
                className="min-h-[120px]"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setApplyDialogOpen(false)}>Cancel</Button>
            <Button onClick={submitApplication} disabled={submittingApp || !interestReason.trim()}>
              {submittingApp ? 'Submitting...' : 'Submit Application'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={reportDialogOpen} onOpenChange={setReportDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Submit Report</DialogTitle></DialogHeader>
          <div className="space-y-4 pt-4">
            <div>
              <Label className="text-sm font-medium">Completion Status</Label>
              <RadioGroup value={completionStatus} onValueChange={setCompletionStatus} className="mt-2 space-y-2">
                <div className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-muted/5 cursor-pointer">
                  <RadioGroupItem value="completed" id="completed" />
                  <Label htmlFor="completed" className="flex-1 cursor-pointer">
                    <span className="font-medium">Completed</span>
                    <p className="text-xs text-muted-foreground">Audit was completed successfully</p>
                  </Label>
                </div>
                <div className="flex items-center space-x-2 p-3 border rounded-lg hover:bg-muted/5 cursor-pointer">
                  <RadioGroupItem value="incomplete" id="incomplete" />
                  <Label htmlFor="incomplete" className="flex-1 cursor-pointer">
                    <span className="font-medium">Incomplete</span>
                    <p className="text-xs text-muted-foreground">Audit could not be completed</p>
                  </Label>
                </div>
              </RadioGroup>
            </div>
            {completionStatus === 'incomplete' && (
              <div><Label className="text-sm font-medium">Reason for Incomplete</Label><Textarea value={incompleteReason} onChange={(e) => setIncompleteReason(e.target.value)} placeholder="Explain..." className="mt-2" /></div>
            )}
            <div><Label className="text-sm font-medium">Upload Report</Label><input type="file" accept=".pdf,.doc,.docx" onChange={(e) => setSelectedReportFile(e.target.files?.[0] || null)} className="mt-2 w-full text-sm border rounded-lg p-2 cursor-pointer" /></div>
            <div className="flex justify-end gap-2 pt-4"><Button variant="outline" onClick={() => setReportDialogOpen(false)}>Cancel</Button><Button onClick={handleReportSubmit} disabled={uploadingReport || !selectedReportFile}>{uploadingReport ? 'Uploading...' : 'Submit Report'}</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}