import { createBrowserClient } from '@supabase/ssr';

type Row = Record<string, unknown>;
type QueryResult<T = Row[]> = Promise<{ data: T; error: null; count?: number }>;

const memTables = new Map<string, Row[]>();
let currentSessionUser: { id: string; email: string; app_metadata: Record<string, unknown> } | null = null;
let warnedMissingEnv = false;

function getTable(name: string): Row[] {
  let rows = memTables.get(name);
  if (!rows) {
    rows = [];
    memTables.set(name, rows);
  }
  return rows;
}

function createQueryBuilder(tableName: string) {
  const filters: Array<(row: Row) => boolean> = [];
  let mode: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
  let payload: Row | Row[] | null = null;
  let headOnly = false;
  let singleMode: 'none' | 'single' | 'maybeSingle' = 'none';
  let orderField: string | null = null;
  let orderAsc = true;
  let limitCount: number | null = null;

  const execute = async (): Promise<{ data: unknown; error: null; count?: number }> => {
    const table = getTable(tableName);

    if (mode === 'insert' && payload) {
      const incoming = (Array.isArray(payload) ? payload : [payload]).map(item => ({
        id: item.id ?? crypto.randomUUID(),
        created_at: item.created_at ?? new Date().toISOString(),
        ...item,
      }));
      table.push(...incoming);
      const out = singleMode !== 'none' ? incoming[0] ?? null : incoming;
      return { data: out, error: null };
    }

    if (mode === 'upsert' && payload) {
      const incoming = (Array.isArray(payload) ? payload : [payload]).map(item => ({
        id: item.id ?? crypto.randomUUID(),
        created_at: item.created_at ?? new Date().toISOString(),
        ...item,
      }));
      for (const item of incoming) {
        const idx = table.findIndex(existing => existing.id === item.id);
        if (idx >= 0) table[idx] = { ...table[idx], ...item };
        else table.push(item);
      }
      const out = singleMode !== 'none' ? incoming[0] ?? null : incoming;
      return { data: out, error: null };
    }

    if (mode === 'update' && payload && !Array.isArray(payload)) {
      const updated: Row[] = [];
      for (let i = 0; i < table.length; i++) {
        if (filters.every(fn => fn(table[i]))) {
          table[i] = { ...table[i], ...payload };
          updated.push(table[i]);
        }
      }
      const out = singleMode !== 'none' ? updated[0] ?? null : updated;
      return { data: out, error: null };
    }

    if (mode === 'delete') {
      const kept: Row[] = [];
      const removed: Row[] = [];
      for (const row of table) {
        if (filters.every(fn => fn(row))) removed.push(row);
        else kept.push(row);
      }
      memTables.set(tableName, kept);
      return { data: removed, error: null };
    }

    let matched = table.filter(row => filters.every(fn => fn(row)));
    if (orderField) {
      const field = orderField;
      matched = [...matched].sort((a, b) => {
        const av = String(a[field] ?? '');
        const bv = String(b[field] ?? '');
        return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    const count = matched.length;
    if (limitCount !== null) matched = matched.slice(0, limitCount);
    if (headOnly) return { data: null, error: null, count };
    if (singleMode === 'maybeSingle') return { data: matched[0] ?? null, error: null, count };
    if (singleMode === 'single') return { data: matched[0] ?? null, error: null, count };
    return { data: matched, error: null, count };
  };

  const builder = {
    select(_columns?: string, options?: { count?: string; head?: boolean }) {
      if (options?.head) headOnly = true;
      return builder;
    },
    insert(data: Row | Row[]) {
      mode = 'insert';
      payload = data;
      return builder;
    },
    upsert(data: Row | Row[]) {
      mode = 'upsert';
      payload = data;
      return builder;
    },
    update(data: Row) {
      mode = 'update';
      payload = data;
      return builder;
    },
    delete() {
      mode = 'delete';
      return builder;
    },
    eq(column: string, value: unknown) {
      filters.push(row => row[column] === value);
      return builder;
    },
    neq(column: string, value: unknown) {
      filters.push(row => row[column] !== value);
      return builder;
    },
    in(column: string, values: unknown[]) {
      filters.push(row => values.includes(row[column]));
      return builder;
    },
    is(column: string, value: unknown) {
      filters.push(row => (row[column] ?? null) === value);
      return builder;
    },
    or() {
      return builder;
    },
    order(column: string, options?: { ascending?: boolean }) {
      orderField = column;
      orderAsc = options?.ascending ?? true;
      return builder;
    },
    limit(n: number) {
      limitCount = n;
      return builder;
    },
    maybeSingle() {
      singleMode = 'maybeSingle';
      return execute() as QueryResult<Row | null>;
    },
    single() {
      singleMode = 'single';
      return execute() as QueryResult<Row>;
    },
    then<TResult1 = { data: unknown; error: null; count?: number }, TResult2 = never>(
      onfulfilled?: ((value: { data: unknown; error: null; count?: number }) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ) {
      return execute().then(onfulfilled, onrejected);
    },
  };

  return builder;
}

function createMockSupabaseClient(): ReturnType<typeof createBrowserClient> {
  if (!warnedMissingEnv) {
    warnedMissingEnv = true;
    console.warn('[AI Studio] Supabase env vars not configured — using in-memory stub');
  }

  const client = {
    auth: {
      async getUser() {
        return { data: { user: currentSessionUser }, error: null };
      },
      async getSession() {
        return {
          data: {
            session: currentSessionUser
              ? { access_token: 'mock-session-token', user: currentSessionUser }
              : null,
          },
          error: null,
        };
      },
      async signUp({ email }: { email: string; password: string }) {
        currentSessionUser = { id: crypto.randomUUID(), email, app_metadata: {} };
        return {
          data: { user: currentSessionUser, session: { access_token: 'mock-session-token', user: currentSessionUser } },
          error: null,
        };
      },
      async signInWithPassword({ email }: { email: string; password: string }) {
        currentSessionUser = { id: crypto.randomUUID(), email, app_metadata: {} };
        return {
          data: { user: currentSessionUser, session: { access_token: 'mock-session-token', user: currentSessionUser } },
          error: null,
        };
      },
      async signOut() {
        currentSessionUser = null;
        return { error: null };
      },
    },
    from(table: string) {
      return createQueryBuilder(table);
    },
    storage: {
      from() {
        return {
          async upload(path: string) {
            return { data: { path }, error: null };
          },
          getPublicUrl(path: string) {
            return { data: { publicUrl: `/api/mock-storage/${path}` } };
          },
        };
      },
    },
    channel() {
      const channel = {
        on() {
          return channel;
        },
        subscribe() {
          return channel;
        },
      };
      return channel;
    },
    async removeChannel() {
      return 'ok';
    },
  };

  return client as unknown as ReturnType<typeof createBrowserClient>;
}

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return createMockSupabaseClient();
  }
  return createBrowserClient(url, key);
}
