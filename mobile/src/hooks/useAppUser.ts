import { useAuth } from '../context/AuthContext';
import { CURRENT_USER } from '../services/seed';
import { User } from '../types';

/**
 * The signed-in account, falling back to the demo user when no session is
 * available. Screens use this instead of the hardcoded CURRENT_USER so every
 * demo login sees its own listings, bookings, messages and activity.
 */
export const useAppUser = (): User => {
  const { user } = useAuth();
  return user ?? CURRENT_USER;
};
