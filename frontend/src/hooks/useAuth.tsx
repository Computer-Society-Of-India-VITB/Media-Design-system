import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authService, USE_MOCK as AUTH_USE_MOCK } from '@/services/auth';
import type { User, UserRole } from '@/types';

interface RoleCapabilities {
  role: UserRole | null;
  isAdmin: boolean;
  isDesignTeam: boolean;
  isMediaTeam: boolean;
  isReviewer: boolean;
  canManageEvents: boolean;
  canManageTasks: boolean;
  canUploadDesigns: boolean;
  canReviewApprovals: boolean;
  canRecordPublication: boolean;
  canManageTeam: boolean;
  canAccessPath: (path: string) => boolean;
}

interface AuthContextValue extends RoleCapabilities {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isMockMode: boolean;
  loginWithGoogle: (idToken?: string) => Promise<void>;
  logout: () => Promise<void>;
  switchMockRole: (role: UserRole) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * UI-only route visibility matrix. Backend enforces actual endpoint authorization.
 */
const ROLE_ROUTE_ACCESS: Record<UserRole, string[]> = {
  admin: ['/', '/calendar', '/events', '/tasks', '/approvals', '/media', '/activity', '/notifications', '/team', '/settings'],
  design_team: ['/', '/calendar', '/events', '/tasks', '/approvals', '/notifications', '/settings'],
  media_team: ['/', '/calendar', '/events', '/approvals', '/media', '/notifications', '/settings'],
  reviewer: ['/', '/calendar', '/events', '/tasks', '/approvals', '/media', '/notifications', '/settings'],
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;
    authService
      .getSession()
      .then((sessionUser) => {
        if (active) {
          setUser(sessionUser);
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const loginWithGoogle = useCallback(async (idToken?: string) => {
    const result = await authService.loginWithGoogle(idToken);
    if (result.redirectUrl) {
      window.location.href = result.redirectUrl;
      return;
    }
    if (result.user) {
      setUser(result.user);
    }
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  const switchMockRole = useCallback(
    (role: UserRole) => {
      if (!AUTH_USE_MOCK) return;
      const nextUser = authService.switchMockRole(role);
      setUser(nextUser);
      queryClient.invalidateQueries();
    },
    [queryClient]
  );

  const value = useMemo<AuthContextValue>(() => {
    const role = user?.role ?? null;
    const isAdmin = role === 'admin';
    const isDesignTeam = role === 'design_team';
    const isMediaTeam = role === 'media_team';
    const isReviewer = role === 'reviewer';

    const canAccessPath = (path: string) => {
      if (!role) return false;
      const basePath = path === '/' ? '/' : `/${path.split('/').filter(Boolean)[0] ?? ''}`;
      return ROLE_ROUTE_ACCESS[role].includes(basePath);
    };

    return {
      user,
      role,
      isLoading,
      isAuthenticated: Boolean(user),
      isMockMode: AUTH_USE_MOCK,
      isAdmin,
      isDesignTeam,
      isMediaTeam,
      isReviewer,
      canManageEvents: isAdmin,
      canManageTasks: isAdmin,
      canUploadDesigns: isAdmin || isDesignTeam,
      canReviewApprovals: isAdmin || isReviewer,
      canRecordPublication: isAdmin || isMediaTeam,
      canManageTeam: isAdmin,
      canAccessPath,
      loginWithGoogle,
      logout,
      switchMockRole,
    };
  }, [user, isLoading, loginWithGoogle, logout, switchMockRole]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

export function useRole(): RoleCapabilities {
  const {
    role,
    isAdmin,
    isDesignTeam,
    isMediaTeam,
    isReviewer,
    canManageEvents,
    canManageTasks,
    canUploadDesigns,
    canReviewApprovals,
    canRecordPublication,
    canManageTeam,
    canAccessPath,
  } = useAuth();

  return {
    role,
    isAdmin,
    isDesignTeam,
    isMediaTeam,
    isReviewer,
    canManageEvents,
    canManageTasks,
    canUploadDesigns,
    canReviewApprovals,
    canRecordPublication,
    canManageTeam,
    canAccessPath,
  };
}
