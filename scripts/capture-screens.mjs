/**
 * Captura de todas as telas do HISTORIEI com um projeto de exemplo (para documentação).
 * Usa uma pasta de dados temporária e nenhuma chave de API. As imagens e o áudio do
 * exemplo são padrões gerados pelo FFmpeg (não são gerações de IA).
 * Uso: npm run build && xvfb-run -a node scripts/capture-screens.mjs [pasta-de-saida]
 */
import { _electron as electron } from 'playwright';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] ?? join(root, 'docs', 'telas'));
mkdirSync(out, { recursive: true });
const dataDir = mkdtempSync(join(tmpdir(), 'historiei-telas-'));

const app = await electron.launch({
  args: [root, '--no-sandbox', '--force-device-scale-factor=2'],
  env: { ...process.env, HISTORIEI_DATA_DIR: dataDir, HISTORIEI_E2E: '1', ELECTRON_DISABLE_SECURITY_WARNINGS: '1' },
});
const win = await app.firstWindow();
const invoke = (channel, input = {}) =>
  win.evaluate(async ([c, i]) => {
    const r = await window.historiei.invoke(c, i);
    if (!r.ok) throw new Error(`${c}: ${r.error.code} ${r.error.message}`);
    return r.data;
  }, [channel, input]);
let n = 0;
const shot = async (name) => {
  await win.waitForTimeout(700);
  const file = join(out, `${String(++n).padStart(2, '0')}-${name}.png`);
  await win.screenshot({ path: file });
  console.log('  ', file);
};
const go = async (hash) => {
  await win.evaluate((h) => (window.location.hash = h), hash);
  await win.waitForTimeout(500);
};
const clickText = async (text, opts = {}) => win.getByText(text, opts).first().click();

// 1. Boas-vindas
await win.getByText('Bem-vindo ao HISTORIEI').waitFor({ timeout: 30_000 });
await shot('boas-vindas');
await win.getByRole('button', { name: 'Continuar' }).click();
await shot('boas-vindas-provedores');
await win.getByRole('button', { name: 'Continuar' }).click();
await win.getByLabel('Nome do projeto').fill('O Trem Fantasma de 1947');
await shot('boas-vindas-projeto');
await win.getByRole('button', { name: 'Criar e começar' }).click();
await win.getByRole('heading', { name: 'Histórias e roteiros' }).waitFor();

// Dados de exemplo
const projectId = (await invoke('projects.list', { includeArchived: false }))[0].id;
await invoke('projects.update', { id: projectId, patch: { description: 'Série de mistérios históricos em vídeos verticais de 60 a 75 segundos.', tags: ['mistério', 'história', 'shorts'], styleId: 'style_doc_cinematico' } });
const story = await invoke('stories.create', { projectId, title: 'O trem que sumiu em 1947' });
await invoke('stories.update', {
  id: story.id,
  patch: {
    logline: 'Em 1947, um trem com 112 passageiros entrou num túnel no interior de Minas e nunca saiu do outro lado.',
    synopsis: 'Uma reconstituição dos registros de jornal, dos depoimentos de quem esperava na estação e das teorias que surgiram nas décadas seguintes.',
    genre: 'Mistério histórico', tone: 'Sombrio e investigativo', audience: 'Jovens adultos', themes: 'Memória, desaparecimento, lenda urbana',
    structure: '1. Gancho: o trem entra no túnel\n2. A espera na estação\n3. As buscas\n4. As teorias\n5. Loop final: o apito que ainda se ouve',
    script: 'Em 1947, um trem entrou num túnel no interior de Minas.\nDo outro lado, a estação esperava 112 passageiros.\nO trem nunca chegou.\n\nAs buscas duraram meses. Nenhum vagão, nenhum trilho torto, nenhuma pista.\n\nMas até hoje, quem mora perto do túnel jura que, em noites de neblina, ainda ouve o apito.',
    status: 'draft',
  },
  versionNote: 'Primeira versão do roteiro',
});
await invoke('scenes.bulkCreate', {
  storyId: story.id,
  scenes: [
    { title: 'Gancho', narration: 'Em 1947, um trem entrou num túnel no interior de Minas.', cameraFx: 'zoom_in' },
    { title: 'A estação', narration: 'Do outro lado, a estação esperava 112 passageiros.', cameraFx: 'pan_left' },
    { title: 'O sumiço', narration: 'O trem nunca chegou.', cameraFx: 'zoom_out' },
    { title: 'As buscas', narration: 'As buscas duraram meses. Nenhuma pista.', cameraFx: 'pan_right' },
    { title: 'O apito', narration: 'Em noites de neblina, ainda se ouve o apito.', cameraFx: 'zoom_in' },
  ],
});
const c1 = await invoke('characters.create', { projectId, name: 'Maquinista Joaquim' });
await invoke('characters.update', { id: c1.id, patch: { role: 'Protagonista', description: 'Maquinista experiente, 52 anos, conhecia cada curva da linha.', appearance: 'Bigode grisalho, quepe e uniforme azul gasto.', personality: 'Calado, metódico, supersticioso.' } });
const c2 = await invoke('characters.create', { projectId, name: 'Dona Celeste' });
await invoke('characters.update', { id: c2.id, patch: { role: 'Testemunha', description: 'Chefe da estação de destino, esperou o trem a noite inteira.', appearance: 'Vestido escuro, lenço na cabeça, lampião na mão.' } });
const w1 = await invoke('world.create', { projectId, kind: 'location', title: 'Túnel da Serra' });
await invoke('world.update', { id: w1.id, patch: { content: 'Túnel de 1,2 km aberto em 1911. Fechado desde 1952.', canonical: true } });
const w2 = await invoke('world.create', { projectId, kind: 'timeline', title: 'Linha do tempo' });
await invoke('world.update', { id: w2.id, patch: { content: '14/06/1947 — o trem parte às 19h10.\n15/06/1947 — começam as buscas.\n1952 — o túnel é fechado.' } });

const fx = join(dataDir, 'exemplo');
mkdirSync(fx, { recursive: true });
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...a]);
const imgs = [];
const sources = ['gradients=s=720x1280:c0=0x101030:c1=0x6040a0:x0=0:y0=0:x1=720:y1=1280', 'gradients=s=720x1280:c0=0x201008:c1=0xc07030', 'mandelbrot=s=720x1280', 'gradients=s=720x1280:c0=0x002020:c1=0x40a0a0', 'cellauto=s=720x1280:rule=110'];
for (let i = 0; i < sources.length; i++) {
  const p = join(fx, `cena-${i + 1}.png`);
  ff('-f', 'lavfi', '-i', sources[i], '-frames:v', '1', p);
  imgs.push(p);
}
const wav = join(fx, 'narracao.wav');
ff('-f', 'lavfi', '-i', 'sine=frequency=220:duration=10', wav);
const imported = await app.evaluate(async (_e, a) => globalThis.__historieiTest.importFiles(a.projectId, a.paths), { projectId, paths: [...imgs, wav] });
const imgIds = imported.imported.filter((a) => a.kind === 'image').map((a) => a.id);
const audio = imported.imported.find((a) => a.kind === 'audio');
const sub = await invoke('subtitles.create', {
  projectId, title: 'Legendas — O trem que sumiu',
  cues: [
    { start: 0, end: 2000, text: 'Em *1947*, um trem entrou num túnel' },
    { start: 2000, end: 4000, text: 'A estação esperava *112* passageiros' },
    { start: 4000, end: 6000, text: 'O trem *nunca* chegou' },
    { start: 6000, end: 8000, text: 'Nenhuma pista' },
    { start: 8000, end: 10000, text: 'Mas ainda se ouve o *apito*' },
  ],
});
const comp = await invoke('compositions.autoAssemble', { projectId, title: 'O trem que sumiu — vertical', presetId: 'tiktok', imageAssetIds: imgIds, narrationAssetId: audio.id, subtitleAssetId: sub.id, styleId: 'style_doc_cinematico' });
const job = await invoke('render.start', { compositionId: comp.id, presetId: 'tiktok', alsoMobileVersion: false, makeCover: true });
let j = job;
for (let i = 0; i < 300 && (j.status === 'queued' || j.status === 'running'); i++) {
  await new Promise((r) => setTimeout(r, 500));
  j = (await invoke('jobs.list', { activeOnly: false, limit: 20 })).find((x) => x.id === job.id);
}
console.log('render:', j.status);
await invoke('publications.saveDraft', {
  projectId, assetIds: j.result?.assetId ? [j.result.assetId] : [], title: 'O trem que sumiu em 1947',
  content: 'Em 1947, um trem entrou num túnel e nunca saiu do outro lado. 🚂👻', hashtags: ['misterio', 'historia', 'lendaurbana'],
  targets: [], scheduledFor: null, publishNow: false,
});
await invoke('chat.conversations.create', { projectId, title: 'Ideias para o episódio 2', providerId: 'anthropic', model: 'claude-opus-5-5' });
await invoke('backup.create', { includeMedia: false });

await win.reload();
await win.waitForTimeout(1500);

// 2. Telas
await go('/'); await shot('inicio');
await go('/chat'); await shot('chat');
await go('/stories');
await clickText('O trem que sumiu em 1947').catch(() => {});
await shot('historia-visao-geral');
for (const [tab, name] of [['Estrutura', 'historia-estrutura'], ['Roteiro', 'historia-roteiro'], ['Cenas', 'historia-cenas'], ['Versões', 'historia-versoes']]) {
  await win.getByRole('tab', { name: new RegExp(tab) }).first().click().catch(() => {});
  await shot(name);
}
await go('/characters'); await clickText('Maquinista Joaquim').catch(() => {}); await shot('personagens');
await go('/characters?tab=world'); await shot('universo');
await go('/styles'); await shot('estilos');
await go('/images'); await shot('imagens');
await go('/audio'); await shot('audio');
await go('/subtitles'); await clickText('Legendas — O trem que sumiu').catch(() => {}); await shot('legendas');
await go('/editor'); await clickText('O trem que sumiu — vertical').catch(() => {}); await shot('editor');
await go('/library'); await shot('biblioteca-projetos');
await go('/library?tab=media'); await shot('biblioteca-midia');
await go('/publish'); await shot('publicacao');
await go('/jobs'); await shot('tarefas');
await go('/logs'); await shot('logs');
await go('/health'); await win.getByText('Verificações').first().waitFor().catch(() => {}); await shot('saude');
for (const t of ['appearance', 'providers', 'costs', 'privacy', 'media', 'backup', 'updates', 'about']) {
  await go(`/settings?tab=${t}`); await shot(`configuracoes-${t}`);
}
await go('/help'); await shot('ajuda');

await app.close();
rmSync(dataDir, { recursive: true, force: true });
