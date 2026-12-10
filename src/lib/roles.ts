// Three roles, three names:
//   auditor      = employee   (applies to jobs, does the audits)
//   admin        = employer   (posts jobs, reviews the people who applied to them)
//   super_admin  = sees and manages everything
// The database keeps the original values; only the labels change.
export type AppRole = 'auditor' | 'admin' | 'super_admin';

export const normRole = (r?: string | null) => String(r ?? '').toLowerCase().trim();
export const isSuperAdminRole = (r?: string | null) => normRole(r) === 'super_admin';
export const isEmployerRole = (r?: string | null) => normRole(r) === 'admin';
export const isAdminRole = (r?: string | null) => isSuperAdminRole(r) || isEmployerRole(r);

export const roleLabel = (r?: string | null) => {
    switch (normRole(r)) {
        case 'super_admin': return 'Super Admin';
        case 'admin': return 'Employer';
        default: return 'Employee';
    }
};