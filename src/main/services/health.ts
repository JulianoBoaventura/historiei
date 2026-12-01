import { app } from 'electron';
import { statfsSync } from 'node:fs';
import type { HealthCheck, HealthReport } from '@shared/types';
import { PROVIDERS } from '@shared/providers';
import { get, getDb, currentSchemaVersion, LATEST_SCHEMA_VERSION } from '../db/database';
import { getPaths } from '../core/paths';
import { activeJobCount } from '../core/jobs';
import { log } from '../core/logger';
import { detectHwEncoders, ffmpegVersion, ffmpegHint, HW_ENCODERS } from './ffmpeg';
import { ytDlpHint, ytDlpVersion } from './ytdlp';
import { hasCredential } from './credentials';
import { listBackups } from './backup';
import { recentErrors } from './logs';
import { getUpdateState } from './updater';
import { getSettings } from './settings';
import { testProvider } from './providers';

export async function healthReport(testConnections: boolean): Promise<HealthReport> {
  const checks: HealthCheck[] = [];
  const paths = getPaths();

  // Banco
  try {
    const ic = get<{ quick_check: string }>('PRAGMA quick_check');
    const v = currentSchemaVersion(getDb());
    checks.push({
      id: 'db',
      label: 'Banco de dados',
      state: ic?.quick_check === 'ok' && v === LATEST_SCHEMA_VERSION ? 'ok' : 'error',
      detail: `Integridade: ${ic?.quick_check ?? '?'} · esquema v${v}/${LATEST_SCHEMA_VERSION}`,
      recommendation: ic?.quick_check === 'ok' ? undefined : 'Restaure o backup mais recente em Backup e restauração.',
    });
  } catch (err) {
    checks.push({ id: 'db', label: 'Banco de dados', state: 'error', detail: (err as Error).message });
  }

  // FFmpeg
  for (const bin of ['ffmpeg', 'ffprobe'] as const) {
    try {
      checks.push({ id: bin, label: bin === 'ffmpeg' ? 'FFmpeg' : 'FFprobe', state: 'ok', detail: await ffmpegVersion(bin) });
    } catch {
      checks.push({ id: bin, label: bin === 'ffmpeg' ? 'FFmpeg' : 'FFprobe', state: 'error', detail: 'Não encontrado.', recommendation: ffmpegHint() });
    }
  }

  // yt-dlp (opcional: só para baixar vídeos de referência por link)
  try {
    checks.push({ id: 'ytdlp', label: 'yt-dlp (vídeos de referência)', state: 'ok', detail: await ytDlpVersion() });
  } catch {
    checks.push({ id: 'ytdlp', label: 'yt-dlp (vídeos de referência)', state: 'warn', detail: 'Não encontrado (opcional).', recommendation: ytDlpHint() });
  }

  // Aceleração de vídeo (GPU)
  try {
    const hw = await detectHwEncoders(true);
    checks.push(
      hw.length
        ? { id: 'gpu', label: 'Aceleração de vídeo', state: 'ok', detail: `Encoder por GPU disponível: ${hw.map((h) => HW_ENCODERS.find((e) => e.id === h)?.label ?? h).join(', ')}.` }
        : {
            id: 'gpu',
            label: 'Aceleração de vídeo',
            state: 'warn',
            detail: 'Nenhum encoder por GPU funcionou; o render usa só a CPU.',
            recommendation: 'Atualize o driver da placa de vídeo (NVIDIA, Intel ou AMD) e use um FFmpeg completo (ex.: build "full" do gyan.dev). Em Configurações → Mídia dá para acelerar a CPU com a velocidade "rápida".',
          },
    );
  } catch {
    /* sem FFmpeg: já reportado acima */
  }

  // Armazenamento
  try {
    const st = statfsSync(paths.root);
    const freeGb = (Number(st.bavail) * Number(st.bsize)) / 1024 ** 3;
    checks.push({
      id: 'disk',
      label: 'Espaço em disco',
      state: freeGb < 2 ? 'error' : freeGb < 10 ? 'warn' : 'ok',
      detail: `${freeGb.toFixed(1)} GB livres na unidade de dados`,
      recommendation: freeGb < 10 ? 'Libere espaço: renderizações e backups com mídia ocupam bastante.' : undefined,
    });
  } catch {
    checks.push({ id: 'disk', label: 'Espaço em disco', state: 'unknown', detail: 'Não foi possível consultar.' });
  }

  // Tarefas
  const jobs = activeJobCount();
  checks.push({ id: 'jobs', label: 'Fila de tarefas', state: 'ok', detail: `${jobs.running} em execução · ${jobs.queued} na fila · limite ${getSettings().maxConcurrentJobs}` });

  // Provedores
  for (const p of PROVIDERS) {
    if (!hasCredential(p.id)) {
      checks.push({ id: `provider:${p.id}`, label: p.label, state: 'not_configured', detail: 'Credencial não cadastrada.', recommendation: 'Configure em Configurações → Provedores.' });
      continue;
    }
    if (testConnections) {
      const r = await testProvider(p.id);
      checks.push({ id: `provider:${p.id}`, label: p.label, state: r.ok ? 'ok' : 'error', detail: r.message });
    } else {
      const last = get<{ last_test_ok: number | null; last_test_at: string | null; last_test_message: string | null }>(
        'SELECT last_test_ok, last_test_at, last_test_message FROM provider_state WHERE provider_id = ?',
        p.id,
      );
      checks.push({
        id: `provider:${p.id}`,
        label: p.label,
        state: last?.last_test_ok == null ? 'unknown' : last.last_test_ok ? 'ok' : 'error',
        detail: last?.last_test_at ? `Último teste (${new Date(last.last_test_at).toLocaleString('pt-BR')}): ${last.last_test_message}` : 'Configurado; ainda não testado.',
      });
    }
  }

  // Backup
  const lastBackup = listBackups()[0];
  const bs = getSettings().backup;
  const stale = !lastBackup || Date.now() - Date.parse(lastBackup.createdAt) > Math.max(bs.intervalHours * 2, 48) * 3600_000;
  checks.push({
    id: 'backup',
    label: 'Backup',
    state: !bs.autoEnabled ? 'warn' : stale ? 'warn' : 'ok',
    detail: `${bs.autoEnabled ? `Automático a cada ${bs.intervalHours} h` : 'Automático desativado'} · último: ${lastBackup ? new Date(lastBackup.createdAt).toLocaleString('pt-BR') : 'nenhum'}`,
    recommendation: stale ? 'Crie um backup agora em Backup e restauração.' : undefined,
  });

  // Atualizador
  const up = getUpdateState();
  checks.push({ id: 'updater', label: 'Atualizador', state: up.status === 'error' ? 'error' : up.status === 'disabled' ? 'warn' : 'ok', detail: up.message || up.status });

  // Erros recentes
  const errors = recentErrors(5);
  checks.push({
    id: 'errors',
    label: 'Erros recentes',
    state: errors.length ? 'warn' : 'ok',
    detail: errors.length ? errors.map((e) => `${new Date(e.ts).toLocaleString('pt-BR')} — ${e.message}`).join('\n') : 'Nenhum erro registrado.',
  });

  if (testConnections) log({ category: 'system', action: 'health.test', source: 'user', status: 'ok', message: 'Diagnóstico com testes de conexão executado.' });

  return {
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron ?? '',
    nodeVersion: process.versions.node,
    platform: `${process.platform} ${process.arch}`,
    dataDir: paths.root,
    generatedAt: new Date().toISOString(),
    checks,
  };
}
