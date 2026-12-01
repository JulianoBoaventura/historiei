import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Captions, Plus, Save, Trash2, Scissors, Merge, FileUp, Clock } from 'lucide-react';
import type { Asset } from '@shared/types';
import { msToSrtTime, parseSrt, type Cue } from '@shared/subtitle-format';
import { api, mediaUrl } from '../lib/api';
import { useApp, reportError } from '../store/app';
import { Badge, Button, Card, Empty, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, cx } from '../components/ui';
import { ProjectGate, useAssets } from '../components/common';
import { confirmDialog } from '../components/dialogs';
import { useStyles } from '../lib/hooks';
import { CaptionPreview } from '../components/TextStyleEditor';
import { useCurrentProject } from '../store/app';

interface SubtitleDoc {
  cues: Cue[];
  words: Array<{ text: string; start: number; end: number }>;
  language: string | null;
  source: string;
}

const parseTime = (s: string): number | null => {
  const m = s.trim().match(/^(?:(\d+):)?(\d+):(\d+)(?:[.,](\d{1,3}))?$/) ?? s.trim().match(/^(\d+)(?:[.,](\d{1,3}))?$/);
  if (!m) return null;
  if (m.length === 3) return Number(m[1]) * 1000 + Number((m[2] ?? '0').padEnd(3, '0'));
  return (Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000 + Number((m[4] ?? '0').padEnd(3, '0'));
};

export function SubtitlesPage() {
  return <ProjectGate>{(projectId) => <SubtitlesWorkspace key={projectId} projectId={projectId} />}</ProjectGate>;
}

function SubtitlesWorkspace({ projectId }: { projectId: string }) {
  const [params, setParams] = useSearchParams();
  const toast = useApp((s) => s.toast);
  const project = useCurrentProject();
  const { data: styles } = useStyles();
  const { assets: subs, loading, reload } = useAssets(projectId, 'subtitle');
  const { assets: audios } = useAssets(projectId, 'audio');
  const fromUrl = params.get('id');
  const selectedId = subs.some((s) => s.id === fromUrl) ? fromUrl : (subs[0]?.id ?? null);
  const selected = subs.find((s) => s.id === selectedId) ?? null;
  const [doc, setDoc] = useState<SubtitleDoc | null>(null);
  const [cues, setCues] = useState<Cue[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [audioId, setAudioId] = useState('');
  const [time, setTime] = useState(0);
  const [importOpen, setImportOpen] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (!selectedId) return;
    setDoc(null);
    api<SubtitleDoc>('subtitles.get', { assetId: selectedId })
      .then((d) => {
        setDoc(d);
        setCues(d.cues);
        setDirty(false);
      })
      .catch(reportError);
  }, [selectedId]);

  useEffect(() => {
    if (!selected || audioId) return;
    const guess = audios.find((a) => selected.title.includes(a.title)) ?? audios[0];
    if (guess) setAudioId(guess.id);
  }, [selected, audios, audioId]);

  const edit = (i: number, patch: Partial<Cue>) => {
    setCues((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
    setDirty(true);
  };
  /** Troca de legenda sem perder edições: pergunta antes de descartar. */
  const choose = async (id: string) => {
    if (id === selectedId) return;
    if (dirty) {
      const ok = await confirmDialog({ title: 'Alterações não salvas', message: 'Esta legenda tem alterações não salvas. Descartar e abrir a outra?', confirmLabel: 'Descartar', danger: true });
      if (!ok) return;
    }
    setParams({ id });
  };
  const save = async (): Promise<boolean> => {
    if (!selectedId) return false;
    const bad = cues.findIndex((c) => c.end <= c.start);
    if (bad >= 0) {
      toast({ kind: 'error', title: `Legenda ${bad + 1}: o fim precisa ser depois do início` });
      return false;
    }
    setSaving(true);
    try {
      const sorted = [...cues].sort((a, b) => a.start - b.start);
      await api('subtitles.save', { assetId: selectedId, cues: sorted });
      setCues(sorted);
      setDirty(false);
      toast({ kind: 'success', title: 'Legendas salvas', detail: 'A versão anterior ficou no histórico.' });
      return true;
    } catch (err) {
      reportError(err);
      return false;
    } finally {
      setSaving(false);
    }
  };
  const split = (i: number) => {
    const c = cues[i]!;
    const words = c.text.split(/\s+/);
    if (words.length < 2) return;
    const half = Math.ceil(words.length / 2);
    const mid = Math.round(c.start + (c.end - c.start) * (half / words.length));
    setCues([...cues.slice(0, i), { start: c.start, end: mid, text: words.slice(0, half).join(' ') }, { start: mid, end: c.end, text: words.slice(half).join(' ') }, ...cues.slice(i + 1)]);
    setDirty(true);
  };
  const merge = (i: number) => {
    const a = cues[i]!;
    const b = cues[i + 1];
    if (!b) return;
    setCues([...cues.slice(0, i), { start: a.start, end: b.end, text: `${a.text} ${b.text}` }, ...cues.slice(i + 2)]);
    setDirty(true);
  };
  const add = () => {
    const last = cues[cues.length - 1];
    const start = audioRef.current && audioId ? Math.round(audioRef.current.currentTime * 1000) : (last?.end ?? 0);
    setCues([...cues, { start, end: start + 1500, text: 'Nova legenda' }].sort((x, y) => x.start - y.start));
    setDirty(true);
  };
  const shiftAll = (ms: number) => {
    setCues(cues.map((c) => ({ ...c, start: Math.max(0, c.start + ms), end: Math.max(1, c.end + ms) })));
    setDirty(true);
  };
  const exportAs = async (format: 'srt' | 'vtt' | 'txt') => {
    if (!selectedId) return;
    if (dirty && !(await save())) return;
    try {
      const r = await api<{ saved: string | null }>('subtitles.export', { assetId: selectedId, format });
      if (r.saved) toast({ kind: 'success', title: 'Legenda exportada', detail: r.saved });
    } catch (err) {
      reportError(err);
    }
  };
  const createNew = async (title: string, newCues: Cue[]) => {
    try {
      const a = await api<Asset>('subtitles.create', { projectId, title, cues: newCues });
      await reload();
      setParams({ id: a.id });
      setImportOpen(false);
    } catch (err) {
      reportError(err);
    }
  };
  const remove = async () => {
    if (!selected) return;
    if (!(await confirmDialog({ title: 'Excluir legenda', message: `Excluir "${selected.title}"?`, danger: true, confirmLabel: 'Excluir' }))) return;
    try {
      await api('assets.delete', { id: selected.id });
      setParams({});
      await reload();
    } catch (err) {
      reportError(err);
    }
  };

  const activeIdx = useMemo(() => cues.findIndex((c) => time >= c.start && time < c.end), [cues, time]);
  const projectStyle = styles.find((s) => s.id === project?.styleId) ?? styles[0];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        icon={<Captions className="h-5 w-5" />}
        title="Legendas"
        subtitle="Sincronizadas pela narração (ElevenLabs) ou pela transcrição; edite, ajuste tempos e exporte"
        actions={
          <>
            <Button onClick={() => setImportOpen(true)} icon={<FileUp className="h-4 w-4" />}>
              Nova / colar SRT
            </Button>
          </>
        }
      />
      {loading ? (
        <Spinner />
      ) : subs.length === 0 ? (
        <Empty icon={<Captions className="h-8 w-8" />} title="Nenhuma legenda no projeto" action={<Button onClick={() => setImportOpen(true)}>Criar ou colar SRT</Button>}>
          Gere uma narração com ElevenLabs (legendas automáticas) ou transcreva um áudio em Áudio → Transcrição.
        </Empty>
      ) : (
        <div className="flex min-h-0 flex-1 gap-4">
          <nav className="w-44 shrink-0 space-y-1 overflow-y-auto xl:w-56" aria-label="Legendas">
            {subs.map((s) => (
              <button key={s.id} type="button" onClick={() => void choose(s.id)} className={cx('w-full rounded-lg px-3 py-2 text-left text-sm', s.id === selectedId ? 'bg-elev' : 'text-muted hover:bg-panel-2 hover:text-fg')}>
                <div className="truncate">{s.title}</div>
              </button>
            ))}
          </nav>
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            {!doc ? (
              <Spinner />
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge>{cues.length} legendas</Badge>
                  {doc.words.length > 0 && <Badge tone="ok">{doc.words.length} palavras com tempo</Badge>}
                  {doc.language && <Badge>{doc.language}</Badge>}
                  <Badge tone="blue">origem: {doc.source}</Badge>
                  <div className="ml-auto flex flex-wrap gap-1.5">
                    <Button size="sm" onClick={() => shiftAll(-100)} icon={<Clock className="h-3.5 w-3.5" />}>
                      −100 ms
                    </Button>
                    <Button size="sm" onClick={() => shiftAll(100)} icon={<Clock className="h-3.5 w-3.5" />}>
                      +100 ms
                    </Button>
                    <Button size="sm" onClick={add} icon={<Plus className="h-3.5 w-3.5" />}>
                      Adicionar
                    </Button>
                    <Select aria-label="Exportar" value="" onChange={(e) => e.target.value && exportAs(e.target.value as 'srt')} className="h-7 w-28 text-xs">
                      <option value="">Exportar…</option>
                      <option value="srt">SRT</option>
                      <option value="vtt">VTT</option>
                      <option value="txt">Texto</option>
                    </Select>
                    <Button size="sm" variant="primary" loading={saving} disabled={!dirty} onClick={save} icon={<Save className="h-3.5 w-3.5" />}>
                      Salvar
                    </Button>
                    <Button size="sm" variant="danger" aria-label="Excluir legenda" onClick={remove} icon={<Trash2 className="h-3.5 w-3.5" />} />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Select aria-label="Áudio de referência" value={audioId} onChange={(e) => setAudioId(e.target.value)} className="w-56 shrink-0">
                    <option value="">Sem áudio de referência</option>
                    {audios.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))}
                  </Select>
                   {audioId && <audio ref={audioRef} controls src={mediaUrl(audioId)} className="h-9 min-w-60 flex-1" onTimeUpdate={(e) => setTime(e.currentTarget.currentTime * 1000)} />}
                </div>
                <div className="flex min-h-0 flex-1 gap-4">
                  <div className="min-h-0 min-w-0 flex-1 overflow-auto rounded-xl border border-line">
                    <table className="w-full min-w-[36rem] text-sm">
                      <thead className="sticky top-0 bg-panel text-xs text-muted">
                        <tr>
                          <th className="w-10 px-2 py-2 text-left">#</th>
                          <th className="w-28 px-2 py-2 text-left">Início</th>
                          <th className="w-28 px-2 py-2 text-left">Fim</th>
                          <th className="px-2 py-2 text-left">Texto (use *palavra* para destacar)</th>
                          <th className="w-24" />
                        </tr>
                      </thead>
                      <tbody>
                        {cues.map((c, i) => (
                          <tr key={i} className={cx('border-t border-line', i === activeIdx && 'bg-accent-soft')}>
                            <td className="px-2 py-1 font-mono text-xs text-faint">
                              <button type="button" onClick={() => audioRef.current && (audioRef.current.currentTime = c.start / 1000)} title="Ir para este ponto">
                                {i + 1}
                              </button>
                            </td>
                            <td className="px-1 py-1">
                              <TimeInput value={c.start} onChange={(v) => edit(i, { start: v })} />
                            </td>
                            <td className="px-1 py-1">
                              <TimeInput value={c.end} onChange={(v) => edit(i, { end: v })} invalid={c.end <= c.start} />
                            </td>
                            <td className="px-1 py-1">
                              <Input aria-label={`Texto da legenda ${i + 1}`} value={c.text} onChange={(e) => edit(i, { text: e.target.value })} className="h-8 min-w-40" />
                            </td>
                            <td className="px-1 py-1">
                              <div className="flex justify-end gap-0.5">
                                <Button size="icon" variant="ghost" aria-label="Dividir" title="Dividir" onClick={() => split(i)}>
                                  <Scissors className="h-3.5 w-3.5" />
                                </Button>
                                <Button size="icon" variant="ghost" aria-label="Juntar com a próxima" title="Juntar com a próxima" onClick={() => merge(i)} disabled={i === cues.length - 1}>
                                  <Merge className="h-3.5 w-3.5" />
                                </Button>
                                <Button size="icon" variant="ghost" aria-label="Remover" title="Remover" onClick={() => { setCues(cues.filter((_, j) => j !== i)); setDirty(true); }}>
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {projectStyle && (
                    <Card title="Prévia" className="hidden w-56 shrink-0 self-start xl:block">
                      <CaptionPreview style={projectStyle.data.textStyle} text={cues[activeIdx >= 0 ? activeIdx : 0]?.text ?? ''} />
                      <p className="mt-2 text-[11px] text-faint">Estilo: {projectStyle.name}. Ajuste em Estilos ou no Editor.</p>
                    </Card>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} onCreate={createNew} />
    </div>
  );
}

function TimeInput({ value, onChange, invalid }: { value: number; onChange: (v: number) => void; invalid?: boolean }) {
  const [text, setText] = useState(msToSrtTime(value).replace(/^00:/, ''));
  useEffect(() => setText(msToSrtTime(value).replace(/^00:/, '')), [value]);
  return (
    <Input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const v = parseTime(text);
        if (v == null) setText(msToSrtTime(value).replace(/^00:/, ''));
        else onChange(v);
      }}
      inputMode="decimal"
      className={cx('h-8 min-w-24 font-mono text-xs', invalid && 'border-err')}
      aria-label="Tempo"
    />
  );
}

function ImportModal({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (title: string, cues: Cue[]) => void }) {
  const [title, setTitle] = useState('Legendas');
  const [srt, setSrt] = useState('');
  const parsed = useMemo(() => (srt.trim() ? parseSrt(srt) : []), [srt]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova legenda"
      width="max-w-2xl"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!title.trim() || (srt.trim() !== '' && parsed.length === 0)} onClick={() => onCreate(title.trim(), parsed)}>
            {parsed.length ? `Criar com ${parsed.length} legendas` : 'Criar vazia'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Título">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="Conteúdo SRT (opcional)" hint={srt.trim() && !parsed.length ? 'Nenhuma legenda reconhecida neste texto.' : 'Cole o conteúdo de um arquivo .srt.'}>
          <Textarea value={srt} onChange={(e) => setSrt(e.target.value)} rows={12} className="font-mono text-xs" placeholder={'1\n00:00:00,000 --> 00:00:01,200\nEm 1947…'} />
        </Field>
      </div>
    </Modal>
  );
}
