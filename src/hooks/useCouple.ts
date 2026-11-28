import { useCallback, useEffect, useState } from 'react';

import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';
import type { Profile, Space } from '../types/database';

interface CoupleState {
  space: Space | null;
  me: Profile | null;
  partner: Profile | null;
  loading: boolean;
  reload: () => Promise<void>;
}

/** 내 커플 공간 + 나/상대 프로필 */
export function useCouple(): CoupleState {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const spaceId = profile?.space_id ?? null;

  const [space, setSpace] = useState<Space | null>(null);
  const [members, setMembers] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!spaceId) {
      setSpace(null);
      setMembers([]);
      setLoading(false);
      return;
    }
    const [spaceRes, membersRes] = await Promise.all([
      supabase.from('spaces').select('id, invite_code, anniversary_date, created_at').eq('id', spaceId).maybeSingle(),
      supabase.from('profiles').select('id, space_id, nickname, color_hex, expo_push_token').eq('space_id', spaceId),
    ]);
    if (spaceRes.error) console.warn('[couple] space 조회 실패:', spaceRes.error.message);
    if (membersRes.error) console.warn('[couple] profiles 조회 실패:', membersRes.error.message);
    setSpace((spaceRes.data as Space | null) ?? null);
    setMembers((membersRes.data as Profile[] | null) ?? []);
    setLoading(false);
  }, [spaceId]);

  useEffect(() => {
    reload();
  }, [reload]);

  // 상대가 나중에 참여하거나 기념일이 바뀌면 반영
  useEffect(() => {
    if (!spaceId) return;
    const channel = supabase
      .channel(`space:${spaceId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'spaces', filter: `id=eq.${spaceId}` }, () => {
        reload();
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles', filter: `space_id=eq.${spaceId}` },
        () => {
          reload();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, reload]);

  const me = members.find((m) => m.id === userId) ?? profile ?? null;
  const partner = members.find((m) => m.id !== userId) ?? null;

  return { space, me, partner, loading, reload };
}
