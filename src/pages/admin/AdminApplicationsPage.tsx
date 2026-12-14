import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth';
import { isSuperAdminRole } from '@/lib/roles';
import { SignedDocLink } from '@/components/SignedDocLink';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ADMIN_KEYS, fetchJobApplicationsData, fetchPendingKyc } from '@/lib/adminQueries';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from 'sonner';
import { Star, MapPin, Phone, Mail, MessageSquare, Landmark, ShieldAlert, UserCheck, Building2, UserCircle, UserX, ArrowRightLeft, CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { DashboardLayout, adminNavItems } from '@/components/DashboardLayout';
import { ApprovalDiffView } from '@/components/ApprovalDiffView';
import type { SupabaseClient } from '@supabase/supabase-js';

// Untyped handle for the new assignment_resources table until `supabase gen types` is re-run.
const db = supabase as unknown as SupabaseClient;

const KYC_TONES = {
  blue: { avatar: 'bg-blue-100 text-blue-700', button: 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100' },
  emerald: { avatar: 'bg-emerald-100 text-emerald-700', button: 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
} as const;

/** One pending Profile / Bank row: person on the left, review button on the right (full width on phones). */
function KycRow({ kyc, tone, label, icon, onReview }: {
  kyc: any; tone: keyof typeof KYC_TONES; label: string; icon: React.ReactNode; onReview: () => void;
}) {
  const t = KYC_TONES[tone];
  return (
    <div className="flex min-w-0 flex-col gap-3 bg-card p-4 transition-colors hover:bg-muted/10 sm:p-5 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 items-center gap-3 sm:gap-4">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-bold sm:h-12 sm:w-12 sm:text-lg ${t.avatar}`}>
          {kyc.profiles?.full_name?.charAt(0) || 'U'}
        </div>
        <div className="min-w-0">
          <h4 className="truncate font-semibold text-foreground">{kyc.profiles?.full_name || 'Unknown Auditor'}</h4>
          <p className="truncate text-sm text-muted-foreground">{kyc.profiles?.email || 'No email'}</p>
        </div>
      </div>
      <Button onClick={onReview} variant="outline" className={`w-full shadow-sm md:w-auto ${t.button}`}>
        {icon} {label}
      </Button>
    </div>
  );
}

export default function AdminApplicationsPage() {
  const queryClient = useQueryClient();
  const { userRole } = useAuth();
  // Employers review applicants to their own jobs only. Bank, KYC and profile approvals are super-admin work.
  const isSuper = isSuperAdminRole(userRole);
  const pageTitle = isSuper ? 'Applications & KYC' : 'Applicants';
  // Seed from the cache (filled right after sign-in) so the page opens instantly.
  const cachedApps = queryClient.getQueryData<any>(ADMIN_KEYS.jobApps);
  const [applications, setApplications] = useState<any[]>(cachedApps?.applications ?? []);
  const [auditorDetails, setAuditorDetails] = useState<Record<string, any>>(cachedApps?.auditorDetails ?? {});
  const [loading, setLoading] = useState(!cachedApps);

  // Dialog States
  const [appDetailOpen, setAppDetailOpen] = useState(false);
  const [viewingApplication, setViewingApplication] = useState<any>(null);
  const [applicantPhotoUrl, setApplicantPhotoUrl] = useState<string | null>(null);
  const [bankDetails, setBankDetails] = useState<any>(null);

  // KYC States
  const [selectedKycAuditor, setSelectedKycAuditor] = useState<any>(null);
  const [reviewType, setReviewType] = useState<'Profile' | 'Bank' | null>(null);

  // Reallocate State
  const [reallocateDialog, setReallocateDialog] = useState(false);
  const [activeAssignmentForRealloc, setActiveAssignmentForRealloc] = useState<any>(null);

  useEffect(() => {
    fetchJobApplications();
  }, []);

  const fetchJobApplications = async () => {
    try {
      const data = await fetchJobApplicationsData();
      queryClient.setQueryData(ADMIN_KEYS.jobApps, data);
      setApplications(data.applications);
      setAuditorDetails(data.auditorDetails);
    } catch (error: any) {
      toast.error("Error loading applications data: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  const { data: pendingKyc = [], isLoading: kycLoading } = useQuery({
    queryKey: [...ADMIN_KEYS.pendingKyc],
    queryFn: fetchPendingKyc,
    enabled: isSuper,
  });

  const pendingProfiles = pendingKyc.filter((k: any) => k.profile_status === 'pending');
  const pendingBanks = pendingKyc.filter((k: any) => k.bank_status === 'pending');

  const resolveApplication = useMutation({
    mutationFn: async ({ id, action, type, pendingData, userId }: { id: string, action: 'approve' | 'reject', type: 'Profile' | 'Bank', pendingData: any, userId: string }) => {
      const updatePayload: any = {};
      const safeData = pendingData ? { ...pendingData } : {};

      // SANITIZATION
      Object.keys(safeData).forEach(key => {
        if (safeData[key] === "") {
          if (key.startsWith('has_') || key.includes('laptop') || key.includes('smartphone') || key.includes('bike')) {
            safeData[key] = false;
          } else if (key.includes('count') || key.includes('years') || key.includes('radius')) {
            safeData[key] = 0;
          } else {
            safeData[key] = null;
          }
        }
      });

      if (type === 'Profile') {
        if (action === 'approve') {
          Object.assign(updatePayload, safeData);
          updatePayload.profile_status = 'approved';
          const { error: roleErr } = await supabase.from('profiles').update({ role: 'auditor' }).eq('id', userId);
          if (roleErr) throw new Error("Failed to update user role: " + roleErr.message);
        } else {
          updatePayload.profile_status = 'rejected';
        }
        updatePayload.pending_profile_data = null;
      } else {
        if (action === 'approve') {
          // CRITICAL SAFETY CHECK: Fetch, verify, and aggressively catch insert/update failures!
          const { data: existingBank, error: fetchErr } = await supabase.from('bank_kyc_details').select('id').eq('user_id', userId).maybeSingle();
          if (fetchErr) throw new Error("Failed to check existing bank records: " + fetchErr.message);

          if (existingBank) {
            const { error: updateErr } = await supabase.from('bank_kyc_details').update(safeData).eq('user_id', userId);
            if (updateErr) throw new Error("Database rejected Bank Update (RLS or Constraint): " + updateErr.message);
          } else {
            const { error: insertErr } = await supabase.from('bank_kyc_details').insert({ user_id: userId, ...safeData });
            if (insertErr) throw new Error("Database rejected Bank Insert (RLS or Constraint): " + insertErr.message);
          }
          updatePayload.bank_status = 'approved';
        } else {
          updatePayload.bank_status = 'rejected';
        }
        updatePayload.pending_bank_data = null;
      }

      // Finally, commit the status change if and ONLY IF the insert/updates above succeeded
      const { error: finalErr } = await supabase
        .from('auditor_profiles')
        .update(updatePayload)
        .eq('id', id);

      if (finalErr) throw new Error("Failed to finalize status update: " + finalErr.message);
    },
    onSuccess: (_, variables) => {
      toast.success(`${variables.type} changes ${variables.action}d successfully.`);
      setSelectedKycAuditor(null);
      setReviewType(null);
      queryClient.invalidateQueries({ queryKey: ['pending-kyc-applications'] });
    },
    onError: (error) => {
      toast.error(error.message || "Failed to process application.");
    }
  });

  const handleReviewKycClick = async (auditor: any, type: 'Profile' | 'Bank') => {
    setSelectedKycAuditor(auditor);
    setReviewType(type);
    if (type === 'Bank') await fetchBankDetails(auditor.user_id);
  };

  const fetchBankDetails = async (userId: string) => {
    setBankDetails(null);
    if (!isSuper) return;
    try {
      const { data, error } = await supabase.from('bank_kyc_details').select('*').eq('user_id', userId).maybeSingle();
      if (!error && data) setBankDetails(data);
    } catch (error) { console.error("Failed to fetch bank details", error); }
  };

  // Removed: hand-built `/object/public/kyc-documents/...` URLs with a hardcoded
  // project ref. The bucket is private, so those links never resolved. Document
  // links now render through <SignedDocLink/>, which mints a signed URL.

  useEffect(() => {
    const fetchAppImage = async () => {
      if (viewingApplication && auditorDetails[viewingApplication.auditor_id]) {
        const path = auditorDetails[viewingApplication.auditor_id].profile_photo_url;
        if (path) {
          if (path.startsWith('http') || path.startsWith('https')) {
            setApplicantPhotoUrl(path);
          } else {
            const { data } = await supabase.storage.from('kyc-documents').createSignedUrl(path, 3600);
            setApplicantPhotoUrl(data?.signedUrl || null);
          }
        } else setApplicantPhotoUrl(null);
      }
    };
    if (appDetailOpen) fetchAppImage(); else setApplicantPhotoUrl(null);
  }, [viewingApplication, appDetailOpen, auditorDetails]);

  const groupedApplications = useMemo(() => {
    const grouped: Record<string, { id: string, assignment: any, applicants: any[] }> = {};
    applications.forEach(app => {
      const assignId = app.assignment_id;
      if (!grouped[assignId]) {
        grouped[assignId] = { id: assignId, assignment: app.assignment || {}, applicants: [] };
      }
      grouped[assignId].applicants.push(app);
    });
    return grouped;
  }, [applications]);

  const openApplicationDetail = (app: any) => {
    setViewingApplication(app);
    setAppDetailOpen(true);
    fetchBankDetails(app.auditor_id);
  };

  // --- ASSIGNMENT ALLOCATION LOGIC ---
  const handleAllotAssignment = async (applicationId: string, assignmentId: string, auditorId: string) => {
    try {
      const { data: assignment } = await db
        .from('assignments')
        .select('client_name, city, resources_required')
        .eq('id', assignmentId)
        .single();
      const required: number = Math.max(1, Number(assignment?.resources_required) || 1);

      // How many seats are already filled (multi-auditor assignments).
      let filled = 0;
      if (required > 1) {
        const { count } = await db
          .from('assignment_resources')
          .select('id', { count: 'exact', head: true })
          .eq('assignment_id', assignmentId)
          .in('status', ['confirmed', 'completed']);
        filled = count ?? 0;
      }
      const seatsFullAfterThis = filled + 1 >= required;

      if (required > 1) {
        // First accepted auditor leads the team; allotted_to follows the lead automatically.
        const { error: seatError } = await db.from('assignment_resources').upsert(
          {
            assignment_id: assignmentId,
            auditor_id: auditorId,
            role: filled === 0 ? 'team_lead' : 'auditor',
            status: 'confirmed',
            confirmed_at: new Date().toISOString(),
          },
          { onConflict: 'assignment_id,auditor_id' }
        );
        if (seatError) throw seatError;
        if (seatsFullAfterThis) {
          const { error: statusError } = await supabase.from('assignments').update({ status: 'allotted' }).eq('id', assignmentId);
          if (statusError) throw statusError;
        }
      } else {
        // Single auditor: unchanged. The database creates the seat from allotted_to.
        const { error: assignError } = await supabase.from('assignments').update({ status: 'allotted', allotted_to: auditorId }).eq('id', assignmentId);
        if (assignError) throw assignError;
      }

      await supabase.from('applications').update({ status: 'accepted' }).eq('id', applicationId);

      await supabase.from('notifications').insert({
        user_id: auditorId,
        title: 'Application Accepted! 🎉',
        message: `You have been selected for the audit of ${assignment?.client_name || 'Client'} in ${assignment?.city || 'Location'}. Check 'My Assignments' for details.`,
        type: 'success',
        related_assignment_id: assignmentId,
        read: false
      });

      // Reject the rest only once every seat is filled.
      if (seatsFullAfterThis) {
        const { data: rejectedApps } = await supabase
          .from('applications')
          .select('id, auditor_id')
          .eq('assignment_id', assignmentId)
          .neq('id', applicationId)
          .neq('status', 'accepted');
        if (rejectedApps && rejectedApps.length > 0) {
          const rejectedIds = rejectedApps.map(a => a.id);
          await supabase.from('applications').update({ status: 'rejected' }).in('id', rejectedIds);

          const notifications = rejectedApps.map(app => ({
            user_id: app.auditor_id,
            title: 'Application Update',
            message: `Thank you for your interest in ${assignment?.client_name || 'the client'}. Another auditor was selected for this assignment.`,
            type: 'info',
            related_assignment_id: assignmentId,
            read: false
          }));
          await supabase.from('notifications').insert(notifications);
        }
      }

      toast.success(
        required > 1 && !seatsFullAfterThis
          ? `Seat ${filled + 1} of ${required} filled. Assignment stays open for the remaining seats.`
          : 'Assignment allotted & notifications sent!'
      );
      setAppDetailOpen(false);
      fetchJobApplications();
    } catch (error: any) { toast.error(error.message); }
  };

  const handleDeleteApplication = async (applicationId: string) => {
    if (!confirm('Are you sure you want to reject this application?')) return;
    try {
      const { error } = await supabase.from('applications').delete().eq('id', applicationId);
      if (error) throw error;
      toast.success('Application rejected.');
      setAppDetailOpen(false);
      fetchJobApplications();
    } catch (error: any) { toast.error(error.message); }
  };

  // --- FEATURE: REJECT ALL & REOPEN ---
  const handleRejectAllAndReopen = async (assignmentId: string) => {
    if (!window.confirm("Are you sure you want to reject all applicants and put this assignment back on the job board?")) return;
    try {
      await supabase.from('applications').update({ status: 'rejected' }).eq('assignment_id', assignmentId);
      await supabase.from('assignments').update({ applicant_count: 0 }).eq('id', assignmentId);
      toast.success("All applications rejected. Assignment is back on the job board!");
      fetchJobApplications();
    } catch (error: any) {
      toast.error("Error reopening assignment: " + error.message);
    }
  };

  // --- FEATURE: REALLOCATE (CHANGE AUDITOR) ---
  const handleChangeAuditor = async (newApplicationId: string, newAuditorId: string) => {
    if (!activeAssignmentForRealloc) return;
    try {
      const oldApplication = activeAssignmentForRealloc.applicants.find((a: any) => a.status === 'accepted');
      if (oldApplication) {
        await supabase.from('applications').update({ status: 'rejected' }).eq('id', oldApplication.id);
      }

      await supabase.from('applications').update({ status: 'accepted' }).eq('id', newApplicationId);

      await supabase.from('assignments').update({
        allotted_to: newAuditorId,
        tracking_details: null
      } as any).eq('id', activeAssignmentForRealloc.id);

      toast.success("Auditor changed successfully!");
      setReallocateDialog(false);
      setActiveAssignmentForRealloc(null);
      fetchJobApplications();
    } catch (error: any) {
      toast.error("Error changing auditor: " + error.message);
    }
  };

  const renderBankDetails = () => {
    if (!bankDetails) {
      return (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm text-amber-700">
          <ShieldAlert className="h-5 w-5" /> This user has not submitted their Bank & Identity details yet.
        </div>
      );
    }
    return (
      <div className="animate-in fade-in space-y-4 duration-300">
        <h3 className="flex items-center gap-2 border-b border-slate-200 pb-2 text-lg font-bold text-slate-900">
          <Landmark className="h-5 w-5 text-indigo-600" /> Bank & Identity Verification
        </h3>

        <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-sm text-white sm:grid-cols-2">
          <div><span className="mb-1 block text-slate-400">Bank Account Number</span> <span className="break-all font-medium">{bankDetails.bank_account_no || 'N/A'}</span></div>
          <div><span className="mb-1 block text-slate-400">IFSC Code</span> <span className="break-all font-medium uppercase">{bankDetails.ifsc_code || 'N/A'}</span></div>
          <div><span className="mb-1 block text-slate-400">PAN Number</span> <span className="break-all font-medium uppercase">{bankDetails.pan_number || 'N/A'}</span></div>
          <div><span className="mb-1 block text-slate-400">Aadhaar Number</span> <span className="break-all font-medium">{bankDetails.aadhaar_number || 'N/A'}</span></div>
        </div>

        <div>
          <h4 className="mb-3 font-semibold text-slate-900">Uploaded Documents</h4>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900 p-3 text-center">
              <span className="mb-2 text-sm font-semibold text-white">PAN Card</span>
              {<SignedDocLink path={bankDetails.pan_card_url} label="View Document" className="flex w-fit items-center gap-1 text-sm font-medium text-indigo-300 hover:underline" />}
            </div>
            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900 p-3 text-center">
              <span className="mb-2 text-sm font-semibold text-white">Aadhaar Front</span>
              {<SignedDocLink path={bankDetails.aadhaar_front_url} label="View Document" className="flex w-fit items-center gap-1 text-sm font-medium text-indigo-300 hover:underline" />}
            </div>
            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900 p-3 text-center">
              <span className="mb-2 text-sm font-semibold text-white">Aadhaar Back</span>
              {<SignedDocLink path={bankDetails.aadhaar_back_url} label="View Document" className="flex w-fit items-center gap-1 text-sm font-medium text-indigo-300 hover:underline" />}
            </div>
            <div className="flex min-w-0 flex-col items-center justify-center rounded-xl border border-slate-800 bg-slate-900 p-3 text-center">
              <span className="mb-2 text-sm font-semibold text-white">Cancelled Cheque</span>
              {<SignedDocLink path={bankDetails.cancelled_cheque_url} label="View Document" className="flex w-fit items-center gap-1 text-sm font-medium text-indigo-300 hover:underline" />}
            </div>
          </div>
        </div>
      </div>
    );
  };

  if (loading || kycLoading) {
    return <DashboardLayout title={pageTitle} navItems={adminNavItems} activeTab="applications">
      <div className="flex items-center justify-center h-64 text-muted-foreground animate-pulse">Loading applications and KYC data...</div>
    </DashboardLayout>;
  }

  return (
    <DashboardLayout title={pageTitle} navItems={adminNavItems} activeTab="applications">
      <div className="mx-auto w-full min-w-0 max-w-[1600px] space-y-6 sm:space-y-8">

        {/* --- SECTION 1: PENDING JOB APPLICATIONS & REALLOCATIONS --- */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="min-w-0 text-lg font-bold tracking-tight sm:text-2xl">{isSuper ? 'Assignment Applications' : 'Applicants to your assignments'}</h2>
            <Badge variant="secondary" className="shrink-0 whitespace-nowrap text-sm sm:text-base">{applications.length} pending</Badge>
          </div>

          {applications.length === 0 ? (
            <Card><CardContent className="py-12 text-center text-muted-foreground bg-muted/10 border-dashed">No actionable assignment applications</CardContent></Card>
          ) : (
            <div className="grid gap-4 sm:gap-6">
              {Object.entries(groupedApplications).map(([assignmentId, group]) => {
                const isAllotted = group.assignment?.status === 'allotted';

                return (
                  <Card key={assignmentId} className={`overflow-hidden border-l-4 ${isAllotted ? 'border-l-green-500' : 'border-l-[#4338CA]'}`}>
                    <CardHeader className="border-b bg-muted/10 p-4 pb-3 sm:p-5 sm:pb-3">
                      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-start md:gap-4">
                        <div className="min-w-0">
                          <CardTitle className="break-words text-base leading-snug sm:text-lg">{group.assignment?.client_name || 'Unknown Client'} - {group.assignment?.branch_name || 'N/A'}</CardTitle>
                          <CardDescription className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <MapPin className="h-3 w-3" /> {group.assignment?.city || 'Unknown'}, {group.assignment?.state || 'Unknown'}
                            <span className="text-muted-foreground/30">•</span>
                            <span>{group.assignment?.audit_type || 'Audit'}</span>
                            <span className="text-muted-foreground/30">•</span>
                            <Badge variant={isAllotted ? 'default' : 'secondary'} className={isAllotted ? 'bg-green-600 hover:bg-green-600' : ''}>
                              {isAllotted ? 'Allotted' : 'Pending Allocation'}
                            </Badge>
                          </CardDescription>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-end">
                          <Badge variant="outline" className="bg-background">{group.applicants.length} / 5 Applicants</Badge>
                          {!isAllotted && (
                            <Button size="sm" variant="destructive" className="h-9 w-full sm:h-8 sm:w-auto" onClick={() => handleRejectAllAndReopen(assignmentId)}>
                              <UserX className="h-3.5 w-3.5 mr-1.5" /> Reject All & Reopen
                            </Button>
                          )}
                          {isAllotted && group.applicants.length > 1 && (
                            <Button variant="outline" size="sm" className="h-9 w-full sm:h-8 sm:w-auto" onClick={() => { setActiveAssignmentForRealloc({ ...group, id: assignmentId }); setReallocateDialog(true); }}>
                              <ArrowRightLeft className="h-4 w-4 mr-2 text-primary" /> Change Auditor
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="p-0">
                      {isAllotted ? (
                        (() => {
                          const allottedApp = group.applicants.find(a => a.status === 'accepted');
                          if (!allottedApp) return <div className="p-6 text-destructive italic">Error: Auditor data missing</div>;
                          const details = auditorDetails[allottedApp.auditor_id] || {};

                          return (
                            <div className="p-4 sm:p-6">
                              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:mb-4 sm:text-sm">Currently Allotted To</h4>
                              <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-white/60 bg-white/50 p-3.5 sm:flex-row sm:items-center sm:p-4">
                                <div className="flex min-w-0 max-w-full items-center gap-3 sm:gap-4">
                                  <Avatar className="h-10 w-10 shrink-0 border sm:h-12 sm:w-12">
                                    <AvatarFallback className="bg-primary/10 text-primary font-bold">
                                      {allottedApp.auditor?.full_name?.substring(0, 2).toUpperCase() || 'U'}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <h4 className="truncate text-base font-bold sm:text-lg">{allottedApp.auditor?.full_name}</h4>
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
                                      <span className="flex items-center gap-1"><Star className="h-3.5 w-3.5 text-yellow-500 fill-yellow-500" /> {details.rating || 'New'}</span>
                                      <span>•</span>
                                      <span>{allottedApp.auditor?.phone || 'No phone'}</span>
                                    </div>
                                  </div>
                                </div>
                                <Badge variant="default" className="bg-green-100 text-green-800 hover:bg-green-100">
                                  <CheckCircle2 className="h-4 w-4 mr-1.5" /> Allocated
                                </Badge>
                              </div>
                            </div>
                          );
                        })()
                      ) : (
                        <>
                          {/* Phones: one compact card per applicant */}
                          <div className="divide-y md:hidden">
                            {group.applicants.map((app: any) => {
                              const details = auditorDetails[app.auditor_id] || {};
                              return (
                                <div key={app.id} className="space-y-3 p-4">
                                  <div className="flex items-start gap-3">
                                    <Avatar className="h-10 w-10 shrink-0 border">
                                      <AvatarFallback className="bg-primary/10 font-bold text-primary">
                                        {app.auditor?.full_name?.substring(0, 2).toUpperCase() || 'U'}
                                      </AvatarFallback>
                                    </Avatar>
                                    <div className="min-w-0 flex-1">
                                      <div className="truncate font-semibold">{app.auditor?.full_name || 'Unknown User'}</div>
                                      <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"><Mail className="h-3 w-3 shrink-0" /><span className="truncate">{app.auditor?.email || 'N/A'}</span></div>
                                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground"><Phone className="h-3 w-3 shrink-0" />{app.auditor?.phone || 'N/A'}</div>
                                    </div>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 text-xs">
                                    <span className="rounded-full bg-muted/60 px-2.5 py-1 font-medium">{details.experience_years || 0} yrs exp</span>
                                    <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-700"><Star className="h-3 w-3 fill-amber-500 text-amber-500" />{details.rating || 0}</span>
                                    <span className="text-muted-foreground">Applied {app.applied_at ? new Date(app.applied_at).toLocaleDateString() : 'Unknown'}</span>
                                  </div>
                                  <Button size="sm" variant="outline" className="h-10 w-full border-[#4338CA]/30 text-[#4338CA] hover:bg-[#4338CA]/10" onClick={() => openApplicationDetail(app)}>
                                    Review application
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                          {/* Tablets and desktops: the table */}
                          <div className="hidden md:block">
                            <Table>
                              <TableHeader>
                                <TableRow className="bg-muted/5 hover:bg-muted/5">
                                  <TableHead className="w-[30%]">Auditor Details</TableHead>
                                  <TableHead>Experience</TableHead>
                                  <TableHead>Rating</TableHead>
                                  <TableHead>Applied On</TableHead>
                                  <TableHead className="text-right">Action</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {group.applicants.map((app: any) => {
                                  const details = auditorDetails[app.auditor_id] || {};
                                  return (
                                    <TableRow key={app.id}>
                                      <TableCell>
                                        <div className="font-medium text-base">{app.auditor?.full_name || 'Unknown User'}</div>
                                        <div className="text-xs text-muted-foreground flex flex-col gap-0.5 mt-0.5">
                                          <span className="flex items-center gap-1"><Mail className="h-3 w-3" /> {app.auditor?.email || 'N/A'}</span>
                                          <span className="flex items-center gap-1"><Phone className="h-3 w-3" /> {app.auditor?.phone || 'N/A'}</span>
                                        </div>
                                      </TableCell>
                                      <TableCell className="font-medium">{details.experience_years || 0} Years</TableCell>
                                      <TableCell>
                                        <div className="flex items-center gap-1 bg-amber-50 px-2 py-1 rounded-full w-fit">
                                          <Star className="h-3 w-3 text-amber-500 fill-amber-500" />
                                          <span className="text-xs font-semibold text-amber-700">{details.rating || 0}</span>
                                        </div>
                                      </TableCell>
                                      <TableCell className="text-muted-foreground text-sm">
                                        {app.applied_at ? new Date(app.applied_at).toLocaleDateString() : 'Unknown'}
                                      </TableCell>
                                      <TableCell className="text-right">
                                        <Button size="sm" variant="outline" className="border-[#4338CA]/30 text-[#4338CA] hover:bg-[#4338CA]/10" onClick={() => openApplicationDetail(app)}>
                                          Review
                                        </Button>
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        {isSuper && (<>
          <Separator />

          {/* --- SECTION 2: PROFILE APPROVALS --- */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-2 text-lg font-bold tracking-tight sm:text-2xl">
                <UserCircle className="h-5 w-5 shrink-0 text-blue-600 sm:h-6 sm:w-6" /> <span className="min-w-0">Auditor Profile Approvals</span>
              </h2>
              <Badge variant="secondary" className="shrink-0 whitespace-nowrap border-none bg-blue-100 text-sm text-blue-700 hover:bg-blue-100 sm:text-base">{pendingProfiles.length} pending</Badge>
            </div>

            <Card>
              <CardContent className="p-0">
                {pendingProfiles.length === 0 ? <p className="border border-dashed bg-muted/10 px-4 py-10 text-center text-sm text-muted-foreground sm:py-12 sm:text-base">No pending profiles to review.</p> : (
                  <div className="grid grid-cols-1 gap-0 divide-y">
                    {pendingProfiles.map((kyc: any) => (
                      <KycRow key={kyc.id} kyc={kyc} tone="blue" label="Review Profile Details" icon={<UserCheck className="mr-2 h-4 w-4" />} onReview={() => handleReviewKycClick(kyc, 'Profile')} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Separator />

          {/* --- SECTION 3: BANK & KYC APPROVALS --- */}
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex min-w-0 items-center gap-2 text-lg font-bold tracking-tight sm:text-2xl">
                <Landmark className="h-5 w-5 shrink-0 text-emerald-600 sm:h-6 sm:w-6" /> <span className="min-w-0">Bank & Identity Approvals</span>
              </h2>
              <Badge variant="secondary" className="shrink-0 whitespace-nowrap border-none bg-emerald-100 text-sm text-emerald-700 hover:bg-emerald-100 sm:text-base">{pendingBanks.length} pending</Badge>
            </div>

            <Card>
              <CardContent className="p-0">
                {pendingBanks.length === 0 ? <p className="border border-dashed bg-muted/10 px-4 py-10 text-center text-sm text-muted-foreground sm:py-12 sm:text-base">No pending bank details to review.</p> : (
                  <div className="grid grid-cols-1 gap-0 divide-y">
                    {pendingBanks.map((kyc: any) => (
                      <KycRow key={kyc.id} kyc={kyc} tone="emerald" label="Review Bank & KYC" icon={<Building2 className="mr-2 h-4 w-4" />} onReview={() => handleReviewKycClick(kyc, 'Bank')} />
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>)}

      </div>

      {/* --- DIALOGS --- */}

      {/* JOB Application Detail Dialog */}
      <Dialog open={appDetailOpen} onOpenChange={setAppDetailOpen}>
        <DialogContent className="flex max-w-3xl flex-col gap-0 overflow-hidden border-slate-200 bg-white p-0 backdrop-blur-none sm:p-0">
          <DialogHeader className="shrink-0 border-b border-slate-200 bg-white px-5 py-3 pr-12 text-left sm:px-6 sm:py-4">
            <DialogTitle className="text-xl text-slate-900 sm:text-2xl">Application Review</DialogTitle>
            <DialogDescription className="hidden text-slate-500 sm:block">Detailed analysis of applicant profile</DialogDescription>
          </DialogHeader>

          {viewingApplication && auditorDetails[viewingApplication.auditor_id] ? (
            <>
              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain bg-white px-5 py-5 sm:px-6">
                <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-slate-100 sm:grid-cols-2 sm:gap-6">
                  <div className="min-w-0 space-y-3">
                    <div className="flex items-center gap-3">
                      <Avatar className="h-14 w-14 shrink-0 border-2 border-slate-600">
                        <AvatarImage src={applicantPhotoUrl || ''} className="object-cover" />
                        <AvatarFallback className="bg-slate-700 text-xl font-bold text-white">
                          {viewingApplication.auditor?.full_name?.charAt(0) || 'U'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <h3 className="break-words text-lg font-bold leading-tight text-white">{viewingApplication.auditor?.full_name || 'Unknown Auditor'}</h3>
                        <div className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-400">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span className="min-w-0 break-words">
                            {auditorDetails[viewingApplication.auditor_id].base_city || 'Unknown'}, {auditorDetails[viewingApplication.auditor_id].base_state || 'Unknown'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-1.5 pt-1 text-sm">
                      <div className="flex items-start gap-2"><Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><span className="min-w-0 break-all">{viewingApplication.auditor?.email || 'N/A'}</span></div>
                      <div className="flex items-start gap-2"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" /><span className="min-w-0 break-all">{viewingApplication.auditor?.phone || 'N/A'}</span></div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-700 bg-slate-800 p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Experience</div>
                      <div className="text-lg font-semibold text-white">{auditorDetails[viewingApplication.auditor_id].experience_years || 0} Years</div>
                    </div>
                    <div className="rounded-xl border border-slate-700 bg-slate-800 p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Rating</div>
                      <div className="flex items-center gap-1 text-lg font-semibold text-white">
                        {auditorDetails[viewingApplication.auditor_id].rating || 0} <Star className="h-4 w-4 fill-amber-500 text-amber-500" />
                      </div>
                    </div>
                    <div className="col-span-2 rounded-xl border border-slate-700 bg-slate-800 p-3">
                      <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Core Competency</div>
                      <div className="break-words font-medium text-indigo-300">{auditorDetails[viewingApplication.auditor_id].core_competency || 'N/A'}</div>
                    </div>
                  </div>
                </div>

                <div>
                  <Label className="mb-2 flex items-center gap-2 font-semibold text-slate-900">
                    <MessageSquare className="h-4 w-4" /> Why they applied
                  </Label>
                  <div className="break-words rounded-xl border border-slate-800 border-l-4 border-l-indigo-400 bg-slate-900 p-4 text-sm italic text-slate-100">
                    "{viewingApplication.interest_reason || 'No specific reason provided.'}"
                  </div>
                </div>

                {isSuper && renderBankDetails()}
              </div>

              <DialogFooter className="grid shrink-0 grid-cols-2 gap-2 border-t border-slate-200 bg-white px-5 py-3 sm:flex sm:flex-row sm:justify-end sm:space-x-0 sm:px-6 sm:py-4">
                <Button className="col-span-2 w-full bg-green-600 hover:bg-green-700 sm:order-3 sm:w-auto" onClick={() => handleAllotAssignment(viewingApplication.id, viewingApplication.assignment_id, viewingApplication.auditor_id)}>
                  Accept & Allot Assignment
                </Button>
                <Button variant="destructive" className="w-full sm:order-2 sm:w-auto" onClick={() => handleDeleteApplication(viewingApplication.id)}>Reject<span className="hidden sm:inline">&nbsp;Application</span></Button>
                <Button variant="outline" className="w-full border-slate-300 bg-white text-slate-900 hover:bg-slate-100 sm:order-1 sm:w-auto" onClick={() => setAppDetailOpen(false)}>Close<span className="hidden sm:inline">&nbsp;Review</span></Button>
              </DialogFooter>
            </>
          ) : (
            <div className="bg-white py-10 text-center text-slate-500">Loading profile details...</div>
          )}
        </DialogContent>
      </Dialog>

      {/* REALLOCATE (CHANGE AUDITOR) DIALOG */}
      <Dialog open={reallocateDialog} onOpenChange={setReallocateDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Change Auditor</DialogTitle>
            <DialogDescription>
              Select an alternate applicant. This will immediately remove the current auditor and notify the new one.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            {activeAssignmentForRealloc?.applicants.filter((a: any) => a.status !== 'accepted').length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No other applicants available for this assignment.</div>
            ) : (
              <div className="divide-y divide-white/60 overflow-hidden rounded-2xl border border-white/60 bg-white/40">
                {activeAssignmentForRealloc?.applicants.filter((a: any) => a.status !== 'accepted').map((app: any) => {
                  const details = auditorDetails[app.auditor_id] || {};
                  return (
                    <div key={app.id} className="flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center sm:gap-4">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar className="h-10 w-10 border shrink-0">
                          <AvatarFallback className="bg-primary/10 text-primary">{app.auditor?.full_name?.substring(0, 2).toUpperCase() || 'U'}</AvatarFallback>
                        </Avatar>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-bold text-sm">{app.auditor?.full_name}</h4>
                            <span className="text-xs bg-yellow-100 text-yellow-800 px-1.5 py-0.5 rounded flex items-center"><Star className="h-3 w-3 mr-0.5 fill-yellow-500 text-yellow-500" />{details.rating || 'New'}</span>
                          </div>
                          <span className="text-xs text-muted-foreground">Exp: {details.experience_years || 0} Yrs • {details.base_city || 'Unknown City'}</span>
                        </div>
                      </div>
                      <Button size="sm" variant="outline" className="w-full sm:w-auto border-primary/20 text-primary hover:bg-primary hover:text-white" onClick={() => handleChangeAuditor(app.id, app.auditor_id)}>
                        Select & Allocate
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReallocateDialog(false)}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* --- DIFF MODAL --- */}
      <Dialog open={!!selectedKycAuditor} onOpenChange={(open) => !open && setSelectedKycAuditor(null)}>
        <DialogContent className="flex max-w-4xl flex-col gap-0 overflow-hidden border-0 p-0 sm:p-0">
          {selectedKycAuditor && reviewType && (
            <ApprovalDiffView
              type={reviewType}
              currentData={reviewType === 'Profile' ? selectedKycAuditor : (bankDetails || {})}
              pendingData={reviewType === 'Profile' ? selectedKycAuditor.pending_profile_data : selectedKycAuditor.pending_bank_data}
              isProcessing={resolveApplication.isPending}
              onApprove={() => resolveApplication.mutate({
                id: selectedKycAuditor.id,
                userId: selectedKycAuditor.user_id,
                action: 'approve',
                type: reviewType,
                pendingData: reviewType === 'Profile' ? selectedKycAuditor.pending_profile_data : selectedKycAuditor.pending_bank_data
              })}
              onReject={() => resolveApplication.mutate({
                id: selectedKycAuditor.id,
                userId: selectedKycAuditor.user_id,
                action: 'reject',
                type: reviewType,
                pendingData: null
              })}
            />
          )}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}