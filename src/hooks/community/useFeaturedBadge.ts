import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';

export function useFeaturedBadge(userId?: string) {
  return useQuery({
    queryKey: ['featured_badge', userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('featured_badge_key')
        .eq('user_id', userId!)
        .maybeSingle();
      if (error) throw error;
      return data?.featured_badge_key ?? null;
    },
  });
}

/** Reward claims and collection changes update the same badge and profile views. */
export async function syncFeaturedBadge(client: QueryClient, userId: string, badgeKey: string) {
  await client.cancelQueries({ queryKey: ['featured_badge', userId] });
  client.setQueryData(['featured_badge', userId], badgeKey);
  await Promise.all([
    client.invalidateQueries({ queryKey: ['profile'] }),
    client.invalidateQueries({ queryKey: ['public_profile'] }),
    client.invalidateQueries({ queryKey: ['profile_widget'] }),
    client.invalidateQueries({ queryKey: ['feed'] }),
    client.invalidateQueries({ queryKey: ['comments-detailed-authors'] }),
  ]);
}

export function useEquipBadge() {
  const { user, refreshProfile } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (badgeKey: string) => {
      if (!user) throw new Error('Authentication required');
      const { data, error } = await supabase.rpc('set_featured_badge', { p_badge_key: badgeKey });
      if (error) throw error;
      return { userId: user.id, badgeKey: data };
    },
    onSuccess: async ({ userId, badgeKey }) => {
      await Promise.all([syncFeaturedBadge(client, userId, badgeKey), refreshProfile()]);
    },
  });
}
