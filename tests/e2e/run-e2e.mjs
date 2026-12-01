/**
 * Teste ponta a ponta (smoke) do HISTORIEI com Playwright + Electron.
 *
 * - Usa uma pasta de dados temporária (HISTORIEI_DATA_DIR) — nunca toca nos dados reais.
 * - Não usa nenhuma chave de API: valida apenas fluxos locais e que funções sem
 *   provedor mostram "não configurado" (nada é simulado).
 * - Opcionalmente renderiza um vídeo real com FFmpeg se ele existir no PATH.
 *
 * Uso: npm run test:e2e   (requer `npm run build` antes; em Linux sem tela use xvfb-run)
 */
import { _electron as electron } from 'playwright';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dataDir = mkdtempSync(join(tmpdir(), 'historiei-e2e-'));
const shots = join(root, 'test-results', 'e2e');
mkdirSync(shots, { recursive: true });

let failures = 0;
const step = async (name, fn) => {
  const t0 = Date.now();
  try {
    await fn();
    console.log(`  ✓ ${name} (${Date.now() - t0} ms)`);
  } catch (err) {
    failures++;
    console.error(`  ✗ ${name}\n    ${err?.stack ?? err}`);
  }
};
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg);
};

const app = await electron.launch({
  args: [join(root, 'out', 'main', 'index.js'), '--no-sandbox'],
  env: { ...process.env, HISTORIEI_DATA_DIR: dataDir, HISTORIEI_E2E: '1', ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
});
const win = await app.firstWindow();
const errors = [];
win.on('pageerror', (e) => errors.push(String(e)));
win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

/** Chama o processo principal pela ponte segura exposta no preload (mesmo caminho da interface). */
const invoke = (channel, input = {}) =>
  win.evaluate(async ([c, i]) => {
    const r = await window.historiei.invoke(c, i);
    if (!r.ok) throw new Error(`${c}: ${r.error.code} ${r.error.message}`);
    return r.data;
  }, [channel, input]);

console.log(`HISTORIEI E2E — dados em ${dataDir}`);

await step('janela abre com segurança (sem Node no renderer)', async () => {
  await win.waitForLoadState('domcontentloaded');
  const hasRequire = await win.evaluate(() => typeof window.require !== 'undefined' || typeof window.process !== 'undefined');
  assert(!hasRequire, 'Node exposto ao renderer');
  const bridge = await win.evaluate(() => Object.keys(window.historiei ?? {}).sort().join(','));
  assert(bridge === 'invoke,on', `ponte inesperada: ${bridge}`);
});

await step('boas-vindas e criação do primeiro projeto', async () => {
  await win.getByText('Bem-vindo ao HISTORIEI').waitFor({ timeout: 20_000 });
  await win.screenshot({ path: join(shots, '01-boas-vindas.png') });
  await win.getByRole('button', { name: 'Continuar' }).click();
  await win.getByRole('button', { name: 'Continuar' }).click();
  await win.getByLabel('Nome do projeto').fill('Projeto E2E');
  await win.getByRole('button', { name: 'Criar e começar' }).click();
  await win.getByRole('heading', { name: 'Histórias e roteiros' }).waitFor();
});

await step('IPC recusa canal desconhecido e payload inválido', async () => {
  const r1 = await win.evaluate(() => window.historiei.invoke('fs.readFile', { path: '/etc/passwd' }));
  assert(!r1.ok, 'canal desconhecido aceito');
  const r2 = await win.evaluate(() => window.historiei.invoke('projects.create', { name: '' }));
  assert(!r2.ok && r2.error.code === 'VALIDATION', 'payload inválido aceito');
});

let projectId;
let storyId;
await step('história: criar, editar com salvamento automático e versionar', async () => {
  const projects = await invoke('projects.list', { includeArchived: false });
  projectId = projects[0].id;
  await win.getByRole('button', { name: 'Nova história' }).first().click();
  await win.getByLabel('Título').fill('O trem de 1947');
  await win.getByRole('button', { name: 'Criar', exact: true }).click();
  await win.getByRole('tab', { name: /Roteiro/ }).click();
  await win.getByRole('textbox', { name: 'Roteiro' }).fill('Em 1947 um trem sumiu.\nNinguém sabe como.\nOu sabe?');
  await win.getByText('Salvo').waitFor({ timeout: 10_000 });
  const stories = await invoke('stories.list', { projectId });
  storyId = stories[0].id;
  const got = await invoke('stories.get', { id: storyId });
  assert(got.story.script.includes('1947'), 'roteiro não persistiu');
  const versions = await invoke('versions.list', { entityType: 'story', entityId: storyId });
  assert(versions.length >= 1, 'sem versões');
  await win.screenshot({ path: join(shots, '02-historia.png') });
});

await step('cenas em lote e reordenação', async () => {
  const scenes = await invoke('scenes.bulkCreate', {
    storyId,
    scenes: [
      { title: 'Gancho', narration: 'Em 1947 um trem sumiu.', cameraFx: 'zoom_in' },
      { title: 'Contexto', narration: 'Ninguém sabe como.', cameraFx: 'pan_left' },
    ],
  });
  assert(scenes.length === 2, 'cenas não criadas');
  const re = await invoke('scenes.reorder', { storyId, orderedIds: [scenes[1].id, scenes[0].id] });
  assert(re[0].title === 'Contexto', 'reordenação falhou');
});

await step('estilos: 12 de fábrica protegidos e duplicação editável', async () => {
  const styles = await invoke('styles.list');
  assert(styles.filter((s) => s.builtin).length >= 12, 'estilos de fábrica ausentes');
  const cartoon = styles.find((s) => s.id === 'style_cartoon');
  const r = await win.evaluate((id) => window.historiei.invoke('styles.delete', { id }), cartoon.id);
  assert(!r.ok, 'estilo de fábrica foi excluído');
  const copy = await invoke('styles.duplicate', { id: cartoon.id });
  assert(!copy.builtin, 'cópia não é editável');
  await win.getByRole('link', { name: /Estilos/ }).click();
  await win.getByText('Animação 3D').first().waitFor();
  await win.screenshot({ path: join(shots, '03-estilos.png') });
});

await step('integrações sem chave: nada é simulado', async () => {
  const providers = await invoke('credentials.status');
  assert(providers.every((p) => !p.configured), 'provedor configurado inesperadamente');
  const r = await win.evaluate(() => window.historiei.invoke('ai.models', { providerId: 'anthropic', refresh: true }));
  assert(!r.ok && r.error.code === 'NOT_CONFIGURED', `esperava NOT_CONFIGURED, veio ${JSON.stringify(r)}`);
  await win.getByRole('link', { name: /Imagens/ }).click();
  await win.getByText(/Nenhum provedor configurado/).waitFor();
});

await step('publicação exige confirmação explícita', async () => {
  const r = await win.evaluate(() => window.historiei.invoke('publications.submit', { id: 'pub_x', confirm: false }));
  assert(!r.ok && r.error.code === 'VALIDATION', 'envio sem confirmação aceito');
});

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

await step(hasFfmpeg ? 'render real com FFmpeg (imagens + áudio + legenda)' : 'render (pulado: FFmpeg ausente)', async () => {
  if (!hasFfmpeg) return;
  const media = join(dataDir, 'fixtures');
  mkdirSync(media, { recursive: true });
  const img1 = join(media, 'a.png');
  const img2 = join(media, 'b.png');
  const wav = join(media, 'n.wav');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=720x1280:d=1', '-frames:v', '1', img1]);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'mandelbrot=s=720x1280', '-frames:v', '1', img2]);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', wav]);
  // importa pelos serviços (o diálogo de arquivo não é automatizável): usa o caminho interno de teste
  const imported = await app.evaluate(async (_e, files) => globalThis.__historieiTest.importFiles(files.projectId, files.paths), { projectId, paths: [img1, img2, wav] });
  assert(imported.imported.length === 3, `importação: ${JSON.stringify(imported.skipped)}`);
  const imgs = imported.imported.filter((a) => a.kind === 'image').map((a) => a.id);
  const audio = imported.imported.find((a) => a.kind === 'audio');
  assert(audio.durationMs > 3000, 'duração do áudio não detectada');
  const sub = await invoke('subtitles.create', { projectId, title: 'Legenda E2E', cues: [{ start: 0, end: 1800, text: 'Em *1947* um trem sumiu' }, { start: 1800, end: 4000, text: 'Ninguém sabe como' }] });
  const comp = await invoke('compositions.autoAssemble', { projectId, title: 'E2E', presetId: 'tiktok', imageAssetIds: imgs, narrationAssetId: audio.id, subtitleAssetId: sub.id, styleId: 'style_doc_cinematico' });
  const job = await invoke('render.start', { compositionId: comp.id, presetId: 'tiktok', alsoMobileVersion: true, makeCover: true });
  let j = job;
  for (let i = 0; i < 240 && (j.status === 'queued' || j.status === 'running'); i++) {
    await new Promise((r) => setTimeout(r, 500));
    j = (await invoke('jobs.list', { activeOnly: false, limit: 20 })).find((x) => x.id === job.id);
  }
  assert(j.status === 'succeeded', `render terminou como ${j.status}: ${j.error}`);
  const out = (await invoke('assets.list', { projectId, kind: 'video' })).find((a) => a.id === j.result.assetId);
  assert(out && out.width === 1080 && out.height === 1920, `vídeo com dimensões erradas: ${out?.width}x${out?.height}`);
  assert(out.durationMs >= 3500 && out.durationMs <= 4600, `duração inesperada ${out.durationMs}`);
  assert(j.result.mobileAssetId && j.result.coverAssetId, 'versão celular ou capa ausente');
});

await step('backup cria e verifica', async () => {
  const b = await invoke('backup.create', { includeMedia: false });
  const v = await invoke('backup.verify', { file: b.manifestPath });
  assert(v.ok && v.compatible, `backup inválido: ${v.problems}`);
});

await step(hasFfmpeg ? 'vídeo de referência por link: baixa, mede e abre a tela' : 'vídeo de referência (pulado: FFmpeg ausente)', async () => {
  if (!hasFfmpeg) return;
  const media = join(dataDir, 'fixtures');
  mkdirSync(media, { recursive: true });
  const ref = join(media, 'ref.mp4');
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=white:s=360x640:d=2:r=25', '-f', 'lavfi', '-i', 'smptebars=s=360x640:d=2:r=25', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=4', '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', ref]);
  // servidor local: simula um link direto para .mp4 (sem internet)
  const server = createServer((req, res) => {
    const body = readFileSync(ref);
    res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': body.length });
    res.end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${server.address().port}/clipe.mp4`;
    const bad = await win.evaluate(() => window.historiei.invoke('references.addUrl', { projectId: 'x', url: 'isto não é link' }));
    assert(!bad.ok, 'link inválido aceito');
    const { reference, job } = await invoke('references.addUrl', { projectId, url });
    let j = job;
    for (let i = 0; i < 120 && ['queued', 'running'].includes(j.status); i++) {
      await win.waitForTimeout(250);
      j = (await invoke('jobs.list', { activeOnly: false, limit: 20 })).find((x) => x.id === job.id);
    }
    assert(j.status === 'succeeded', `medição falhou: ${j.error}`);
    const { reference: r, frames } = await invoke('references.get', { id: reference.id });
    assert(r.metrics.shotCount === 2 && r.metrics.aspectRatio === '9:16', `métricas: ${JSON.stringify(r.metrics).slice(0, 300)}`);
    assert(frames.length >= 2, 'sem quadros-chave');
    const st = await win.evaluate((id) => window.historiei.invoke('references.createStory', { id, providerId: 'anthropic', model: 'x', premise: 'y' }), reference.id);
    assert(!st.ok && /Analise/.test(st.error.message), 'história sem análise deveria ser recusada');
    await win.getByRole('link', { name: /Vídeos de referência/ }).click();
    await win.getByText('Métricas medidas (local, sem custo)').waitFor();
    await win.getByText('Planos (cortes)').waitFor();
    await win.screenshot({ path: join(shots, '05-referencias.png') });
  } finally {
    server.close();
  }
});

await step('biblioteca de skills: criar, evitar duplicata e abrir a tela', async () => {
  const sk = await invoke('skills.save', { category: 'animacao', name: 'Parallax em camadas', instructions: 'Mova o fundo mais devagar que o primeiro plano', tags: ['pan_left'] });
  const dup = await win.evaluate(() => window.historiei.invoke('skills.save', { category: 'animacao', name: 'parallax  em CAMADAS' }));
  assert(!dup.ok && dup.error.code === 'CONFLICT', 'skill duplicada aceita');
  const list = await invoke('skills.list', { category: 'animacao' });
  assert(list.some((x) => x.id === sk.id), 'skill não listada');
  const st = await win.evaluate(() => window.historiei.invoke('skills.createStory', { projectId: 'x', skillIds: [], providerId: 'anthropic', model: 'm' }));
  assert(!st.ok, 'história sem base aceita');
  await win.getByRole('link', { name: /Biblioteca de skills/ }).click();
  await win.getByText('Parallax em camadas').waitFor();
  await win.screenshot({ path: join(shots, '06-skills.png') });
});

await step('saúde e logs (sem segredos)', async () => {
  const h = await invoke('health.report', { testConnections: false });
  assert(h.checks.find((c) => c.id === 'db')?.state === 'ok', 'banco não está OK');
  const logs = await invoke('logs.query', { limit: 500, offset: 0 });
  assert(logs.total > 0, 'sem logs');
  await win.getByRole('link', { name: /Saúde/ }).click();
  await win.getByText('Verificações').waitFor();
  await win.screenshot({ path: join(shots, '04-saude.png') });
});

await step('todas as telas abrem sem erro', async () => {
  const routes = ['/', '/chat', '/stories', '/characters', '/characters?tab=world', '/styles', '/references', '/skills', '/images', '/audio', '/subtitles', '/editor', '/publish', '/library', '/library?tab=media', '/jobs', '/logs', '/health', '/settings?tab=providers', '/settings?tab=backup', '/help'];
  for (const r of routes) {
    await win.evaluate((h) => (window.location.hash = h), r);
    await win.waitForTimeout(600);
    const crashed = await win.evaluate(() => document.body.innerText.includes('Não foi possível iniciar a interface') || document.getElementById('root')?.childElementCount === 0);
    assert(!crashed, `tela ${r} não renderizou`);
    await win.screenshot({ path: join(shots, `tela-${r.replace(/[^a-z]+/gi, '_') || 'inicio'}.png`) });
  }
});

await step('sem erros no console do renderer', async () => {
  const relevant = errors.filter((e) => !/Autofill|DevTools/.test(e));
  assert(relevant.length === 0, relevant.join('\n'));
});

await app.close();
if (!process.env.HISTORIEI_E2E_KEEP) rmSync(dataDir, { recursive: true, force: true });
writeFileSync(join(shots, 'resultado.txt'), failures ? `FALHOU (${failures})` : 'OK');
console.log(failures ? `\n${failures} etapa(s) falharam.` : '\nTodas as etapas passaram.');
process.exit(failures ? 1 : 0);
