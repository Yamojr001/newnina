import React, { useEffect, useState } from 'react';
import { useERP } from '../../context/ERPContext';

interface OfflineQueueModalProps {
  onClose: () => void;
}

export const OfflineQueueModal: React.FC<OfflineQueueModalProps> = ({ onClose }) => {
  const {
    offlineQueue,
    isBackendConnected,
    isSyncingOfflineQueue,
    offlineSyncError,
    dismissOfflineSyncError,
    flushOfflineQueue,
    updateOfflineMutationPayload,
    removeOfflineMutation,
    clearOfflineQueue,
  } = useERP();
  const [selectedId, setSelectedId] = useState<string | null>(offlineQueue[0]?.client_mutation_id ?? null);
  const selectedMutation = offlineQueue.find(item => item.client_mutation_id === selectedId) ?? null;
  const [draft, setDraft] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedMutation) {
      setSelectedId(offlineQueue[0]?.client_mutation_id ?? null);
      return;
    }
    setDraft(JSON.stringify(selectedMutation.payload, null, 2));
    setEditError(null);
  }, [selectedId, selectedMutation, offlineQueue]);

  const savePayload = () => {
    try {
      const payload: unknown = JSON.parse(draft);
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        setEditError('The payload must be a JSON object.');
        return;
      }
      const updatedId = updateOfflineMutationPayload(
        selectedMutation!.client_mutation_id,
        payload as Record<string, any>
      );
      setSelectedId(updatedId);
      setEditError(null);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Invalid JSON payload.');
    }
  };

  const removeSelected = () => {
    if (!selectedMutation) return;
    const currentIndex = offlineQueue.findIndex(item => item.client_mutation_id === selectedMutation.client_mutation_id);
    if (!window.confirm(`Permanently delete this pending ${selectedMutation.entity_type.replaceAll('_', ' ')} change? It will not be sent to the server.`)) return;
    removeOfflineMutation(selectedMutation.client_mutation_id);
    setSelectedId(offlineQueue[currentIndex + 1]?.client_mutation_id ?? offlineQueue[currentIndex - 1]?.client_mutation_id ?? null);
  };

  const removePendingMutation = (clientMutationId: string, entityType: string) => {
    if (!window.confirm(`Permanently delete this pending ${entityType.replaceAll('_', ' ')} change? It will not be sent to the server.`)) return;
    const currentIndex = offlineQueue.findIndex(item => item.client_mutation_id === clientMutationId);
    removeOfflineMutation(clientMutationId);
    if (selectedId === clientMutationId) {
      setSelectedId(offlineQueue[currentIndex + 1]?.client_mutation_id ?? offlineQueue[currentIndex - 1]?.client_mutation_id ?? null);
    }
  };

  const handleClearAll = () => {
    if (!offlineQueue.length) return;
    if (!window.confirm(`Permanently discard all ${offlineQueue.length} unsynced changes on this device? They will not be sent to the server.`)) return;
    clearOfflineQueue();
    setSelectedId(null);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="offline-queue-title"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-slate-300 bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 bg-slate-50 p-4">
          <div>
            <h2 id="offline-queue-title" className="text-base font-bold text-slate-900">Offline work queue</h2>
            <p className="mt-1 text-xs text-slate-600">
              {offlineQueue.length} pending change{offlineQueue.length === 1 ? '' : 's'} · {isBackendConnected ? 'Backend connected' : 'Backend unavailable'}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded px-2 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-200">
            Close
          </button>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(220px,0.8fr)_minmax(0,1.2fr)]">
          <aside className="max-h-56 overflow-y-auto border-b border-slate-200 md:max-h-none md:border-b-0 md:border-r">
            {offlineQueue.length === 0 ? (
              <p className="p-5 text-sm text-slate-500">There is no queued offline work.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {offlineQueue.map(item => (
                  <li key={item.client_mutation_id} className={`flex items-start gap-1 px-2 ${selectedId === item.client_mutation_id ? 'bg-sky-50' : ''}`}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.client_mutation_id)}
                      className="min-w-0 flex-1 px-2 py-3 text-left hover:bg-slate-50"
                    >
                      <span className="block text-xs font-bold uppercase text-slate-800">{item.entity_type.replaceAll('_', ' ')}</span>
                      <span className="mt-1 block text-[11px] text-slate-500">
                        {item.action} · {item.queued_at ? new Date(item.queued_at).toLocaleString() : 'Queued previously'}
                      </span>
                      {item.last_error && <span className="mt-1 block text-[11px] text-rose-700">Sync failed: {item.last_error}</span>}
                    </button>
                    <button
                      type="button"
                      onClick={() => removePendingMutation(item.client_mutation_id, item.entity_type)}
                      disabled={isSyncingOfflineQueue}
                      className="mt-2 rounded border border-rose-200 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                      aria-label={`Delete pending ${item.entity_type.replaceAll('_', ' ')} work`}
                      title="Delete this pending change"
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <div className="flex min-h-0 flex-col gap-3 p-4">
            {offlineSyncError && (
              <div role="alert" className="flex items-start justify-between gap-3 rounded border border-rose-200 bg-rose-50 p-2 text-xs text-rose-800">
                <span>{offlineSyncError}</span>
                <button type="button" onClick={dismissOfflineSyncError} className="shrink-0 font-semibold underline">Dismiss</button>
              </div>
            )}
            {selectedMutation ? (
              <>
                <div className="text-xs text-slate-600">
                  <span className="font-semibold">{selectedMutation.entity_type}</span> / {selectedMutation.action}
                  <span className="ml-2 break-all font-mono text-[10px] text-slate-400">{selectedMutation.client_mutation_id}</span>
                </div>
                <label htmlFor="offline-payload-editor" className="text-xs font-semibold text-slate-700">Edit pending payload (JSON)</label>
                <textarea
                  id="offline-payload-editor"
                  value={draft}
                  onChange={event => setDraft(event.target.value)}
                  disabled={isSyncingOfflineQueue}
                  spellCheck={false}
                  className="min-h-40 flex-1 resize-y rounded border border-slate-300 bg-slate-950 p-3 font-mono text-xs text-slate-100 disabled:opacity-60"
                />
                {editError && <p role="alert" className="text-xs text-rose-700">{editError}</p>}
                <div className="flex flex-wrap justify-between gap-2">
                  <button type="button" onClick={removeSelected} disabled={isSyncingOfflineQueue} className="rounded border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                    Delete selected work
                  </button>
                  <button type="button" onClick={savePayload} disabled={isSyncingOfflineQueue} className="rounded bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
                    Save payload
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-sm text-slate-500">No queued item selected.</div>
            )}
          </div>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 p-3">
          <button type="button" onClick={handleClearAll} disabled={!offlineQueue.length || isSyncingOfflineQueue} className="rounded border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
            Clear all queued work
          </button>
          <button type="button" onClick={() => void flushOfflineQueue()} disabled={!offlineQueue.length || isSyncingOfflineQueue} className="rounded bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50">
            {isSyncingOfflineQueue ? 'Syncing…' : 'Sync now'}
          </button>
        </footer>
      </section>
    </div>
  );
};
