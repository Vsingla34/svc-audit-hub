import type { QueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import {
    ADMIN_KEYS, adminAssignmentsKey, fetchAdminAssignments, fetchPendingKyc, fetchAttendance,
    fetchJobApplicationsData, fetchLiveReports, fetchDeadlinesData, fetchUsersDirectory,
} from '@/lib/adminQueries';

const db = supabase as unknown as SupabaseClient;

/**
 * Warm the React Query cache for every auditor page right after sign-in.
 * Keys and query functions mirror the pages exactly, so when a page mounts it
 * finds fresh data and renders instantly instead of showing a loading screen.
 * Failures are ignored: the page will just fetch normally.
 */
export function prefetchAuditorData(qc: QueryClient, userId: string) {
    const quiet = (p: Promise<unknown>) => p.catch(() => { });

    // Home: profile + bank first (the job list depends on the profile's states).
    const profileP = qc.fetchQuery({
        queryKey: ['auditor-profile', userId],
        queryFn: async () => {
            const { data } = await supabase.from('auditor_profiles').select('base_state, preferred_states, profile_status').eq('user_id', userId).maybeSingle();
            return data;
        },
    });
    quiet(qc.prefetchQuery({
        queryKey: ['bank-kyc', userId],
        queryFn: async () => {
            const { data } = await supabase.from('bank_kyc_details').select('*').eq('user_id', userId).maybeSingle();
            return data || null;
        },
    }));
    quiet(profileP.then((profile: any) => {
        const approved = profile?.profile_status === 'approved';
        const states = approved ? ([profile?.base_state, ...(profile?.preferred_states || [])].filter(Boolean) as string[]) : [];
        return qc.prefetchQuery({
            queryKey: ['job-previews', userId, states.join(',')],
            queryFn: async () => {
                const { data, error } = await db.rpc('list_job_previews', { _states: states.length ? states : null });
                if (error) throw error;
                return (data || []) as any[];
            },
            staleTime: 1000 * 60 * 2,
        });
    }));

    // My Assignments
    quiet(qc.prefetchQuery({
        queryKey: ['auditor-my-assignments', userId],
        queryFn: async () => {
            const { data: seats } = await db.from('assignment_resources').select('assignment_id').eq('auditor_id', userId).in('status', ['confirmed', 'completed']);
            const seatIds = (seats || []).map((s: any) => s.assignment_id);
            let q = supabase.from('assignments').select('*');
            q = seatIds.length ? q.or(`allotted_to.eq.${userId},id.in.(${seatIds.join(',')})`) : q.eq('allotted_to', userId);
            const { data, error } = await q.order('audit_date', { ascending: true });
            if (error) throw error;
            return data || [];
        },
    }));

    // My Applications
    quiet(qc.prefetchQuery({
        queryKey: ['auditor-applications', userId],
        queryFn: async () => {
            const { data, error } = await supabase.from('applications').select('*, assignment:assignments(*)').eq('auditor_id', userId).order('applied_at', { ascending: false });
            if (error) throw error;
            return (data || []) as any[];
        },
        staleTime: 1000 * 60 * 5,
    }));

    // Profile + Bank forms
    quiet(qc.prefetchQuery({
        queryKey: ['profile-edit', userId],
        queryFn: async () => {
            const { data: profile } = await supabase.from('profiles').select('*').eq('id', userId).single();
            const { data: audProfile } = await supabase.from('auditor_profiles').select('*').eq('user_id', userId).maybeSingle();
            return { profile, audProfile } as { profile: any; audProfile: any };
        },
    }));
    quiet(qc.prefetchQuery({
        queryKey: ['bank-kyc-edit', userId],
        queryFn: async () => {
            const { data: bankData } = await supabase.from('bank_kyc_details').select('*').eq('user_id', userId).maybeSingle();
            const { data: audProfile } = await supabase.from('auditor_profiles').select('bank_status, pending_bank_data').eq('user_id', userId).maybeSingle();
            return { bankData, audProfile } as { bankData: any; audProfile: any };
        },
    }));
}

/** Warm every admin page's data right after an admin signs in. */
export function prefetchAdminData(qc: QueryClient, userId: string, isSuper: boolean) {
    const warm = (key: readonly unknown[], fn: () => Promise<unknown>, staleTime = 1000 * 60 * 5) =>
        qc.prefetchQuery({ queryKey: [...key], queryFn: fn, staleTime }).catch(() => { });
    // Employers only ever see their own jobs; super admins see all.
    warm(adminAssignmentsKey(isSuper ? null : userId), () => fetchAdminAssignments(isSuper ? null : userId));
    warm(ADMIN_KEYS.attendance('pending_approval'), () => fetchAttendance('pending_approval'), 1000 * 30);
    // These pages keep their own copy in state and read the cache once on open.
    warm(ADMIN_KEYS.jobApps, fetchJobApplicationsData, 1000 * 30);
    warm(ADMIN_KEYS.liveReports, fetchLiveReports, 1000 * 30);
    if (!isSuper) return;
    warm(ADMIN_KEYS.pendingKyc, fetchPendingKyc, 1000 * 30);
    warm(ADMIN_KEYS.users, fetchUsersDirectory);
    warm(ADMIN_KEYS.deadlines, fetchDeadlinesData, 1000 * 30);
}