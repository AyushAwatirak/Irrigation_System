import { useState } from 'react';
import { AlertTriangle, Bell, CheckCheck, Info, OctagonAlert, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTime, formatRelativeTime } from '../lib/format';
import type { WorkspacePayload } from '../types/smartfarm';

interface NotificationsViewProps {
  workspace: WorkspacePayload;
  onRefresh: () => Promise<void>;
}

export function NotificationsView({ workspace, onRefresh }: NotificationsViewProps) {
  const { notifications } = workspace;
  const [filter, setFilter] = useState<'all' | 'unread' | 'critical'>('all');
  const [busy, setBusy] = useState(false);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const filtered = notifications.filter((n) => {
    if (filter === 'unread') return !n.read;
    if (filter === 'critical') return n.severity === 'critical';
    return true;
  });

  const handleMarkRead = async (id: string) => {
    setBusy(true);
    try {
      await api.markNotificationRead(id);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    setBusy(true);
    try {
      await api.markAllNotificationsRead();
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    try {
      await api.deleteNotification(id);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Notifications & Alerts</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {unreadCount} unread alerts · Irrigation events, moisture thresholds, pump faults, and tank warnings
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 bg-white border border-[#E2E8E5] rounded-xl">
            {(['all', 'unread', 'critical'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                  filter === tab ? 'bg-[#14532D] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleMarkAllRead}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-[#E2E8E5] hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCheck className="w-4 h-4 text-[#14532D]" />
              <span>Mark All Read</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#E2E8E5] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <Bell className="w-9 h-9 text-slate-300 mx-auto mb-3" />
            <div className="text-sm font-bold text-slate-900">No alerts in this filter</div>
            <p className="text-xs text-slate-500 mt-1">
              Alerts appear automatically when pumps start, finish, or encounter safety interlocks.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtered.map((n) => {
              const Icon =
                n.severity === 'critical'
                  ? OctagonAlert
                  : n.severity === 'warning'
                  ? AlertTriangle
                  : Info;
              const iconColor =
                n.severity === 'critical'
                  ? 'text-red-600'
                  : n.severity === 'warning'
                  ? 'text-amber-600'
                  : 'text-[#0284C7]';

              return (
                <div
                  key={n.id}
                  className={`p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 transition-colors ${
                    n.read ? 'bg-white' : 'bg-sky-50/40'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${iconColor}`} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-bold uppercase tracking-wide ${iconColor}`}>
                          {n.severity}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500">{n.type.replace(/_/g, ' ')}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500">{formatRelativeTime(n.createdAt)}</span>
                        {!n.read && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="font-semibold text-[#14532D]">Unread</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-sm sm:text-base font-bold text-slate-900 mt-1">{n.title}</h3>
                      <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">{n.message}</p>
                      <div className="text-[11px] font-mono text-slate-400 mt-1.5">
                        {formatDateTime(n.createdAt)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    {!n.read && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleMarkRead(n.id)}
                        className="min-h-[36px] px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Mark Read
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(n.id)}
                      aria-label="Delete notification"
                      className="w-9 h-9 rounded-lg hover:bg-red-50 flex items-center justify-center text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
