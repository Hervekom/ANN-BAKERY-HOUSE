import { useCallback, useEffect, useMemo, useState } from 'react';
import { History, RefreshCw, ShieldAlert } from 'lucide-react';
import type { AdminSessionInfo } from '../../lib/auth';
import {
  listActivityLog,
  type ActivityLogFilters,
} from '../../lib/adminData';
import type { AdminActivityAction, AdminActivityLogRow } from '../../lib/dbTypes';
import { formatDateTime } from '../../lib/format';
import { ErrorNotice, MigrationNotice } from '../notices';
import { Button, Card, EmptyState, SectionTitle, Spinner } from '../ui';

const ACTION_LABEL: Record<AdminActivityAction, string> = {
  insert: 'Created',
  update: 'Changed',
  delete: 'Deleted',
};

const ACTION_BADGE: Record<AdminActivityAction, string> = {
  insert: 'border-[#3C5826]/35 bg-[#3C5826]/12 text-[#2F461D]',
  update: 'border-[#FD8F00]/45 bg-[#FDD364]/25 text-[#7A4A00]',
  delete: 'border-[#AF140B]/30 bg-[#AF140B]/10 text-[#AF140B]',
};

const ENTITY_LABEL: Record<string, string> = {
  product: 'Product',
  product_option: 'Variant',
  category: 'Category',
  site_setting: 'Setting',
  review: 'Review',
  customer: 'Customer',
  order: 'Order',
  order_item: 'Order item',
  media: 'Media',
};

const SELECT_CLASS =
  'min-h-[42px] w-full rounded-lg border border-[#DDD4BE] bg-[#FAF6EE] px-3 py-2 text-sm text-[#111111] focus:border-[#AF140B] focus:outline-none';

interface ActorReport {
  email: string;
  total: number;
  inserts: number;
  updates: number;
  deletes: number;
}

function entityLabel(type: string): string {
  return ENTITY_LABEL[type] ?? type.replace(/_/g, ' ');
}

function changedKeys(row: AdminActivityLogRow): string[] {
  if (row.action !== 'update' || !row.details) return [];
  const changed = (row.details as { changed?: Record<string, unknown> }).changed;
  return changed && typeof changed === 'object' ? Object.keys(changed) : [];
}

export default function ActivityLogSection({ session }: { session: AdminSessionInfo }) {
  const [filters, setFilters] = useState<Required<Pick<ActivityLogFilters, 'action' | 'entityType'>> & {
    actorEmail: string;
  }>({ actorEmail: 'all', action: 'all', entityType: 'all' });
  const [rows, setRows] = useState<AdminActivityLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await listActivityLog({
      actorEmail: filters.actorEmail === 'all' ? undefined : filters.actorEmail,
      action: filters.action,
      entityType: filters.entityType,
    });
    setRows(result.data ?? []);
    setMissing(result.missingRelation);
    setError(result.error);
    setLoading(false);
  }, [filters]);

  useEffect(() => {
    void load();
  }, [load]);

  const actors = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of rows) {
      const key = row.actor_email ?? row.actor_id ?? 'unknown';
      if (!seen.has(key)) seen.set(key, row.actor_email ?? 'Unknown admin');
    }
    return [...seen.entries()].map(([value, label]) => ({ value, label }));
  }, [rows]);

  const entityTypes = useMemo(() => {
    const set = new Set(rows.map((row) => row.entity_type));
    return [...set].sort();
  }, [rows]);

  const report = useMemo<ActorReport[]>(() => {
    const map = new Map<string, ActorReport>();
    for (const row of rows) {
      const email = row.actor_email ?? row.actor_id ?? 'Unknown admin';
      const entry = map.get(email) ?? { email, total: 0, inserts: 0, updates: 0, deletes: 0 };
      entry.total += 1;
      if (row.action === 'insert') entry.inserts += 1;
      else if (row.action === 'update') entry.updates += 1;
      else entry.deletes += 1;
      map.set(email, entry);
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [rows]);

  return (
    <div>
      <SectionTitle
        title="Activity Log"
        description="Tamper-proof audit trail of every administrator action. Entries are written by the database itself — they cannot be edited or erased from the dashboard."
      />

      {missing && <div className="mt-5"><MigrationNotice /></div>}
      {error && <div className="mt-5"><ErrorNotice message={error} /></div>}

      {report.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-3 font-display text-lg font-bold text-[#111111]">Report by admin</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {report.map((entry) => (
              <Card key={entry.email} className="p-4">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-[#7E22CE]" aria-hidden="true" />
                  <p className="truncate text-sm font-semibold text-[#111111]" title={entry.email}>
                    {entry.email}
                  </p>
                </div>
                <p className="mt-2 text-xs text-[#5C5952]">
                  <span className="font-semibold text-[#111111]">{entry.total}</span> action
                  {entry.total === 1 ? '' : 's'} · {entry.inserts} created · {entry.updates} changed
                </p>
                <p className="mt-1 text-xs">
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 font-semibold ${
                      entry.deletes > 0
                        ? 'border-[#AF140B]/30 bg-[#AF140B]/10 text-[#AF140B]'
                        : 'border-[#DDD4BE] bg-[#FAF6EE] text-[#5C5952]'
                    }`}
                  >
                    {entry.deletes} deletion{entry.deletes === 1 ? '' : 's'}
                  </span>
                </p>
              </Card>
            ))}
          </div>
        </div>
      )}

      <Card className="mt-6 p-4 sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <label className="block min-w-[180px] flex-1">
            <span className="mb-1 block text-xs font-semibold text-[#111111]">Admin</span>
            <select
              value={filters.actorEmail}
              onChange={(e) => setFilters((f) => ({ ...f, actorEmail: e.target.value }))}
              className={SELECT_CLASS}
            >
              <option value="all">All admins</option>
              {actors.map((actor) => (
                <option key={actor.value} value={actor.value}>
                  {actor.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-[150px] flex-1">
            <span className="mb-1 block text-xs font-semibold text-[#111111]">Action</span>
            <select
              value={filters.action}
              onChange={(e) =>
                setFilters((f) => ({ ...f, action: e.target.value as AdminActivityAction | 'all' }))
              }
              className={SELECT_CLASS}
            >
              <option value="all">All actions</option>
              <option value="insert">Created</option>
              <option value="update">Changed</option>
              <option value="delete">Deleted</option>
            </select>
          </label>
          <label className="block min-w-[150px] flex-1">
            <span className="mb-1 block text-xs font-semibold text-[#111111]">Entity</span>
            <select
              value={filters.entityType}
              onChange={(e) => setFilters((f) => ({ ...f, entityType: e.target.value }))}
              className={SELECT_CLASS}
            >
              <option value="all">All entities</option>
              {entityTypes.map((type) => (
                <option key={type} value={type}>
                  {entityLabel(type)}
                </option>
              ))}
            </select>
          </label>
          <Button variant="secondary" onClick={() => void load()} disabled={loading}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh
          </Button>
        </div>
      </Card>

      <div className="mt-5">
        {loading ? (
          <Spinner label="Loading activity…" />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No activity recorded yet"
            description="Once an administrator creates, edits or deletes something, the action will appear here automatically."
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.map((row) => {
              const keys = changedKeys(row);
              const isSelf = row.actor_id === session.userId;
              return (
                <li
                  key={row.id}
                  className="rounded-xl border border-[#E8DFC8] bg-[#FFFDF9] p-3 sm:p-4"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${ACTION_BADGE[row.action]}`}
                    >
                      {ACTION_LABEL[row.action]}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wide text-[#5C5952]">
                      {entityLabel(row.entity_type)}
                    </span>
                    {row.entity_label && (
                      <span className="min-w-0 truncate text-sm font-semibold text-[#111111]">
                        {row.entity_label}
                      </span>
                    )}
                    {keys.length > 0 && (
                      <span className="text-xs text-[#5C5952]">— {keys.join(', ')}</span>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#5C5952]">
                    <span className="inline-flex items-center gap-1">
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      {formatDateTime(row.created_at)}
                    </span>
                    <span className="truncate">
                      {row.actor_email ?? 'Unknown admin'}
                      {isSelf && <span className="ml-1 font-semibold text-[#7E22CE]">(you)</span>}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
