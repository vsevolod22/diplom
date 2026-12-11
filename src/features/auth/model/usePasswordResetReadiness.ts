import { useQuery } from '@tanstack/react-query';
import { getPasswordResetStatus } from '@/shared/api/auth/accountSecurity';

export function usePasswordResetReadiness({ active, busy }: { active: boolean; busy: boolean }) {
  return useQuery({
    queryKey: ['auth', 'password-reset', 'status'],
    queryFn: ({ signal }) => getPasswordResetStatus(signal),
    enabled: active,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: (query) =>
      !busy && (query.state.status === 'error' || query.state.data?.available === false),
    refetchOnReconnect: (query) =>
      !busy && (query.state.status === 'error' || query.state.data?.available === false),
    refetchInterval: (query) =>
      !busy && (query.state.status === 'error' || query.state.data?.available === false) ? 30_000 : false,
    gcTime: 0,
  });
}
