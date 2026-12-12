import { apiRequest } from '@/lib/apiClient';
import { MOCK_USERS } from './mockData';
import type { User, UserRole } from '@/types';

/**
 * Toggle to `false` when the Hono backend Google OAuth + httpOnly cookie session endpoints are live.
 */
export const USE_MOCK = false;

let mockSessionUser: User | null = MOCK_USERS[0] ?? null;

export const authService = {
  /**
   * Starts Google OAuth login flow via the backend (/api/auth/login).
   * In live mode, the backend returns an OAuth redirect URL or sets the httpOnly session cookie.
   */
  async loginWithGoogle(idToken?: string): Promise<{ redirectUrl?: string; user?: User }> {
    if (USE_MOCK) {
      mockSessionUser = MOCK_USERS[0] ?? null;
      return { user: mockSessionUser ?? undefined };
    }
    return apiRequest<{ redirectUrl?: string; user?: User }>('/api/auth/login', {
      method: 'POST',
      body: { idToken },
    });
  },

  /**
   * Fetches the currently authenticated user from the backend session cookie.
   */
  async getSession(): Promise<User | null> {
    if (USE_MOCK) {
      return mockSessionUser;
    }
    try {
      return await apiRequest<User>('/api/auth/me');
    } catch {
      return null;
    }
  },

  async logout(): Promise<void> {
    if (USE_MOCK) {
      mockSessionUser = null;
      return;
    }
    await apiRequest<void>('/api/auth/logout', { method: 'POST' });
  },

  /**
   * Mock-only helper allowing developers/reviewers to preview role-adapted UI states locally.
   */
  switchMockRole(role: UserRole): User {
    const match = MOCK_USERS.find((u) => u.role === role) ?? MOCK_USERS[0];
    mockSessionUser = match;
    return match;
  },
};
