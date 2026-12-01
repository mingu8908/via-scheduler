import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { supabase } from '../lib/supabase';
import { useAuth } from '../providers/AuthProvider';
import type { Todo } from '../types/database';

/** 완료한 할 일은 최근 며칠 것만 불러옴 */
const DONE_KEEP_DAYS = 3;

export type TodoInput = Pick<Todo, 'title' | 'note' | 'space_id' | 'due_date' | 'assignee_id'>;

interface TodosState {
  /** 내가 볼 수 있는 할 일 (내 캘린더들 + 나만 보기) */
  todos: Todo[];
  loaded: boolean;
  addTodo: (input: TodoInput) => Promise<Todo>;
  updateTodo: (id: string, patch: Partial<TodoInput>) => Promise<void>;
  setDone: (id: string, done: boolean) => Promise<void>;
  deleteTodo: (id: string) => Promise<void>;
}

const TodosContext = createContext<TodosState | undefined>(undefined);

/**
 * 할 일을 한 곳에서 불러오고 구독합니다 (홈과 캘린더 화면이 같이 씀).
 * 보안 규칙(RLS) 덕분에 내가 볼 수 있는 할 일만 내려옴
 */
export function TodosProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [todos, setTodos] = useState<Todo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const instanceId = useRef(Math.random().toString(36).slice(2, 10)).current;

  const reload = useCallback(async () => {
    if (!userId) {
      setTodos([]);
      setLoaded(false);
      return;
    }
    const since = new Date(Date.now() - DONE_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('todos')
      .select('*')
      .or(`done.eq.false,done_at.gte.${since}`)
      .order('created_at', { ascending: true });
    if (error) {
      // todos 테이블이 아직 없으면 (SQL 미실행) 빈 목록
      console.warn('[todos] failed to load:', error.message);
    } else {
      setTodos((data as Todo[] | null) ?? []);
    }
    setLoaded(true);
  }, [userId]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (!userId) return;
    const upsert = (row: Todo) => setTodos((prev) => [...prev.filter((x) => x.id !== row.id), row]);
    const channel = supabase
      .channel(`todos:${userId}:${instanceId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'todos' }, (p) => upsert(p.new as Todo))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'todos' }, (p) => upsert(p.new as Todo))
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'todos' }, (p) => {
        const id = (p.old as Partial<Todo>).id;
        if (id) setTodos((prev) => prev.filter((x) => x.id !== id));
      })
      .subscribe();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') reload();
    });
    return () => {
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [userId, instanceId, reload]);

  const addTodo = useCallback(
    async (input: TodoInput) => {
      if (!userId) throw new Error('Not signed in');
      const { data, error } = await supabase
        .from('todos')
        .insert({ ...input, creator_id: userId })
        .select('*')
        .single();
      if (error) throw error;
      const row = data as Todo;
      setTodos((prev) => [...prev.filter((x) => x.id !== row.id), row]);
      return row;
    },
    [userId],
  );

  const updateTodo = useCallback(async (id: string, patch: Partial<TodoInput>) => {
    const { data, error } = await supabase.from('todos').update(patch).eq('id', id).select('*').single();
    if (error) throw error;
    const row = data as Todo;
    setTodos((prev) => prev.map((x) => (x.id === id ? row : x)));
  }, []);

  const setDone = useCallback(
    async (id: string, done: boolean) => {
      const patch = { done, done_at: done ? new Date().toISOString() : null, done_by: done ? userId : null };
      // 체크는 바로 보이게 (실패하면 되돌림)
      let before: Todo | undefined;
      setTodos((prev) =>
        prev.map((x) => {
          if (x.id !== id) return x;
          before = x;
          return { ...x, ...patch };
        }),
      );
      const { error } = await supabase.from('todos').update(patch).eq('id', id);
      if (error) {
        if (before) setTodos((prev) => prev.map((x) => (x.id === id ? before! : x)));
        throw error;
      }
    },
    [userId],
  );

  const deleteTodo = useCallback(async (id: string) => {
    const { error } = await supabase.from('todos').delete().eq('id', id);
    if (error) throw error;
    setTodos((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const value = useMemo<TodosState>(
    () => ({ todos, loaded, addTodo, updateTodo, setDone, deleteTodo }),
    [todos, loaded, addTodo, updateTodo, setDone, deleteTodo],
  );
  return createElement(TodosContext.Provider, { value }, children);
}

export function useTodos(): TodosState {
  const ctx = useContext(TodosContext);
  if (!ctx) throw new Error('useTodos must be used inside TodosProvider.');
  return ctx;
}

/** 할 일 주인 (체크할 수 있는 사람). 예전 데이터는 만든 사람 */
export function todoOwnerId(todo: Todo): string {
  return todo.assignee_id ?? todo.creator_id;
}

/**
 * 할 일 정렬: 안 한 것 먼저 → 날짜 있는 것(빠른 날짜순) → 날짜 없는 것 → 만든 순.
 * 완료한 것은 맨 아래 (최근에 완료한 순)
 */
export function sortTodos(list: Todo[]): Todo[] {
  return [...list].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.done && b.done) return (b.done_at ?? '').localeCompare(a.done_at ?? '');
    if (a.due_date !== b.due_date) {
      if (!a.due_date) return 1;
      if (!b.due_date) return -1;
      return a.due_date.localeCompare(b.due_date);
    }
    return a.created_at.localeCompare(b.created_at);
  });
}
