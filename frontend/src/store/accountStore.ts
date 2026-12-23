/**
 * AccountStore — User account and profile state
 * Manages user account info, settings, preferences, and profile data.
 * Separate from auth to allow authenticated users to manage account details.
 */

import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { UserStreak, Achievement, UserAchievement, Leaderboard, ReferralSummary } from '../types';

export interface AccountProfile {
  id: string;
  email: string;
  displayName?: string;
  avatar?: string;
  bio?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AccountState {
  // Profile
  profile: AccountProfile | null;
  
  // User achievements and streaks
  achievements: UserAchievement[];
  streak: UserStreak | null;
  leaderboard: Leaderboard | null;
  referralSummary: ReferralSummary | null;

  // Loading states
  isLoadingProfile: boolean;
  isLoadingAchievements: boolean;
  isLoadingLeaderboard: boolean;
  
  // Error state
  error: string | null;

  // Actions
  setProfile: (profile: AccountProfile) => void;
  updateProfile: (updates: Partial<AccountProfile>) => void;
  setAchievements: (achievements: UserAchievement[]) => void;
  setStreak: (streak: UserStreak) => void;
  setLeaderboard: (leaderboard: Leaderboard) => void;
  setReferralSummary: (summary: ReferralSummary) => void;
  
  setIsLoadingProfile: (loading: boolean) => void;
  setIsLoadingAchievements: (loading: boolean) => void;
  setIsLoadingLeaderboard: (loading: boolean) => void;
  setError: (error: string | null) => void;
  
  clearAccountData: () => void;
}

export const useAccountStore = create<AccountState>()(
  devtools(
    (set) => ({
      // Initial state
      profile: null,
      achievements: [],
      streak: null,
      leaderboard: null,
      referralSummary: null,
      isLoadingProfile: false,
      isLoadingAchievements: false,
      isLoadingLeaderboard: false,
      error: null,

      // Profile actions
      setProfile: (profile) => set({ profile }),
      updateProfile: (updates) =>
        set((state) => ({
          profile: state.profile ? { ...state.profile, ...updates } : null,
        })),

      // Achievements
      setAchievements: (achievements) => set({ achievements }),
      setStreak: (streak) => set({ streak }),
      setLeaderboard: (leaderboard) => set({ leaderboard }),
      setReferralSummary: (summary) => set({ referralSummary: summary }),

      // Loading states
      setIsLoadingProfile: (loading) => set({ isLoadingProfile: loading }),
      setIsLoadingAchievements: (loading) => set({ isLoadingAchievements: loading }),
      setIsLoadingLeaderboard: (loading) => set({ isLoadingLeaderboard: loading }),
      setError: (error) => set({ error }),

      // Clear all account data on logout
      clearAccountData: () =>
        set({
          profile: null,
          achievements: [],
          streak: null,
          leaderboard: null,
          referralSummary: null,
          error: null,
        }),
    }),
    { name: 'AccountStore' }
  )
);

/**
 * Memoized selector: Get user's display name or email fallback
 */
export const selectUserDisplayName = (state: AccountState): string => {
  return state.profile?.displayName || state.profile?.email || 'User';
};

/**
 * Memoized selector: Get user's total score from leaderboard
 */
export const selectUserScore = (state: AccountState): number => {
  const userEntry = state.leaderboard?.entries.find(
    (entry) => entry.address === state.profile?.id
  );
  return userEntry?.score ?? 0;
};

/**
 * Memoized selector: Check if user has specific achievement
 */
export const selectHasAchievement =
  (achievementCode: string) =>
  (state: AccountState): boolean => {
    return state.achievements.some((a) => a.code === achievementCode);
  };
