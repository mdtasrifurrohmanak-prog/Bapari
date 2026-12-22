import type { UserRoleProfile } from '../types/business';

export function canViewPurchasePrice(user: UserRoleProfile | null | undefined): boolean {
  if (!user) return false;

  // দোকানের মালিক
  if (user.role === 'owner') return true;

  // মালিকের দেওয়া বিশেষ অনুমতি
  return user.permissions?.viewPurchasePrice === true;
}
