/* Cross-device sync through the Hub account. The device stays the source of truth: the app works offline and without an
   account; once signed in (and allowed on this app), each sync pulls newer records, merges them (newest `updatedAt` wins)
   and pushes the local changes. The remote table is supabase/schema.sql (`food_tracking.records`, protected by RLS). */

const PAGE = 500;
const CHUNK = 200;
const iso = (value) => new Date(value).toISOString();

export function createSync({ repo, client, auth, now = () => new Date().toISOString() }) {
  let running = null;

  async function pull(since) {
    const rows = [];
    for (let offset = 0; ; offset += PAGE) {
      const filter = since ? `&updated_at=gt.${encodeURIComponent(since)}` : '';
      const page = await client.rest(`/records?select=id,kind,data,updated_at,deleted&order=updated_at.asc&limit=${PAGE}&offset=${offset}${filter}`);
      rows.push(...page);
      if (page.length < PAGE) break;
    }
    return rows.map((row) => ({ id: row.id, kind: row.kind, data: row.data, updatedAt: iso(row.updated_at), deleted: Boolean(row.deleted) }));
  }

  async function push(records) {
    const userId = client.user.id;
    for (let i = 0; i < records.length; i += CHUNK) {
      const body = records.slice(i, i + CHUNK).map((r) => ({ user_id: userId, id: r.id, kind: r.kind, data: r.data, updated_at: r.updatedAt, deleted: Boolean(r.deleted) }));
      await client.rest('/records?on_conflict=user_id,id', { method: 'POST', body, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    }
  }

  async function run() {
    if (!auth.hasAccess) return { skipped: true, pulled: 0, pushed: 0 };
    const startedAt = now();
    const pulledMark = (await repo.getMeta('sync.pulled')) || '';
    const pushedMark = (await repo.getMeta('sync.pushed')) || '';

    const remote = await pull(pulledMark);
    const pulled = await repo.applyRemote(remote);
    if (remote.length) await repo.setMeta('sync.pulled', remote.reduce((max, r) => (r.updatedAt > max ? r.updatedAt : max), pulledMark));

    const fromRemote = new Map(remote.map((r) => [r.id, r.updatedAt]));
    const outgoing = (await repo.changedSince(pushedMark)).filter((r) => fromRemote.get(r.id) !== r.updatedAt);
    await push(outgoing);
    await repo.setMeta('sync.pushed', startedAt);
    await repo.setMeta('sync.at', now());
    return { skipped: false, pulled, pushed: outgoing.length };
  }

  return {
    /* One sync at a time: a call during a running sync waits for it. */
    sync() {
      running ||= run().finally(() => { running = null; });
      return running;
    },
    lastSync: () => repo.getMeta('sync.at'),
  };
}
