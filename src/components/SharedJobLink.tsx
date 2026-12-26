import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/auth';

// Someone who opens a shared job link has to sign in first, and signing in lands on the dashboard.
// This remembers the job and takes them back to it afterwards (for up to one day).
const KEY = 'sc_shared_job';
const KEEP_MS = 24 * 60 * 60 * 1000;
// The home pages people end up on. Not '/dashboard': it only forwards to one of these.
const LANDING = ['/auditor/available-jobs', '/admin/overview'];
const JOB_PATH = /^\/assignment\/[0-9a-f-]{36}\/?$/i;

const forget = () => { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } };
const remembered = (): string | null => {
    try {
        const v = JSON.parse(localStorage.getItem(KEY) || 'null');
        if (v && Date.now() - v.at < KEEP_MS && JOB_PATH.test(v.path)) return v.path;
    } catch { /* nothing usable */ }
    return null;
};

// Read the address the site was opened with, before any redirect can change it.
if (JOB_PATH.test(window.location.pathname)) {
    try { localStorage.setItem(KEY, JSON.stringify({ path: window.location.pathname, at: Date.now() })); } catch { /* storage blocked */ }
}

export default function SharedJobLink() {
    const { user, userRole, loading, isProfileComplete } = useAuth();
    const { pathname } = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        if (loading || !user || !userRole) return;
        const job = remembered();
        if (!job) return;
        // A new auditor fills in the profile first; the job waits until that is saved.
        if (userRole.toLowerCase() === 'auditor' && !isProfileComplete) return;
        if (pathname === job) { forget(); return; }
        // forgotten only on arrival, so another redirect happening at the same moment cannot lose it
        if (LANDING.includes(pathname)) navigate(job);
    }, [loading, user, userRole, isProfileComplete, pathname, navigate]);

    return null;
}