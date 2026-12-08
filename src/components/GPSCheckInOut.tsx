import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { MapPin, CheckCircle, Clock, Navigation, AlertTriangle, Hourglass } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { SupabaseClient } from '@supabase/supabase-js';
import { toast } from 'sonner';

/**
 * src/integrations/supabase/types.ts is a GENERATED file and is currently stale:
 * it predates assignment_attendance and the check_in / check_out RPCs (and is
 * already missing shipped columns such as profiles.fcm_token and
 * auditor_profiles.profile_status, which is why the repo has ~70 pre-existing
 * tsc errors).
 *
 * After applying the SQL, regenerate it:
 *   npx supabase gen types typescript --project-id <your-project-ref> \
 *     > src/integrations/supabase/types.ts
 *
 * Until then this untyped handle keeps the new code compiling without editing
 * a generated file by hand. Drop it once the types are regenerated.
 */
const db = supabase as unknown as SupabaseClient;

/**
 * Attendance is now one row per auditor per CALENDAR DAY in
 * assignment_attendance, not a single check_in/check_out pair on the
 * assignment row. That is what makes multi-day and multi-month engagements
 * possible at all.
 *
 * Two things moved to the database on purpose:
 *
 *  - attendance_date is derived server-side from the check-in timestamp in
 *    Asia/Kolkata. A client-supplied or UTC-derived date drifts by a day for
 *    any check-in after 05:30 IST.
 *
 *  - the distance between the check-in and the assignment location is computed
 *    and stored server-side, and an out-of-range check-in is flagged. Browser
 *    geolocation is trivially spoofable, so a coordinate the client sends is a
 *    claim, not proof. We record the claim, measure it, and let an admin judge.
 *    (Rejecting outright is available via the geofence_block_checkin setting,
 *    but it is off by default: indoor and basement GPS drifts badly, which is
 *    a real problem on warehouse and bank-branch audits.)
 */

interface AttendanceRow {
  id: string;
  attendance_date: string;
  check_in_time: string | null;
  check_out_time: string | null;
  check_in_distance_m: number | null;
  geofence_breach: boolean;
  hours_worked: number | null;
  status: string;
  manday_value: number;
}

interface GPSCheckInOutProps {
  assignmentId: string;
  onUpdate?: () => void;
}

const GEO_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 15000,
  maximumAge: 0,
};

function getCurrentPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported by your browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      (err) => {
        const messages: Record<number, string> = {
          1: 'Location permission denied. Enable it for this site and try again.',
          2: 'Location unavailable. Move somewhere with a clearer signal.',
          3: 'Location request timed out. Try again.',
        };
        reject(new Error(messages[err.code] ?? 'Unable to retrieve your location.'));
      },
      GEO_OPTIONS,
    );
  });
}

function formatTime(time: string) {
  return new Date(time).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
}

function formatDistance(m: number | null) {
  if (m == null) return null;
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}

export function GPSCheckInOut({ assignmentId, onUpdate }: GPSCheckInOutProps) {
  const [loading, setLoading] = useState(false);
  const [today, setToday] = useState<AttendanceRow | null>(null);
  const [history, setHistory] = useState<AttendanceRow[]>([]);

  const load = useCallback(async () => {
    const { data, error } = await db
      .from('assignment_attendance')
      .select(
        'id, attendance_date, check_in_time, check_out_time, check_in_distance_m, geofence_breach, hours_worked, status, manday_value',
      )
      .eq('assignment_id', assignmentId)
      .order('attendance_date', { ascending: false });

    if (error) {
      console.error('[attendance] load failed:', error.message);
      return;
    }

    const rows = (data ?? []) as unknown as AttendanceRow[];
    // The server decides what "today" is, in IST.
    const istToday = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
    setToday(rows.find((r) => r.attendance_date === istToday) ?? null);
    setHistory(rows);
  }, [assignmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCheckIn = async () => {
    setLoading(true);
    try {
      const pos = await getCurrentPosition();
      const { data, error } = await db.rpc('attendance_check_in', {
        _assignment: assignmentId,
        _lat: pos.coords.latitude,
        _lng: pos.coords.longitude,
        _accuracy_m: pos.coords.accuracy ?? null,
        _source: 'gps',
      });

      if (error) throw error;

      const row = data as unknown as AttendanceRow;
      const dist = formatDistance(row?.check_in_distance_m);

      if (row?.geofence_breach) {
        toast.warning('Checked in, but outside the site radius', {
          description: dist
            ? `You are ${dist} from the audit location. This will be flagged for admin review.`
            : 'This check-in will be flagged for admin review.',
          duration: 8000,
        });
      } else {
        toast.success('Checked in', {
          description: dist ? `${dist} from the site. Awaiting admin approval.` : 'Awaiting admin approval.',
        });
      }

      await load();
      onUpdate?.();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Check-in failed';
      toast.error('Check-in failed', { description: message });
    } finally {
      setLoading(false);
    }
  };

  const handleCheckOut = async () => {
    setLoading(true);
    try {
      const pos = await getCurrentPosition();
      const { data, error } = await db.rpc('attendance_check_out', {
        _assignment: assignmentId,
        _lat: pos.coords.latitude,
        _lng: pos.coords.longitude,
      });

      if (error) throw error;

      const row = data as unknown as AttendanceRow;
      toast.success('Checked out', {
        description: row?.hours_worked ? `${row.hours_worked} hours logged today.` : undefined,
      });

      await load();
      onUpdate?.();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Check-out failed';
      toast.error('Check-out failed', { description: message });
    } finally {
      setLoading(false);
    }
  };

  const approvedMandays = history
    .filter((r) => r.status === 'approved')
    .reduce((sum, r) => sum + Number(r.manday_value ?? 0), 0);

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold flex items-center gap-2">
              <Navigation className="h-5 w-5 text-primary" />
              Attendance
            </h3>
            <div className="flex items-center gap-2">
              {today?.check_in_time && !today?.check_out_time && (
                <Badge variant="default" className="animate-pulse">
                  <Clock className="h-3 w-3 mr-1" />
                  On-site
                </Badge>
              )}
              {today?.geofence_breach && (
                <Badge variant="destructive">
                  <AlertTriangle className="h-3 w-3 mr-1" />
                  Out of range
                </Badge>
              )}
              {today?.status === 'pending_approval' && (
                <Badge variant="secondary">
                  <Hourglass className="h-3 w-3 mr-1" />
                  Pending approval
                </Badge>
              )}
              {today?.status === 'approved' && (
                <Badge variant="secondary">
                  <CheckCircle className="h-3 w-3 mr-1" />
                  Approved
                </Badge>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <p className="text-sm font-medium text-muted-foreground">Check In</p>
              {today?.check_in_time ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm">
                    <MapPin className="h-4 w-4 text-accent-foreground" />
                    <span>{formatTime(today.check_in_time)}</span>
                  </div>
                  {today.check_in_distance_m != null && (
                    <p className="text-xs text-muted-foreground pl-6">
                      {formatDistance(today.check_in_distance_m)} from site
                    </p>
                  )}
                </div>
              ) : (
                <Button onClick={handleCheckIn} disabled={loading} className="w-full">
                  <MapPin className="h-4 w-4 mr-2" />
                  {loading ? 'Getting location…' : 'Check In'}
                </Button>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-muted-foreground">Check Out</p>
              {today?.check_out_time ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm">
                    <MapPin className="h-4 w-4 text-accent-foreground" />
                    <span>{formatTime(today.check_out_time)}</span>
                  </div>
                  {today.hours_worked != null && (
                    <p className="text-xs text-muted-foreground pl-6">{today.hours_worked} hours</p>
                  )}
                </div>
              ) : today?.check_in_time ? (
                <Button onClick={handleCheckOut} disabled={loading} className="w-full" variant="outline">
                  <MapPin className="h-4 w-4 mr-2" />
                  {loading ? 'Getting location…' : 'Check Out'}
                </Button>
              ) : (
                <div className="text-sm text-muted-foreground p-2 text-center border rounded">
                  Check in first
                </div>
              )}
            </div>
          </div>

          {history.length > 0 && (
            <div className="pt-3 border-t space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  {history.length} day{history.length === 1 ? '' : 's'} recorded
                </span>
                <span>{approvedMandays} manday{approvedMandays === 1 ? '' : 's'} approved</span>
              </div>
              <div className="max-h-40 overflow-y-auto divide-y">
                {history.map((r) => (
                  <div key={r.id} className="flex items-center justify-between py-1.5 text-xs">
                    <span className="font-medium">
                      {new Date(r.attendance_date).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                      })}
                    </span>
                    <span className="text-muted-foreground">
                      {r.hours_worked != null ? `${r.hours_worked} h` : '—'}
                    </span>
                    <span className="flex items-center gap-1">
                      {r.geofence_breach && <AlertTriangle className="h-3 w-3 text-destructive" />}
                      <span
                        className={
                          r.status === 'approved'
                            ? 'text-green-600'
                            : r.status === 'rejected'
                              ? 'text-destructive'
                              : 'text-muted-foreground'
                        }
                      >
                        {r.status.replace('_', ' ')}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}