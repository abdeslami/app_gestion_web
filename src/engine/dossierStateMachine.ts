import type { DossierStatus, UserRole } from './types';

const ALLOWED_TRANSITIONS: Record<DossierStatus, DossierStatus[]> = {
  DRAFT: ['SUBMITTED'],
  SUBMITTED: ['UNDER_REVIEW', 'NEEDS_CORRECTION', 'REJECTED', 'APPROVED'],
  UNDER_REVIEW: ['NEEDS_CORRECTION', 'REJECTED', 'APPROVED'],
  NEEDS_CORRECTION: ['SUBMITTED'],
  REJECTED: ['DRAFT', 'SUBMITTED'],
  APPROVED: ['DIAGNOSIS_QUEUED', 'PROCESSING'],
  DIAGNOSIS_QUEUED: ['PROCESSING', 'FAILED'],
  PROCESSING: ['COMPLETED', 'FAILED'],
  COMPLETED: ['DIAGNOSIS_QUEUED', 'PROCESSING'],
  FAILED: ['DIAGNOSIS_QUEUED', 'PROCESSING'],
};

const MANAGER_ROLES: UserRole[] = ['SYSTEM_OWNER', 'MANAGER'];
const CLIENT_ROLES: UserRole[] = ['CLIENT_ADMIN'];

export function canTransitionDossier(
  from: DossierStatus,
  to: DossierStatus,
  role: UserRole,
  allowClientLaunchDiagnosis = true
): { allowed: boolean; reason?: string } {
  if (!ALLOWED_TRANSITIONS[from]?.includes(to)) {
    return { allowed: false, reason: `Invalid dossier state transition from ${from} to ${to}.` };
  }

  // Client actions
  if (to === 'SUBMITTED') {
    if (!CLIENT_ROLES.includes(role) && !MANAGER_ROLES.includes(role)) {
      return { allowed: false, reason: 'Only Client Admin or Manager can submit a dossier.' };
    }
    return { allowed: true };
  }

  // Manager review decisions
  if (to === 'UNDER_REVIEW' || to === 'NEEDS_CORRECTION' || to === 'REJECTED' || to === 'APPROVED') {
    if (!MANAGER_ROLES.includes(role)) {
      return { allowed: false, reason: 'Only an authorized Manager can review, reject, or approve a dossier.' };
    }
    return { allowed: true };
  }

  // Launching diagnosis requires APPROVED (or retry from COMPLETED/FAILED)
  if (to === 'DIAGNOSIS_QUEUED' || to === 'PROCESSING') {
    if (MANAGER_ROLES.includes(role)) return { allowed: true };
    if (CLIENT_ROLES.includes(role) && allowClientLaunchDiagnosis && from === 'APPROVED') {
      return { allowed: true };
    }
    return { allowed: false, reason: 'Diagnosis can only start after Manager approval.' };
  }

  // System completion/failure
  if (to === 'COMPLETED' || to === 'FAILED') {
    if (MANAGER_ROLES.includes(role) || CLIENT_ROLES.includes(role)) return { allowed: true };
  }

  return { allowed: false, reason: 'Unauthorized dossier transition.' };
}
