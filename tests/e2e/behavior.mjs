/**
 * Testes de comportamento da interface do HISTORIEI (campos, filtros, busca, autosave,
 * diálogos e troca de projeto). Roda na janela de tamanho mínimo (1024×680), que é onde
 * mais aparecem problemas. Cada verificação é independente e o relatório lista todas.
 *
 * Uso: npm run build && xvfb-run -a -s "-screen 0 2400x1400x24" node tests/e2e/behavior.mjs
 */
import { launch, onboard, seed } from './harness.mjs';

const ctx = await launch();
const { win, invoke, go, resize, errors } = ctx;
await resize(1024, 680);
await onboard(win);
const ids = await seed(ctx, { render: false });
// Mais histórias para o filtro da lista aparecer (> 3).
await invoke('stories.create', { projectId: ids.projectId, title: 'Ação na estação de Mariana' });
await invoke('stories.create', { projectId: ids.projectId, title: 'O farol_apagado' });
await win.reload();
await win.waitForTimeout(1200);

const results = [];
async function check(name, fn) {
  try {
    await go('/__reset');
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: String(err?.message ?? err) });
    console.log(`  ✗ ${name}\n      ${String(err?.message ?? err).split('\n')[0]}`);
  }
  // Fecha diálogos que tenham ficado abertos.
  await win.keyboard.press('Escape').catch(() => {});
  await win.keyboard.press('Escape').catch(() => {});
}
function expect(cond, msg) {
  if (!cond) throw new Error(msg);
}
const visible = (loc) => loc.first().isVisible().catch(() => false);
const wait = (ms) => win.waitForTimeout(ms);

console.log('Comportamento da interface (1024×680):');

await check('busca global ignora acentos (“estacao” encontra “A estação”)', async () => {
  const hits = await invoke('search.global', { q: 'estacao' });
  expect(hits.some((h) => /estação/i.test(h.title)), `nenhum resultado com “estação”: ${JSON.stringify(hits.map((h) => h.title))}`);
  const upper = await invoke('search.global', { q: 'ACAO' });
  expect(upper.some((h) => /Ação/.test(h.title)), 'maiúsculas sem acento não encontraram “Ação”');
});

await check('busca global trata _ e % como texto, não como curinga', async () => {
  const hits = await invoke('search.global', { q: '_' });
  expect(hits.every((h) => h.title.includes('_') || (h.snippet ?? '').includes('_')), `“_” casou com itens sem “_”: ${hits.map((h) => h.title).join(', ')}`);
  const pct = await invoke('search.global', { q: '%' });
  expect(pct.length === 0, `“%” devolveu ${pct.length} resultado(s)`);
});

await check('busca global pela interface (Ctrl+K) abre a cena certa', async () => {
  await go('/');
  await win.keyboard.press('Control+k');
  const box = win.getByLabel('Buscar');
  await box.waitFor({ timeout: 3000 });
  await box.fill('estacao');
  const list = win.getByRole('listbox', { name: 'Resultados' });
  await list.getByRole('option').first().waitFor({ timeout: 4000 });
  const texts = await list.getByRole('option').allInnerTexts();
  const idx = texts.findIndex((t) => /^\s*A estação\s*$/m.test(t) && /cena/i.test(t));
  expect(idx >= 0, `cena não listada: ${JSON.stringify(texts)}`);
  const opt = list.getByRole('option').nth(idx);
  await opt.click();
  await wait(800);
  const url = await win.evaluate(() => location.hash);
  expect(url.includes('/stories') && url.includes('scene='), `foi para ${url}`);
  expect(await win.getByLabel('Título da cena').inputValue().catch(() => '') === 'A estação', 'a cena aberta não é “A estação”');
});

await check('filtro da lista de histórias: busca sem acento, vazio com “Limpar filtros”', async () => {
  await go('/stories');
  const q = win.getByLabel('Buscar história');
  await q.waitFor({ timeout: 3000 });
  await q.fill('acao');
  await wait(400);
  const nav = win.getByRole('navigation', { name: 'Histórias' });
  expect(await visible(nav.getByText('Ação na estação de Mariana')), 'não encontrou “Ação…” buscando “acao”');
  expect(!(await visible(nav.getByText('O trem que sumiu em 1947'))), 'mostrou história que não casa com o filtro');
  await q.fill('zzzz');
  await wait(300);
  const clear = win.getByRole('button', { name: 'Limpar filtros' });
  expect(await visible(clear), 'sem aviso de filtro vazio');
  await clear.first().click();
  await wait(300);
  expect((await q.inputValue()) === '', 'o campo de busca não foi limpo');
  expect(await visible(nav.getByText('O trem que sumiu em 1947')), 'a lista não voltou depois de limpar');
});

await check('autosave: título editado é salvo mesmo saindo da tela logo em seguida', async () => {
  await go(`/stories?id=${ids.story2Id}`);
  const t = win.getByLabel('Título', { exact: true });
  await t.waitFor({ timeout: 3000 });
  await t.fill('A cidade que acordou sem sinos — revisado');
  await go('/'); // sai antes do atraso do autosave
  await wait(600);
  const { story: s } = await invoke('stories.get', { id: ids.story2Id });
  expect(s.title === 'A cidade que acordou sem sinos — revisado', `título salvo: “${s.title}”`);
});

await check('janela “Nova história”: digitar não perde o foco nem letras', async () => {
  await go('/stories');
  await win.getByRole('button', { name: /Nova história/ }).first().click();
  const dlg = win.getByRole('dialog');
  await dlg.waitFor({ timeout: 3000 });
  const input = dlg.getByLabel('Título');
  await input.click();
  await win.keyboard.type('Os sinos de Mariana', { delay: 25 });
  expect((await input.inputValue()) === 'Os sinos de Mariana', `valor digitado: “${await input.inputValue()}”`);
  await win.keyboard.press('Escape');
  await wait(300);
  expect(!(await visible(win.getByRole('dialog'))), 'Esc não fechou a janela');
});

await check('cena: duração aceita vírgula decimal e é limitada', async () => {
  await go(`/stories?id=${ids.storyId}&scene=${ids.sceneIds[1]}`);
  const dur = win.getByLabel('Duração (s)');
  await dur.waitFor({ timeout: 4000 });
  await dur.fill('4,5');
  await dur.blur();
  await wait(1800);
  const scenes = await invoke('scenes.list', { storyId: ids.storyId });
  const sc = scenes.find((s) => s.id === ids.sceneIds[1]);
  expect(sc.durationMs === 4500, `durationMs salvo: ${sc.durationMs}`);
  await dur.fill('-3');
  await dur.blur();
  await wait(300);
  const v = await dur.inputValue();
  expect(!v.startsWith('-'), `aceitou duração negativa: ${v}`);
  await dur.fill('');
  await dur.blur();
  await wait(300);
  expect((await dur.inputValue()) === '', 'não deixou apagar a duração (campo opcional)');
});

await check('áudio: texto da narração continua ao trocar de aba', async () => {
  await go('/audio');
  const t = win.getByLabel('Texto', { exact: true });
  await t.waitFor({ timeout: 3000 });
  await t.fill('Teste de narração que não pode sumir.');
  await win.getByRole('tab', { name: /Transcrição/ }).click();
  await wait(200);
  await win.getByRole('tab', { name: /Narração/ }).click();
  await wait(200);
  expect((await t.inputValue()) === 'Teste de narração que não pode sumir.', 'o texto foi perdido');
});

await check('publicação: pede confirmação antes de descartar rascunho alterado', async () => {
  await go('/publish');
  await win.getByRole('button', { name: /Nova publicação/ }).first().click();
  const title = win.getByLabel('Título interno / do vídeo');
  await title.waitFor({ timeout: 3000 });
  await title.fill('Rascunho importante');
  await win.getByRole('button', { name: 'Fechar rascunho' }).click();
  const dlg = win.getByRole('dialog');
  await dlg.waitFor({ timeout: 2000 });
  expect(await visible(dlg.getByText('Descartar alterações?')), 'diálogo de confirmação não apareceu');
  await dlg.getByRole('button', { name: 'Cancelar' }).click();
  await wait(200);
  expect((await title.inputValue()) === 'Rascunho importante', 'o rascunho foi descartado mesmo cancelando');
  await win.getByRole('button', { name: 'Fechar rascunho' }).click();
  await win.getByRole('dialog').getByRole('button', { name: 'Descartar' }).click();
  await wait(200);
  expect(!(await visible(title)), 'o rascunho não fechou depois de confirmar');
});

await check('trocar de projeto com ?id antigo não quebra a tela de histórias', async () => {
  await go(`/stories?id=${ids.storyId}`);
  await win.getByLabel('Título', { exact: true }).waitFor({ timeout: 3000 });
  await win.getByLabel('Projeto atual').selectOption(ids.secondProjectId);
  await wait(700);
  expect(!(await visible(win.getByText('O trem que sumiu em 1947'))), 'continuou mostrando história do outro projeto');
  await go(`/stories?id=${ids.storyId}`);
  await wait(500);
  expect(!(await visible(win.getByText('O trem que sumiu em 1947'))), '?id de outro projeto abriu a história errada');
  await win.getByLabel('Projeto atual').selectOption(ids.projectId);
  await wait(500);
});

await check('legendas: campo de tempo aceita vírgula', async () => {
  await go('/subtitles');
  await win.getByText('Legendas: O trem que sumiu', { exact: true }).first().click({ timeout: 3000 });
  const time = win.locator('input[inputmode="decimal"]').first();
  await time.waitFor({ timeout: 3000 });
  await time.fill('0,5');
  await time.blur();
  await wait(200);
  const v = await time.inputValue();
  expect(/^0[.,]5|^00:00[.,]500$/.test(v), `valor depois de sair do campo: “${v}”`);
});

await check('logs: busca ignora acentos', async () => {
  const all = await invoke('logs.query', { search: 'história criada', limit: 50, offset: 0 });
  const plain = await invoke('logs.query', { search: 'historia criada', limit: 50, offset: 0 });
  const n = (x) => (Array.isArray(x) ? x.length : x.items?.length ?? x.rows?.length ?? 0);
  expect(n(all) > 0, 'nenhum log “História criada”');
  expect(n(plain) === n(all), `sem acento: ${n(plain)} × com acento: ${n(all)}`);
});

const consoleErrors = errors.filter((e) => !/Failed to load resource|net::ERR/.test(e));
if (consoleErrors.length) console.log(`\nErros de console:\n  ${consoleErrors.join('\n  ')}`);
await ctx.close();
const failed = results.filter((r) => !r.ok);
console.log(`\nComportamento: ${results.length - failed.length}/${results.length} verificações passaram, ${consoleErrors.length} erro(s) de console.`);
process.exit(failed.length || consoleErrors.length ? 1 : 0);
