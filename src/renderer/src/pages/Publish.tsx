import { useEffect, useMemo, useRef, useState } from 'react';
import { Send, Plus, X, RefreshCw, Trash2, Save, CalendarClock, Ban, AlertTriangle, CheckCircle2, Film, Users } from 'lucide-react';
import type { Publication, PublicationStatus, PublicationTarget } from '@shared/types';
import { parseHashtags } from '@shared/text';
import { api, formatDate } from '../lib/api';
import { useLoad } from '../lib/hooks';
import { useApp, useCurrentProject, reportError } from '../store/app';
import { Badge, Button, Card, Empty, Field, Input, PageHeader, Spinner, Tabs, Textarea, Toggle, cx } from '../components/ui';
import { MediaThumb, ProviderNotice, useAssets } from '../components/common';
import { AssetPicker } from '../components/AssetPicker';
import { AssistPanel } from '../components/AssistPanel';
import { confirmDialog } from '../components/dialogs';

interface Account {
  id: string;
  platform: string;
  username: string;
  displayName: string;
  active: boolean;
}

const STATUS: Record<PublicationStatus, { label: string; tone: 'neutral' | 'accent' | 'ok' | 'warn' | 'err' | 'blue' }> = {
  draft: { label: 'Rascunho', tone: 'neutral' },
  scheduled: { label: 'Agendada', tone: 'blue' },
  processing: { label: 'Processando', tone: 'accent' },
  published: { label: 'Publicada', tone: 'ok' },
  partial: { label: 'Parcial', tone: 'warn' },
  failed: { label: 'Falhou', tone: 'err' },
  cancelled: { label: 'Cancelada', tone: 'neutral' },
  unknown: { label: 'Desconhecido', tone: 'warn' },
};

type Draft = { id?: string; title: string; content: string; hashtags: string; assetIds: string[]; targets: PublicationTarget[]; scheduledFor: string; publishNow: boolean };
const emptyDraft = (): Draft => ({ title: '', content: '', hashtags: '', assetIds: [], targets: [], scheduledFor: '', publishNow: false });

/** Converte ISO → valor de <input type="datetime-local"> no fuso local, e vice-versa. */
const isoToLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const localToIso = (v: string) => (v ? new Date(v).toISOString() : null);

export function PublishPage() {
  const project = useCurrentProject();
  const providers = useApp((s) => s.providers);
  const zernioOk = providers.find((p) => p.id === 'zernio')?.configured ?? false;
  const [tab, setTab] = useState<'list' | 'calendar'>('list');
  const { data: pubs, setData: setPubs, loading, reload } = useLoad(() => api<Publication[]>('publications.list', { projectId: project?.id }), [project?.id], [] as Publication[]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accLoading, setAccLoading] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const dirtyRef = useRef(false);
  // Trocar de projeto fecha o rascunho aberto (ele pertence ao projeto anterior).
  useEffect(() => {
    setDraft(null);
    dirtyRef.current = false;
  }, [project?.id]);
  /** Pede confirmação antes de descartar alterações não salvas do rascunho aberto. */
  const leaveDraft = async (): Promise<boolean> => {
    if (!dirtyRef.current) return true;
    const ok = await confirmDialog({ title: 'Descartar alterações?', message: 'O rascunho aberto tem alterações que ainda não foram salvas.', confirmLabel: 'Descartar', danger: true });
    if (ok) dirtyRef.current = false;
    return ok;
  };
  const switchTo = async (next: Draft | null) => {
    if (await leaveDraft()) setDraft(next);
  };

  const loadAccounts = async (refresh = false) => {
    if (!zernioOk) return;
    setAccLoading(true);
    try {
      setAccounts(await api<Account[]>('zernio.accounts', { refresh }));
    } catch (err) {
      reportError(err, 'Não foi possível ler as contas da Zernio');
    } finally {
      setAccLoading(false);
    }
  };
  useEffect(() => {
    void loadAccounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zernioOk]);

  const toDraft = (p: Publication): Draft => ({ id: p.id, title: p.title, content: p.content, hashtags: p.hashtags.map((h) => `#${h}`).join(' '), assetIds: p.assetIds, targets: p.targets, scheduledFor: isoToLocal(p.scheduledFor), publishNow: p.publishNow });
  const open = (p: Publication) => {
    if (draft?.id === p.id) return;
    void switchTo(toDraft(p));
  };
  const replace = (p: Publication) => setPubs((xs) => (xs.some((x) => x.id === p.id) ? xs.map((x) => (x.id === p.id ? p : x)) : [p, ...xs]));
  const current = draft?.id ? pubs.find((p) => p.id === draft.id) : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        icon={<Send className="h-5 w-5" />}
        title="Publicação"
        subtitle="Agende e publique via Zernio. Nada é enviado sem sua confirmação."
        actions={
          <>
            <Tabs value={tab} onChange={setTab} items={[{ id: 'list', label: 'Publicações' }, { id: 'calendar', label: 'Calendário', icon: <CalendarClock className="h-3.5 w-3.5" /> }]} />
            <Button variant="primary" onClick={() => void switchTo(emptyDraft())} icon={<Plus className="h-4 w-4" />}>
              Nova publicação
            </Button>
          </>
        }
      />
      <ProviderNotice capability="publish" />
      <div className="flex min-h-0 flex-1 gap-4">
        <div className="min-w-0 flex-1 overflow-y-auto">
          {loading ? (
            <Spinner />
          ) : tab === 'calendar' ? (
            <Calendar pubs={pubs} onOpen={open} />
          ) : pubs.length === 0 ? (
            <Empty icon={<Send className="h-8 w-8" />} title="Nenhuma publicação" action={<Button variant="primary" onClick={() => void switchTo(emptyDraft())}>Criar rascunho</Button>}>
              Monte o post com vídeo, legenda e hashtags, escolha as contas e defina a data. O envio só acontece quando você confirmar.
            </Empty>
          ) : (
            <ul className="space-y-2">
              {pubs.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => open(p)} className={cx('flex w-full items-center gap-3 rounded-xl border bg-panel p-3 text-left', draft?.id === p.id ? 'border-accent' : 'border-line hover:border-accent/50')}>
                    <Film className="h-5 w-5 shrink-0 text-faint" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{p.title || p.content.slice(0, 80) || 'Sem título'}</div>
                      <div className="text-xs text-muted">
                        {p.targets.map((t) => t.accountLabel ?? t.platform).join(', ') || 'sem contas'} · {p.publishNow ? 'publicar agora' : p.scheduledFor ? formatDate(p.scheduledFor) : 'sem data'}
                      </div>
                      {p.lastError && <div className="truncate text-xs text-err">{p.lastError}</div>}
                    </div>
                    <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {draft && (
          <aside className="w-[22rem] shrink-0 overflow-y-auto xl:w-[30rem]">
            <DraftEditor
              key={draft.id ?? 'new'}
              initial={draft}
              pub={current}
              projectId={project?.id ?? null}
              accounts={accounts}
              accLoading={accLoading}
              zernioOk={zernioOk}
              onReloadAccounts={() => loadAccounts(true)}
              onDirty={(v) => (dirtyRef.current = v)}
              onClose={() => void switchTo(null)}
              onSaved={(p) => {
                replace(p);
                dirtyRef.current = false;
                setDraft(toDraft(p));
              }}
              onDeleted={() => {
                dirtyRef.current = false;
                setDraft(null);
                void reload();
              }}
            />
          </aside>
        )}
      </div>
    </div>
  );
}

function DraftEditor({
  initial, pub, projectId, accounts, accLoading, zernioOk, onReloadAccounts, onSaved, onDeleted, onDirty, onClose,
}: {
  initial: Draft;
  pub?: Publication;
  projectId: string | null;
  accounts: Account[];
  accLoading: boolean;
  zernioOk: boolean;
  onReloadAccounts: () => void;
  onSaved: (p: Publication) => void;
  onDeleted: () => void;
  onDirty: (dirty: boolean) => void;
  onClose: () => void;
}) {
  const toast = useApp((s) => s.toast);
  const settings = useApp((s) => s.settings);
  const [d, setD] = useState(initial);
  useEffect(() => {
    onDirty(JSON.stringify(d) !== JSON.stringify(initial));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, initial]);
  const [busy, setBusy] = useState<string | null>(null);
  const [pick, setPick] = useState(false);
  const { assets: videos } = useAssets(projectId, 'video');
  const { assets: images } = useAssets(projectId, 'image');
  const media = useMemo(() => [...videos, ...images], [videos, images]);
  const locked = !!pub?.remotePostId;
  const tags = parseHashtags(d.hashtags);
  const caption = [d.content.trim(), tags.map((t) => `#${t}`).join(' ')].filter(Boolean).join('\n\n');

  const save = async (): Promise<Publication | null> => {
    setBusy('save');
    try {
      const p = await api<Publication>('publications.saveDraft', {
        id: d.id,
        projectId,
        assetIds: d.assetIds,
        title: d.title,
        content: d.content,
        hashtags: tags,
        targets: d.targets,
        scheduledFor: d.publishNow ? null : localToIso(d.scheduledFor),
        publishNow: d.publishNow,
      });
      onSaved(p);
      return p;
    } catch (err) {
      reportError(err);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const submit = async () => {
    const p = await save();
    if (!p) return;
    const when = p.publishNow ? 'AGORA' : `em ${formatDate(p.scheduledFor)}`;
    const ok = await confirmDialog({
      title: 'Confirmar envio para publicação',
      message: `O post será enviado à Zernio para publicação ${when} nas contas:\n${p.targets.map((t) => `• ${t.accountLabel ?? t.accountId} (${t.platform})`).join('\n')}\n\nArquivos: ${p.assetIds.length}. Esta ação publica em contas reais.`,
      confirmLabel: p.publishNow ? 'Publicar agora' : 'Agendar',
      typeToConfirm: settings?.confirmPublishing === false ? undefined : 'PUBLICAR',
    });
    if (!ok) return;
    setBusy('submit');
    try {
      const r = await api<Publication>('publications.submit', { id: p.id, confirm: true });
      onSaved(r);
      toast({ kind: r.status === 'failed' ? 'error' : 'success', title: `Status: ${STATUS[r.status].label}`, detail: r.lastError ?? undefined });
    } catch (err) {
      reportError(err, 'Falha ao enviar');
    } finally {
      setBusy(null);
    }
  };
  const refresh = async () => {
    if (!d.id) return;
    setBusy('refresh');
    try {
      onSaved(await api<Publication>('publications.refresh', { id: d.id }));
    } catch (err) {
      reportError(err);
    } finally {
      setBusy(null);
    }
  };
  const cancelRemote = async () => {
    if (!d.id) return;
    if (!(await confirmDialog({ title: 'Cancelar na Zernio', message: 'Remove o post agendado da Zernio. Posts já publicados podem não ser removidos das redes.', danger: true, confirmLabel: 'Cancelar post' }))) return;
    try {
      onSaved(await api<Publication>('publications.cancel', { id: d.id, confirm: true }));
    } catch (err) {
      reportError(err);
    }
  };
  const removeLocal = async () => {
    if (!d.id) return onDeleted();
    if (!(await confirmDialog({ title: 'Excluir registro', message: 'Excluir esta publicação do HISTORIEI? Não afeta o que já está na Zernio.', danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('publications.delete', { id: d.id });
      onDeleted();
    } catch (err) {
      reportError(err);
    }
  };

  const toggleTarget = (a: Account) => {
    const on = d.targets.some((t) => t.accountId === a.id);
    setD({ ...d, targets: on ? d.targets.filter((t) => t.accountId !== a.id) : [...d.targets, { platform: a.platform, accountId: a.id, accountLabel: `@${a.username || a.displayName}` }] });
  };

  return (
    <Card
      title={d.id ? 'Publicação' : 'Nova publicação'}
      actions={
        <>
          {pub && <Badge tone={STATUS[pub.status].tone}>{STATUS[pub.status].label}</Badge>}
          <Button size="sm" variant="ghost" onClick={onClose} aria-label="Fechar rascunho" title="Fechar" icon={<X className="h-4 w-4" />} />
        </>
      }
    >
      {locked && (
        <p className="mb-3 flex gap-2 rounded-lg bg-blue/10 p-2.5 text-xs text-muted">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-blue" /> Enviada à Zernio (id {pub?.remotePostId}). Use “Atualizar status” para acompanhar. Edição bloqueada para evitar duplicidade.
        </p>
      )}
      {pub?.lastError && (
        <p className="mb-3 flex gap-2 rounded-lg bg-err/10 p-2.5 text-xs text-err">
          <AlertTriangle className="h-4 w-4 shrink-0" /> {pub.lastError}
        </p>
      )}
      <fieldset disabled={locked} className="space-y-3">
        <Field label="Título interno / do vídeo">
          <Input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
        </Field>
        <Field label={`Legenda (${caption.length}/2200)`} hint={caption.length > 2200 ? 'Acima do limite comum do TikTok.' : undefined}>
          <Textarea value={d.content} onChange={(e) => setD({ ...d, content: e.target.value })} rows={6} />
        </Field>
        <Field label="Hashtags">
          <Input value={d.hashtags} onChange={(e) => setD({ ...d, hashtags: e.target.value })} placeholder="#historia #curiosidades" />
        </Field>
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted">
            Mídia ({d.assetIds.length})
            <Button size="sm" variant="ghost" onClick={() => setPick(true)}>
              Escolher
            </Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {d.assetIds.map((id) => {
              const a = media.find((x) => x.id === id);
              return a ? (
                <div key={id} className="h-20 w-14 overflow-hidden rounded-md border border-line" title={a.title}>
                  <MediaThumb asset={a} />
                </div>
              ) : null;
            })}
            {!d.assetIds.length && <p className="text-xs text-faint">Escolha o vídeo renderizado (ou imagens).</p>}
          </div>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted">
            <span className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" /> Contas (da sua Zernio)
            </span>
            <Button size="sm" variant="ghost" onClick={onReloadAccounts} disabled={!zernioOk} icon={<RefreshCw className={cx('h-3.5 w-3.5', accLoading && 'animate-spin')} />}>
              Atualizar
            </Button>
          </div>
          {!zernioOk ? (
            <p className="text-xs text-muted">Configure a chave da Zernio em Configurações → Provedores.</p>
          ) : accounts.length === 0 ? (
            <p className="text-xs text-muted">{accLoading ? 'Carregando…' : 'Nenhuma conta conectada na Zernio.'}</p>
          ) : (
            <div className="space-y-1">
              {accounts.map((a) => (
                <label key={a.id} className={cx('flex items-center gap-2 rounded-md px-2 py-1 text-sm', !a.active && 'opacity-50')}>
                  <input type="checkbox" checked={d.targets.some((t) => t.accountId === a.id)} onChange={() => toggleTarget(a)} disabled={!a.active} />
                  <Badge>{a.platform}</Badge> @{a.username || a.displayName}
                  {!a.active && <span className="text-xs text-warn">(inativa)</span>}
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-2 rounded-lg border border-line p-3">
          <Toggle checked={d.publishNow} onChange={(v) => setD({ ...d, publishNow: v })} label="Publicar imediatamente ao enviar" />
          {!d.publishNow && (
            <Field label="Agendar para (horário local)" hint="Bons horários no Brasil: 12–13h ou 19–21h.">
              <Input type="datetime-local" value={d.scheduledFor} onChange={(e) => setD({ ...d, scheduledFor: e.target.value })} />
            </Field>
          )}
        </div>
      </fieldset>
      <div className="mt-4 flex flex-wrap gap-2">
        {!locked && (
          <>
            <Button onClick={save} loading={busy === 'save'} icon={<Save className="h-4 w-4" />}>
              Salvar rascunho
            </Button>
            <Button
              variant="primary"
              onClick={submit}
              loading={busy === 'submit'}
              disabled={!zernioOk || !d.targets.length || !d.assetIds.length || (!d.publishNow && !d.scheduledFor)}
              icon={<Send className="h-4 w-4" />}
            >
              {d.publishNow ? 'Publicar…' : 'Agendar…'}
            </Button>
          </>
        )}
        {locked && (
          <>
            <Button onClick={refresh} loading={busy === 'refresh'} icon={<RefreshCw className="h-4 w-4" />}>
              Atualizar status
            </Button>
            {pub?.status !== 'cancelled' && (
              <Button variant="danger" onClick={cancelRemote} icon={<Ban className="h-4 w-4" />}>
                Cancelar na Zernio
              </Button>
            )}
          </>
        )}
        <Button variant="ghost" className="ml-auto" onClick={removeLocal} icon={<Trash2 className="h-4 w-4" />}>
          {d.id ? 'Excluir' : 'Descartar'}
        </Button>
      </div>
      {!locked && (
        <details className="mt-4 rounded-lg border border-line p-3">
          <summary className="cursor-pointer text-sm font-medium">Escrever legenda com IA</summary>
          <div className="mt-3">
            <AssistPanel
              compact
              projectId={projectId}
              tasks={['caption_post', 'hook_loop', 'free']}
              getInput={() => [d.title && `Título: ${d.title}`, d.content && `Rascunho: ${d.content}`].filter(Boolean).join('\n')}
              contextRefs={projectId ? [{ type: 'project', id: projectId }] : []}
              onReplace={(t) => setD({ ...d, content: t })}
              onAppend={(t) => setD({ ...d, content: d.content ? `${d.content}\n\n${t}` : t })}
            />
          </div>
        </details>
      )}
      {pick && <AssetPicker assets={media} selected={d.assetIds} max={10} title="Escolher mídia da publicação" onClose={() => setPick(false)} onConfirm={(ids) => { setD({ ...d, assetIds: ids }); setPick(false); }} />}
    </Card>
  );
}

function Calendar({ pubs, onOpen }: { pubs: Publication[]; onOpen: (p: Publication) => void }) {
  const [offset, setOffset] = useState(0);
  const base = new Date();
  base.setDate(1);
  base.setMonth(base.getMonth() + offset);
  const year = base.getFullYear();
  const month = base.getMonth();
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells: Array<number | null> = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const byDay = new Map<number, Publication[]>();
  for (const p of pubs) {
    if (!p.scheduledFor) continue;
    const d = new Date(p.scheduledFor);
    if (d.getFullYear() === year && d.getMonth() === month) byDay.set(d.getDate(), [...(byDay.get(d.getDate()) ?? []), p]);
  }
  const today = new Date();
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Button size="sm" onClick={() => setOffset(offset - 1)} aria-label="Mês anterior">
          ‹
        </Button>
        <span className="w-40 text-center text-sm font-medium capitalize">{base.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}</span>
        <Button size="sm" onClick={() => setOffset(offset + 1)} aria-label="Próximo mês">
          ›
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOffset(0)}>
          Hoje
        </Button>
      </div>
      <div className="grid min-w-0 grid-cols-[repeat(7,minmax(0,1fr))] gap-1 text-xs">
        {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
          <div key={d} className="px-1 py-1 text-center text-muted">
            {d}
          </div>
        ))}
        {cells.map((d, i) => (
          <div key={i} className={cx('min-h-24 rounded-lg border p-1', d ? 'border-line bg-panel' : 'border-transparent', !!d && today.getFullYear() === year && today.getMonth() === month && today.getDate() === d && 'border-accent')}>
            {d && <div className="mb-1 text-right text-faint">{d}</div>}
            {d &&
              (byDay.get(d) ?? []).map((p) => (
                <button key={p.id} type="button" onClick={() => onOpen(p)} className="mb-0.5 block w-full truncate rounded bg-accent-soft px-1 py-0.5 text-left text-[11px] text-accent" title={p.title}>
                  {new Date(p.scheduledFor!).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} {p.title || p.content.slice(0, 30)}
                </button>
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}
