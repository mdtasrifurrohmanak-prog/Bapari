import { BOOTSTRAPPED_OWNER_EMAIL } from '../firebase/config';
import type { UserRoleProfile } from '../types/business';

export function isMainOwner(user: UserRoleProfile | null | undefined): boolean {
  if (!user) return false;
  return (
    user.active === true &&
    user.role === 'owner' &&
    typeof user.email === 'string' &&
    user.email.trim().toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase()
  );
}

export function canViewPurchasePrice(user: UserRoleProfile | null | undefined): boolean {
  if (!user) return false;

  // দোকানের মালিক
  if (user.role === 'owner') return true;

  // মালিকের দেওয়া বিশেষ অনুমতি
  return user.permissions?.viewPurchasePrice === true;
}
