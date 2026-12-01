import { useState } from 'react';
import { Activity, CheckCircle2, AlertTriangle, XCircle, HelpCircle, MinusCircle, RefreshCw, Plug, FolderOpen } from 'lucide-react';
import type { HealthReport, HealthState } from '@shared/types';
import { api, formatDate } from '../lib/api';
import { useLoad } from '../lib/hooks';
import { reportError } from '../store/app';
import { Button, Card, Empty, PageHeader, Spinner, cx } from '../components/ui';

const ICON: Record<HealthState, { icon: typeof CheckCircle2; cls: string; label: string }> = {
  ok: { icon: CheckCircle2, cls: 'text-ok', label: 'OK' },
  warn: { icon: AlertTriangle, cls: 'text-warn', label: 'Atenção' },
  error: { icon: XCircle, cls: 'text-err', label: 'Erro' },
  unknown: { icon: HelpCircle, cls: 'text-faint', label: 'Desconhecido' },
  not_configured: { icon: MinusCircle, cls: 'text-faint', label: 'Não configurado' },
};

export function HealthPage() {
  const [test, setTest] = useState(false);
  const { data, loading, error, reload } = useLoad(() => api<HealthReport>('health.report', { testConnections: test }), [test], null as HealthReport | null);
  const summary = data ? (['error', 'warn', 'ok'] as HealthState[]).map((s) => ({ s, n: data.checks.filter((c) => c.state === s).length })) : [];

  return (
    <div>
      <PageHeader
        icon={<Activity className="h-5 w-5" />}
        title="Saúde do sistema"
        subtitle="Banco de dados, FFmpeg, disco, fila, provedores, backup e atualizações"
        actions={
          <>
            <Button onClick={() => api('app.revealDataDir').catch(reportError)} icon={<FolderOpen className="h-4 w-4" />}>
              Pasta de dados
            </Button>
            <Button onClick={reload} icon={<RefreshCw className="h-4 w-4" />}>
              Verificar novamente
            </Button>
            <Button variant="primary" onClick={() => (test ? reload() : setTest(true))} icon={<Plug className="h-4 w-4" />} title="Faz chamadas de listagem (sem custo de geração) aos provedores configurados">
              Testar conexões
            </Button>
          </>
        }
      />
      {loading && !data ? (
        <Spinner label="Verificando…" />
      ) : error || !data ? (
        <Empty title="Falha ao gerar o relatório">{error}</Empty>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            {summary.map(({ s, n }) => {
              const I = ICON[s];
              return (
                <div key={s} className="flex items-center gap-2 rounded-xl border border-line bg-panel px-4 py-3">
                  <I.icon className={cx('h-5 w-5', I.cls)} />
                  <span className="text-2xl font-semibold tabular-nums">{n}</span>
                  <span className="text-sm text-muted">{I.label}</span>
                </div>
              );
            })}
            <div className="ml-auto text-right text-xs text-muted">
              HISTORIEI {data.appVersion} · Electron {data.electronVersion} · Node {data.nodeVersion} · {data.platform}
              <br />
              Gerado em {formatDate(data.generatedAt)}
              <br />
              <span className="break-all">{data.dataDir}</span>
            </div>
          </div>
          <Card title="Verificações" padded={false}>
            <ul className="divide-y divide-line">
              {data.checks.map((c) => {
                const I = ICON[c.state];
                return (
                  <li key={c.id} className="flex gap-3 px-4 py-3">
                    <I.icon className={cx('mt-0.5 h-5 w-5 shrink-0', I.cls)} />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{c.label}</div>
                      <div className="text-sm text-muted">{c.detail}</div>
                      {c.recommendation && <div className="mt-1 text-xs text-accent">→ {c.recommendation}</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
