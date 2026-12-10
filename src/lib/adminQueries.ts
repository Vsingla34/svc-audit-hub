import type { SupabaseClient } from '@supabase/supabase-js';
import { isPast, isToday } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';

const db = supabase as unknown as SupabaseClient;

export const ADMIN_KEYS = {
    assignments: ['admin-assignments-all'],   // prefix; the full key adds the scope, see adminAssignmentsKey
    pendingKyc: ['pending-kyc-applications'],
    attendance: (filter: string) => ['admin-attendance', filter],
    jobApps: ['admin-job-applications'],
    liveReports: ['admin-live-reports'],
    deadlines: ['admin-deadlines'],
    users: ['admin-users-directory'],
} as const;

/** Cache key for the assignment list. Employers and super admins never share an entry. */
export const adminAssignmentsKey = (scopeUserId?: string | null) =>
    [...ADMIN_KEYS.assignments, scopeUserId ?? 'all'] as const;

/**
 * scopeUserId set  -> only assignments that person created (employers).
 * scopeUserId null -> everything (super admins).
 * The database enforces the same rule; this keeps public jobs by other employers out of the list.
 */
export async function fetchAdminAssignments(scopeUserId?: string | null) {
    let q = supabase.from('assignments').select('*');
    if (scopeUserId) q = q.eq('created_by', scopeUserId);
    const { data, error } = await q.order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
}

export async function fetchPendingKyc() {
    const { data, error } = await supabase
        .from('auditor_profiles')
        .select(`*, profiles(full_name, email, phone)`)
        .or('profile_status.eq.pending,bank_status.eq.pending')
        .order('updated_at', { ascending: false });
    if (error) throw error;
    return (data || []).map((kyc: any) => ({
        ...kyc,
        profiles: Array.isArray(kyc.profiles) ? kyc.profiles[0] : (kyc.profiles || {}),
    }));
}

export async function fetchAttendance(filter: 'pending_approval' | 'breach' | 'all') {
    let q = db
        .from('assignment_attendance')
        .select(`
      id, assignment_id, auditor_id, attendance_date, check_in_time, check_out_time,
      check_in_distance_m, geofence_breach, hours_worked, manday_value, status, rejection_reason,
      assignment:assignments(client_name, branch_name),
      auditor:profiles(full_name)
    `)
        .order('attendance_date', { ascending: false })
        .limit(300);
    if (filter === 'pending_approval') q = q.eq('status', 'pending_approval');
    if (filter === 'breach') q = q.eq('geofence_breach', true).eq('status', 'pending_approval');
    const { data, error } = await q;
    if (error) throw error;
    return (data || []) as any[];
}

export async function fetchJobApplicationsData() {
    const { data: apps, error } = await supabase
        .from('applications')
        .select(`*, interest_reason, assignment:assignments(id, client_name, branch_name, city, state, assignment_number, audit_type, status, applicant_count), auditor:profiles(full_name, email, id, phone)`)
        .order('applied_at', { ascending: false });
    if (error) throw error;

    const applications = (apps || []).map((app: any) => ({
        ...app,
        assignment: Array.isArray(app.assignment) ? app.assignment[0] : (app.assignment || {}),
        auditor: Array.isArray(app.auditor) ? app.auditor[0] : (app.auditor || {}),
    })).filter((app: any) =>
        ['open', 'allotted'].includes(app.assignment.status) &&
        (app.assignment.status === 'allotted' || app.status === 'pending')
    );

    const auditorDetails: Record<string, any> = {};
    if (applications.length > 0) {
        const { data: profilesData } = await supabase
            .from('auditor_profiles').select('*').in('user_id', applications.map((a: any) => a.auditor_id));
        profilesData?.forEach((p: any) => { auditorDetails[p.user_id] = p; });
    }
    return { applications, auditorDetails };
}

export async function fetchLiveReports() {
    const { data, error } = await supabase
        .from('assignments')
        .select(`*, auditor:profiles!assignments_allotted_to_fkey(full_name, email)`)
        .in('status', ['allotted', 'in_progress'])
        .not('tracking_details', 'is', null)
        .order('audit_date', { ascending: false });
    if (error) throw error;
    return (data || []) as any[];
}

export async function fetchDeadlinesData() {
    const sevenDaysFromNow = new Date();
    sevenDaysFromNow.setDate(new Date().getDate() + 7);
    const { data, error } = await supabase
        .from('assignments')
        .select(`*, auditor:profiles!allotted_to(full_name, email)`)
        .in('status', ['allotted', 'in_progress'])
        .not('allotted_to', 'is', null)
        .lte('deadline_date', sevenDaysFromNow.toISOString().split('T')[0])
        .order('deadline_date', { ascending: true });
    if (error) throw error;

    const overdue: any[] = [];
    const upcoming: any[] = [];
    (data || []).forEach((a: any) => {
        const d = new Date(a.deadline_date);
        if (isPast(d) && !isToday(d)) overdue.push(a); else upcoming.push(a);
    });
    return { overdue, upcoming };
}

export async function fetchUsersDirectory() {
    const [profilesRes, audProfilesRes, rolesRes] = await Promise.all([
        supabase.from('profiles').select('*'),
        supabase.from('auditor_profiles').select('*'),
        supabase.from('user_roles').select('*')
    ]);

    if (profilesRes.error) throw profilesRes.error;

    const profiles = profilesRes.data || [];
    const auditorProfiles = audProfilesRes.data || [];
    const userRoles = rolesRes.data || [];

    const mappedUsers = profiles.map(profile => {
        const roleRecord = userRoles.find(r => r.user_id === profile.id);
        const audRecord = auditorProfiles.find(a => a.user_id === profile.id);

        const isProfileApproved = audRecord?.profile_status === 'approved';
        const isBankApproved = audRecord?.bank_status === 'approved';

        let category = 'unverified';
        if (isProfileApproved && isBankApproved) category = 'fully_verified';
        else if (isProfileApproved && !isBankApproved) category = 'profile_verified';

        let profileData = {
            profile_photo_url: audRecord?.profile_photo_url || null,
            rating: audRecord?.rating || 0,
            profile_status: audRecord?.profile_status || 'unverified',
            bank_status: audRecord?.bank_status || 'unverified',
            base_city: audRecord?.base_city || null,
            base_state: audRecord?.base_state || null,
            address: audRecord?.address || null,
            willing_to_travel_radius: audRecord?.willing_to_travel_radius || null,
            preferred_states: audRecord?.preferred_states || [],
            preferred_cities: audRecord?.preferred_cities || [],
            experience_years: audRecord?.experience_years || 0,
            gst_number: audRecord?.gst_number || null,
            core_competency: audRecord?.core_competency || null,
            qualifications: audRecord?.qualifications || [],
            competencies: audRecord?.competencies || [],
            has_manpower: audRecord?.has_manpower || false,
            manpower_count: audRecord?.manpower_count || 0,
            resume_url: audRecord?.resume_url || null,
            pending_bank_data: audRecord?.pending_bank_data || null
        };

        if (audRecord?.profile_status === 'pending' && audRecord?.pending_profile_data) {
            if (Object.keys(audRecord.pending_profile_data).length > 0) {
                profileData = { ...profileData, ...audRecord.pending_profile_data };
            }
        }

        return {
            id: profile.id,
            full_name: profile.full_name,
            email: profile.email,
            phone: profile.phone,
            category,
            role: roleRecord?.role || 'auditor',
            ...profileData
        };
    });

    return mappedUsers.filter(u => u.role !== 'admin' && u.role !== 'super_admin');
}