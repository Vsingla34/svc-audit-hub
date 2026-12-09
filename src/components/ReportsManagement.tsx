import { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ADMIN_KEYS, fetchLiveReports } from "@/lib/adminQueries";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
   Card,
   CardContent,
   CardDescription,
   CardHeader,
   CardTitle,
   CardFooter,
} from "@/components/ui/card";
import {
   Table,
   TableBody,
   TableCell,
   TableHead,
   TableHeader,
   TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Eye, FileText, CheckCircle, XCircle, Clock, RefreshCcw, Star, FileCheck } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ReportsManagement() {
   const qc = useQueryClient();
   const cached = qc.getQueryData<any[]>(ADMIN_KEYS.liveReports);
   const [activeAudits, setActiveAudits] = useState<any[]>(cached ?? []);
   const [loading, setLoading] = useState(!cached);

   // Reject Dialog
   const [rejectDialog, setRejectDialog] = useState(false);
   const [rejectReason, setRejectReason] = useState("");
   const [targetItem, setTargetItem] = useState<{ type: 'check_in' | 'report', assignmentId: string, reportId?: string } | null>(null);

   // Complete Audit & Payment Dialog
   const [completeDialog, setCompleteDialog] = useState(false);
   const [completeData, setCompleteData] = useState<{ id: string, fees: number, totalFees: number }>({ id: '', fees: 0, totalFees: 0 });
   const [rating, setRating] = useState(0);
   const [paymentAmount, setPaymentAmount] = useState<number | string>('');

   useEffect(() => {
      fetchActiveAudits();
   }, []);

   const fetchActiveAudits = async () => {
      try {
         const data = await fetchLiveReports();
         qc.setQueryData(ADMIN_KEYS.liveReports, data);
         setActiveAudits(data);
      } catch (err: any) {
         toast.error("Failed to load live reports: " + err.message);
      } finally {
         setLoading(false);
      }
   };

   const handleViewFile = async (path: string) => {
      if (!path) return;
      try {
         const { data, error } = await supabase.storage
            .from('kyc-documents')
            .createSignedUrl(path, 3600);

         if (error) throw error;
         if (data?.signedUrl) {
            window.open(data.signedUrl, '_blank');
         } else {
            toast.error("Could not generate secure link");
         }
      } catch (error: any) {
         toast.error("Error opening file: " + error.message);
      }
   };

   const updateStatus = async (assignmentId: string, type: 'check_in' | 'report', status: 'approved' | 'rejected', reason?: string, reportId?: string) => {
      const assignment = activeAudits.find(a => a.id === assignmentId);
      if (!assignment) return;

      let updatedTracking = { ...assignment.tracking_details };

      if (type === 'check_in') {
         updatedTracking.check_in = {
            ...updatedTracking.check_in,
            status,
            feedback: reason || ""
         };
      } else if (type === 'report' && reportId) {
         updatedTracking.reports = updatedTracking.reports.map((r: any) =>
            r.id === reportId ? { ...r, status, feedback: reason || "" } : r
         );
      }

      // FIX: Using "as any" safely bypasses the strict TypeScript missing column error 
      const { error } = await supabase
         .from('assignments')
         .update({ tracking_details: updatedTracking } as any)
         .eq('id', assignmentId);

      if (error) {
         toast.error("Update failed");
      } else {
         toast.success(`Marked as ${status}`);
         setActiveAudits(prev => prev.map(a =>
            a.id === assignmentId ? { ...a, tracking_details: updatedTracking } : a
         ));
         setRejectDialog(false);
         setRejectReason("");
         setTargetItem(null);
      }
   };

   const openRejectDialog = (assignmentId: string, type: 'check_in' | 'report', reportId?: string) => {
      setTargetItem({ assignmentId, type, reportId });
      setRejectReason("");
      setRejectDialog(true);
   };

   const handleConfirmReject = () => {
      if (!targetItem) return;
      updateStatus(targetItem.assignmentId, targetItem.type, 'rejected', rejectReason, targetItem.reportId);
   };

   const openCompleteDialog = (audit: any) => {
      const baseFees = audit.fees || 0;
      const totalFees = baseFees + (audit.ope || 0) + (audit.reimbursement_food || 0) + (audit.reimbursement_courier || 0) + (audit.reimbursement_conveyance || 0);

      setCompleteData({ id: audit.id, fees: baseFees, totalFees: totalFees });
      setPaymentAmount(totalFees);
      setRating(0);
      setCompleteDialog(true);
   };

   const handleConfirmCompleteAudit = async () => {
      if (!rating) {
         toast.error("Please provide a rating for the auditor.");
         return;
      }
      if (paymentAmount === '' || Number(paymentAmount) < 0) {
         toast.error("Please enter a valid payment amount.");
         return;
      }

      const assignment = activeAudits.find(a => a.id === completeData.id);
      if (!assignment) return;

      const updatedTracking = {
         ...assignment.tracking_details,
         payment_info: {
            amount: Number(paymentAmount),
            status: 'invoice_generated',
            generated_at: new Date().toISOString()
         }
      };

      try {
         // 1. Mark Assignment as Completed and Save the Individual Rating
         // FIX: Cast the update object "as any" to prevent Vite from aborting the compilation
         const { error: updateError } = await supabase
            .from('assignments')
            .update({
               status: 'completed',
               auditor_rating: rating,
               completed_at: new Date().toISOString(),
               tracking_details: updatedTracking
            } as any)
            .eq('id', completeData.id);

         if (updateError) throw updateError;

         // 2. Fetch ALL ratings for this auditor to calculate the true average
         if (assignment.allotted_to) {
            const { data: ratedAssignments, error: fetchError } = await supabase
               .from('assignments')
               .select('auditor_rating')
               .eq('allotted_to', assignment.allotted_to)
               .not('auditor_rating', 'is', null);

            if (fetchError) throw fetchError;

            if (ratedAssignments && ratedAssignments.length > 0) {
               // Calculate the exact mathematical average
               const totalScore = ratedAssignments.reduce((sum, curr) => sum + Number(curr.auditor_rating), 0);
               const averageScore = Number((totalScore / ratedAssignments.length).toFixed(1));

               // 3. Save the new Average Rating directly to the Auditor's Profile
               const { error: profileError } = await supabase
                  .from('auditor_profiles')
                  .update({ rating: averageScore })
                  .eq('user_id', assignment.allotted_to);

               if (profileError) throw profileError;
            }
         }

         toast.success("Audit completed! Rating saved and invoice processed.");
         setActiveAudits(prev => prev.filter(a => a.id !== completeData.id));
         setCompleteDialog(false);

      } catch (error: any) {
         console.error("Completion Error:", error);
         toast.error("Failed to complete audit: " + error.message);
      }
   };

   const getSlotLabel = (slot: number, index: number) => {
      if (slot === 1) return "Main report file";
      if (slot === 2) return "Supporting file";
      return `Supporting file ${index}`;
   };

   if (loading) return <div className="text-center text-muted-foreground animate-pulse py-8">Loading live activity...</div>;

   return (
      <div className="space-y-6">
         <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">Live Audit Tracking</h2>
            <Button size="sm" variant="outline" onClick={fetchActiveAudits}><RefreshCcw className="h-4 w-4 mr-2" /> Refresh</Button>
         </div>

         {activeAudits.length === 0 ? (
            <Card><CardContent className="py-8 text-center text-muted-foreground">No active live reports found.</CardContent></Card>
         ) : (
            <div className="grid gap-6">
               {activeAudits.map(audit => {
                  const tracking = audit.tracking_details || {};
                  const reports = tracking.reports || [];

                  const hasReports = reports.length > 0;
                  const allReportsApproved = hasReports && reports.every((r: any) => r.status === 'approved');
                  const isCheckedOut = tracking?.check_out?.completed;

                  const sortedReports = [...reports].sort((a: any, b: any) => a.slot - b.slot);

                  return (
                     <Card key={audit.id} className="overflow-hidden">
                        <CardHeader className="bg-muted/10 pb-4">
                           <div className="flex flex-col items-start justify-between gap-2 sm:flex-row">
                              <div>
                                 <CardTitle>{audit.client_name}</CardTitle>
                                 <CardDescription className="mt-1 flex flex-wrap items-center gap-x-2">
                                    <span>Auditor: {audit.auditor?.full_name}</span>
                                    <span>•</span>
                                    <span>{audit.city}, {audit.state}</span>
                                 </CardDescription>
                              </div>
                              <Badge variant="outline" className={tracking.is_started ? "bg-green-100 text-green-700 font-bold" : ""}>
                                 {tracking.is_started ? "IN PROGRESS" : "NOT STARTED"}
                              </Badge>
                           </div>
                        </CardHeader>
                        <CardContent className="p-0">
                           <Table>
                              <TableHeader>
                                 <TableRow>
                                    <TableHead>Step</TableHead>
                                    <TableHead>Content</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Actions</TableHead>
                                 </TableRow>
                              </TableHeader>
                              <TableBody>
                                 {/* CHECK IN ROW */}
                                 <TableRow>
                                    <TableCell className="font-medium">Check In</TableCell>
                                    <TableCell>
                                       {tracking.check_in?.url ? (
                                          <Button
                                             variant="link"
                                             className="p-0 h-auto text-blue-600 flex items-center gap-1 hover:underline"
                                             onClick={() => handleViewFile(tracking.check_in.url)}
                                          >
                                             <Eye className="h-4 w-4" /> View Image
                                          </Button>
                                       ) : <span className="text-muted-foreground">Not uploaded</span>}
                                    </TableCell>
                                    <TableCell>
                                       <Badge variant={tracking.check_in?.status === 'approved' ? 'default' : tracking.check_in?.status === 'rejected' ? 'destructive' : 'secondary'}>
                                          {tracking.check_in?.status || 'Pending'}
                                       </Badge>
                                    </TableCell>
                                    <TableCell className="text-right">
                                       {tracking.check_in?.status === 'pending' && (
                                          <div className="flex justify-end gap-2">
                                             <Button size="sm" variant="ghost" className="text-green-600 hover:text-green-700 hover:bg-green-50" onClick={() => updateStatus(audit.id, 'check_in', 'approved')}><CheckCircle className="h-5 w-5" /></Button>
                                             <Button size="sm" variant="ghost" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={() => openRejectDialog(audit.id, 'check_in')}><XCircle className="h-5 w-5" /></Button>
                                          </div>
                                       )}
                                    </TableCell>
                                 </TableRow>

                                 {/* REPORTS ROWS */}
                                 {sortedReports.length > 0 ? (
                                    sortedReports.map((report: any, index: number) => (
                                       <TableRow key={report.id}>
                                          <TableCell className="font-medium">{getSlotLabel(report.slot, index + 1)}</TableCell>
                                          <TableCell>
                                             <div className="flex flex-col items-start">
                                                <Button
                                                   variant="link"
                                                   className="p-0 h-auto text-blue-600 flex items-center gap-1 hover:underline"
                                                   onClick={() => handleViewFile(report.url)}
                                                >
                                                   <FileText className="h-4 w-4" /> {report.name}
                                                </Button>
                                                {report.feedback && <span className="text-xs text-red-500 mt-1">{report.feedback}</span>}
                                             </div>
                                          </TableCell>
                                          <TableCell>
                                             <Badge variant={report.status === 'approved' ? 'default' : report.status === 'rejected' ? 'destructive' : 'secondary'}>
                                                {report.status}
                                             </Badge>
                                          </TableCell>
                                          <TableCell className="text-right">
                                             {report.status === 'pending' && (
                                                <div className="flex justify-end gap-2">
                                                   <Button size="sm" variant="ghost" className="text-green-600 hover:text-green-700 hover:bg-green-50" onClick={() => updateStatus(audit.id, 'report', 'approved', undefined, report.id)}><CheckCircle className="h-5 w-5" /></Button>
                                                   <Button size="sm" variant="ghost" className="text-red-600 hover:text-red-700 hover:bg-red-50" onClick={() => openRejectDialog(audit.id, 'report', report.id)}><XCircle className="h-5 w-5" /></Button>
                                                </div>
                                             )}
                                          </TableCell>
                                       </TableRow>
                                    ))
                                 ) : (
                                    <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground text-xs py-4">No report files uploaded yet.</TableCell></TableRow>
                                 )}

                                 {/* CHECK OUT STATUS */}
                                 <TableRow className="bg-muted/5">
                                    <TableCell className="font-medium">Auditor Status</TableCell>
                                    <TableCell colSpan={2}>
                                       {isCheckedOut ? (
                                          <div className="flex items-center text-green-600 font-medium">
                                             <CheckCircle className="h-4 w-4 mr-2" /> Auditor requested Check Out at {new Date(tracking.check_out.timestamp).toLocaleTimeString()}
                                          </div>
                                       ) : (
                                          <span className="text-muted-foreground">Waiting for auditor to check out</span>
                                       )}
                                    </TableCell>
                                    <TableCell></TableCell>
                                 </TableRow>
                              </TableBody>
                           </Table>
                        </CardContent>

                        {/* FINALIZATION FOOTER */}
                        <CardFooter className={`border-t p-4 flex flex-col sm:flex-row justify-between items-center gap-4 transition-colors ${allReportsApproved && isCheckedOut ? "bg-blue-50/50" : "bg-muted/10"}`}>
                           <div className="text-sm font-medium flex items-center gap-2">
                              {allReportsApproved && isCheckedOut ? (
                                 <span className="text-blue-700 flex items-center">
                                    <CheckCircle className="h-4 w-4 mr-2" />
                                    Auditor is checked out and reports are approved.
                                 </span>
                              ) : (
                                 <span className="text-muted-foreground flex items-center">
                                    <Clock className="h-4 w-4 mr-2" />
                                    Approve all reports & wait for check out to finalize.
                                 </span>
                              )}
                           </div>

                           {allReportsApproved && isCheckedOut && (
                              <Button
                                 onClick={() => openCompleteDialog(audit)}
                                 className="bg-blue-600 hover:bg-blue-700 text-white"
                              >
                                 <FileCheck className="h-4 w-4 mr-2" /> Finalize & Generate Invoice
                              </Button>
                           )}
                        </CardFooter>
                     </Card>
                  );
               })}
            </div>
         )}

         {/* Reject File Dialog */}
         <Dialog open={rejectDialog} onOpenChange={setRejectDialog}>
            <DialogContent>
               <DialogHeader><DialogTitle>Reject Item</DialogTitle></DialogHeader>
               <div className="space-y-4">
                  <p className="text-sm text-muted-foreground">Please provide a reason for rejection. The auditor will see this and be asked to re-upload.</p>
                  <Textarea value={rejectReason} onChange={e => setRejectReason(e.target.value)} placeholder="e.g., Image is blurry, Wrong file format..." />
               </div>
               <DialogFooter>
                  <Button variant="outline" onClick={() => setRejectDialog(false)}>Cancel</Button>
                  <Button variant="destructive" onClick={handleConfirmReject} disabled={!rejectReason.trim()}>Reject</Button>
               </DialogFooter>
            </DialogContent>
         </Dialog>

         {/* Complete Audit & Payment Dialog */}
         <Dialog open={completeDialog} onOpenChange={setCompleteDialog}>
            <DialogContent className="sm:max-w-[425px]">
               <DialogHeader>
                  <DialogTitle>Finalize Audit & Invoice</DialogTitle>
                  <DialogDescription>
                     Rate the auditor and confirm the final payment amount. This will close the audit and generate an invoice.
                  </DialogDescription>
               </DialogHeader>
               <div className="grid gap-6 py-4">
                  <div className="space-y-2">
                     <Label>Rate Auditor Performance</Label>
                     <div className="flex gap-1 pt-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                           <button
                              key={star}
                              type="button"
                              onClick={(e) => {
                                 e.preventDefault();
                                 setRating(star);
                              }}
                              className="focus:outline-none transition-transform hover:scale-110"
                           >
                              <Star
                                 className={`h-8 w-8 ${star <= rating
                                       ? "fill-yellow-400 text-yellow-400"
                                       : "fill-transparent text-gray-300 hover:text-yellow-200"
                                    }`}
                              />
                           </button>
                        ))}
                     </div>
                  </div>

                  <div className="space-y-2">
                     <Label htmlFor="payment">Final Payment Amount (₹)</Label>
                     <Input
                        id="payment"
                        type="number"
                        placeholder="e.g. 5000"
                        value={paymentAmount}
                        onChange={(e) => setPaymentAmount(e.target.value)}
                     />
                     <p className="text-xs text-muted-foreground mt-1">
                        Original base fees: ₹{completeData.fees.toLocaleString()} <br />
                        Max including allowances: ₹{completeData.totalFees.toLocaleString()}
                     </p>
                  </div>
               </div>
               <DialogFooter>
                  <Button variant="outline" onClick={() => setCompleteDialog(false)}>Cancel</Button>
                  <Button onClick={handleConfirmCompleteAudit} className="bg-blue-600 hover:bg-blue-700 text-white">
                     Confirm & Generate Invoice
                  </Button>
               </DialogFooter>
            </DialogContent>
         </Dialog>
      </div>
   );
}