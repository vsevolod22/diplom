import { useQuery } from '@tanstack/react-query';
import { getPasswordResetStatus } from '@/shared/api/auth/accountSecurity';

export function usePasswordResetReadiness() {
  return useQuery({
    queryKey: ['auth', 'password-reset', 'status'],
    queryFn: ({ signal }) => getPasswordResetStatus(signal),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
  });
}
