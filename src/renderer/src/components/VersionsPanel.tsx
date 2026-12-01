import { useState } from 'react';
import { History, RotateCcw, Eye } from 'lucide-react';
import type { VersionRecord, VersionedEntity } from '@shared/types';
import { api, formatDate } from '../lib/api';
import { useLoad } from '../lib/hooks';
import { reportError, useApp } from '../store/app';
import { Badge, Button, Modal, Spinner } from './ui';
import { confirmDialog } from './dialogs';

const ORIGIN_LABEL: Record<VersionRecord['origin'], string> = { user: 'manual', ai: 'IA', restore: 'restauração', autosave: 'automática', import: 'importação' };

/** Histórico de versões de uma entidade, com visualização e restauração (a versão atual é guardada antes). */
export function VersionsPanel({ entityType, entityId, onRestored, refreshKey }: { entityType: VersionedEntity; entityId: string; onRestored: () => void; refreshKey?: unknown }) {
  const toast = useApp((s) => s.toast);
  const { data, loading, reload } = useLoad(() => api<VersionRecord[]>('versions.list', { entityType, entityId }), [entityType, entityId, refreshKey], [] as VersionRecord[]);
  const [view, setView] = useState<VersionRecord | null>(null);

  const restore = async (v: VersionRecord) => {
    const ok = await confirmDialog({
      title: `Restaurar versão ${v.version}?`,
      message: 'O conteúdo atual será guardado como uma nova versão ("Antes da restauração") e então substituído por esta versão.',
      confirmLabel: 'Restaurar',
    });
    if (!ok) return;
    try {
      await api('versions.restore', { id: v.id, confirm: true });
      toast({ kind: 'success', title: `Versão ${v.version} restaurada` });
      setView(null);
      onRestored();
      void reload();
    } catch (err) {
      reportError(err);
    }
  };

  if (loading) return <Spinner />;
  if (!data.length) return <p className="text-sm text-muted">Nenhuma versão registrada ainda. As versões são criadas automaticamente ao salvar.</p>;
  return (
    <>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {data.map((v) => (
          <li key={v.id} className="flex items-center gap-3 px-3 py-2 text-sm">
            <History className="h-4 w-4 shrink-0 text-faint" />
            <span className="w-10 font-mono text-xs text-muted">v{v.version}</span>
            <Badge tone={v.origin === 'ai' ? 'accent' : v.origin === 'user' ? 'blue' : 'neutral'}>{ORIGIN_LABEL[v.origin]}</Badge>
            <span className="flex-1 truncate">{v.note || '—'}</span>
            <span className="text-xs text-faint">{formatDate(v.createdAt)}</span>
            <Button size="sm" variant="ghost" onClick={() => setView(v)} icon={<Eye className="h-3.5 w-3.5" />}>
              Ver
            </Button>
            <Button size="sm" variant="ghost" onClick={() => restore(v)} icon={<RotateCcw className="h-3.5 w-3.5" />}>
              Restaurar
            </Button>
          </li>
        ))}
      </ul>
      {view && (
        <Modal
          open
          onClose={() => setView(null)}
          title={`Versão ${view.version} — ${formatDate(view.createdAt)}`}
          width="max-w-3xl"
          footer={
            <>
              <Button onClick={() => setView(null)}>Fechar</Button>
              <Button variant="primary" onClick={() => restore(view)}>
                Restaurar esta versão
              </Button>
            </>
          }
        >
          <dl className="space-y-3 text-sm">
            {Object.entries(view.snapshot)
              .filter(([, val]) => val !== '' && val != null && !(Array.isArray(val) && !val.length))
              .map(([k, val]) => (
                <div key={k}>
                  <dt className="text-xs font-medium text-muted">{k}</dt>
                  <dd className="mt-0.5 max-h-60 overflow-y-auto whitespace-pre-wrap rounded bg-panel-2 p-2 text-xs">{typeof val === 'string' ? val : JSON.stringify(val, null, 2)}</dd>
                </div>
              ))}
          </dl>
        </Modal>
      )}
    </>
  );
}
