import { useCallback, useEffect, useRef, useState } from 'react';

import { supabase } from '../lib/supabase';
import type { EventComment } from '../types/database';

const COMMENT_COLUMNS = 'id, event_id, user_id, content, created_at';

function sortComments(list: EventComment[]): EventComment[] {
  return [...list].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
}

/** 일정 하나의 댓글 목록 + 실시간 반영 + 작성/삭제 */
export function useEventComments(eventId: string | undefined) {
  const [comments, setComments] = useState<EventComment[]>([]);
  const [loading, setLoading] = useState(true);
  const instanceId = useRef(Math.random().toString(36).slice(2, 10)).current;

  const load = useCallback(async () => {
    if (!eventId) return;
    const { data, error } = await supabase
      .from('event_comments')
      .select(COMMENT_COLUMNS)
      .eq('event_id', eventId)
      .order('created_at', { ascending: true });
    if (error) console.warn('[comments] failed to load:', error.message);
    setComments(sortComments((data as EventComment[] | null) ?? []));
    setLoading(false);
  }, [eventId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!eventId) return;
    const channel = supabase
      .channel(`comments:${eventId}:${instanceId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'event_comments', filter: `event_id=eq.${eventId}` },
        (p) => {
          const row = p.new as EventComment;
          setComments((prev) => sortComments([...prev.filter((c) => c.id !== row.id), row]));
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'event_comments', filter: `event_id=eq.${eventId}` },
        (p) => {
          const row = p.new as EventComment;
          setComments((prev) => prev.map((c) => (c.id === row.id ? row : c)));
        },
      )
      // DELETE 는 Supabase 가 filter 를 적용하지 않으므로 id 로만 제거
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'event_comments' }, (p) => {
        const oldId = (p.old as Partial<EventComment>).id;
        if (oldId) setComments((prev) => prev.filter((c) => c.id !== oldId));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [eventId, instanceId]);

  const addComment = useCallback(
    async (userId: string, content: string) => {
      if (!eventId) return;
      const { data, error } = await supabase
        .from('event_comments')
        .insert({ event_id: eventId, user_id: userId, content })
        .select(COMMENT_COLUMNS)
        .single();
      if (error) throw error;
      const row = data as EventComment;
      setComments((prev) => sortComments([...prev.filter((c) => c.id !== row.id), row]));
    },
    [eventId],
  );

  const deleteComment = useCallback(async (commentId: string) => {
    const { error } = await supabase.from('event_comments').delete().eq('id', commentId);
    if (error) throw error;
    setComments((prev) => prev.filter((c) => c.id !== commentId));
  }, []);

  return { comments, loading, addComment, deleteComment };
}
