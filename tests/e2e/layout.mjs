/**
 * Teste de layout e usabilidade visual do HISTORIEI em vários tamanhos de janela.
 *
 * Para cada tela (e cada aba importante), em 1024×680 (mínimo), 1280×800, 1440×900 e
 * 1920×1080, verifica no DOM real:
 *  - rolagem horizontal da página inteira;
 *  - elementos que saem da janela sem estar dentro de uma área com rolagem/recorte;
 *  - campos (input, select, textarea) espremidos abaixo de uma largura útil;
 *  - botões com o texto cortado sem reticências;
 *  - erros no console.
 * Salva capturas da largura mínima em test-results/layout/ e falha se encontrar problemas.
 *
 * Uso: npm run build && xvfb-run -a -s "-screen 0 2400x1400x24" node tests/e2e/layout.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launch, onboard, seed, root } from './harness.mjs';

const SIZES = [
  [1024, 680],
  [1280, 800],
  [1440, 900],
  [1920, 1080],
];
const MIN_FIELD = { input: 110, select: 96, textarea: 160 };
const out = join(root, 'test-results', 'layout');
mkdirSync(out, { recursive: true });

const ctx = await launch();
const { win, go, resize, errors } = ctx;
await onboard(win);
const ids = await seed(ctx, { render: false });
await win.reload();
await win.waitForTimeout(1200);

const click = (text) => win.getByText(text, { exact: true }).first().click({ timeout: 3000 }).catch(() => {});
const tab = (name) => win.getByRole('tab', { name: new RegExp(name) }).first().click({ timeout: 3000 }).catch(() => {});

const SCREENS = [
  { name: 'inicio', route: '/' },
  { name: 'chat', route: '/chat', setup: () => click('Ideias para o episódio 2') },
  { name: 'historia-visao-geral', route: '/stories', setup: () => click('O trem que sumiu em 1947') },
  { name: 'historia-estrutura', route: '/stories', setup: async () => { await click('O trem que sumiu em 1947'); await tab('Estrutura'); } },
  { name: 'historia-roteiro', route: '/stories', setup: async () => { await click('O trem que sumiu em 1947'); await tab('Roteiro'); } },
  { name: 'historia-cenas', route: '/stories', setup: async () => { await click('O trem que sumiu em 1947'); await tab('Cenas'); await click('A estação'); } },
  { name: 'historia-versoes', route: '/stories', setup: async () => { await click('O trem que sumiu em 1947'); await tab('Versões'); } },
  { name: 'personagens', route: '/characters', setup: () => click('Maquinista Joaquim') },
  { name: 'universo', route: '/characters?tab=world', setup: () => click('Túnel da Serra') },
  { name: 'estilos', route: '/styles' },
  { name: 'imagens', route: '/images' },
  { name: 'audio-narracao', route: '/audio' },
  { name: 'audio-transcricao', route: '/audio', setup: () => tab('Transcrição') },
  { name: 'audio-biblioteca', route: '/audio', setup: () => tab('Biblioteca') },
  { name: 'legendas', route: '/subtitles' },
  { name: 'editor', route: '/editor' },
  { name: 'biblioteca-projetos', route: '/library' },
  { name: 'biblioteca-midia', route: '/library?tab=media' },
  { name: 'publicacao', route: '/publish' },
  { name: 'publicacao-calendario', route: '/publish', setup: () => tab('Calendário') },
  { name: 'tarefas', route: '/jobs' },
  { name: 'logs', route: '/logs' },
  { name: 'saude', route: '/health' },
  ...['appearance', 'providers', 'costs', 'privacy', 'media', 'backup', 'updates', 'about'].map((t) => ({ name: `config-${t}`, route: `/settings?tab=${t}` })),
  { name: 'ajuda', route: '/help' },
];

/** Roda no renderer: devolve a lista de problemas de layout visíveis. */
function audit(minField) {
  const problems = [];
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  const se = document.scrollingElement;
  if (se.scrollWidth > se.clientWidth + 1) problems.push({ kind: 'page-hscroll', detail: `${se.scrollWidth} > ${se.clientWidth}` });
  const describe = (el) => {
    const label = el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title') || (el.innerText || el.value || '').trim().slice(0, 40);
    const cls = (el.className && typeof el.className === 'string' ? el.className : '').split(' ').slice(0, 4).join('.');
    return `<${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}> "${label}"`;
  };
  const visible = (el) => {
    const s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  /** Verdadeiro se algum ancestral recorta ou rola horizontalmente o elemento. */
  const clippedX = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox !== 'visible') return true;
    }
    return false;
  };
  const inView = (r) => r.bottom > 0 && r.top < vh;
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (!inView(r)) continue;
    if (r.right > vw + 1 && !clippedX(el)) problems.push({ kind: 'overflow-right', detail: `${describe(el)} right=${Math.round(r.right)} vw=${vw}` });
  }
  for (const el of document.querySelectorAll('input, select, textarea')) {
    if (!visible(el)) continue;
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (['checkbox', 'radio', 'color', 'range', 'hidden', 'file'].includes(type)) continue;
    if (el.closest('[data-layout-ignore]')) continue;
    const tag = el.tagName.toLowerCase();
    let min = minField[tag];
    if (tag === 'input' && (['number', 'time'].includes(type) || ['decimal', 'numeric'].includes(el.getAttribute('inputmode') || ''))) min = 64;
    if (tag === 'input' && /^#?[0-9a-f]{3,8}$/i.test(el.value) && el.maxLength > 0 && el.maxLength <= 9) min = 80;
    // Select cujas opções são todas curtas (ex.: 1–4) cabe bem em largura menor.
    if (tag === 'select' && [...el.options].every((o) => o.text.trim().length <= 4)) min = 64;
    const r = el.getBoundingClientRect();
    if (r.width < min) problems.push({ kind: 'narrow-field', detail: `${describe(el)} width=${Math.round(r.width)} < ${min}` });
  }
  for (const el of document.querySelectorAll('button, [role="tab"], a')) {
    if (!visible(el)) continue;
    const s = getComputedStyle(el);
    if (s.textOverflow === 'ellipsis' || el.querySelector('.truncate')) continue;
    if (el.scrollWidth > el.clientWidth + 2 && s.overflow !== 'visible') problems.push({ kind: 'clipped-text', detail: `${describe(el)} ${el.scrollWidth} > ${el.clientWidth}` });
  }
  return problems;
}

const report = [];
for (const [w, h] of SIZES) {
  await resize(w, h);
  for (const s of SCREENS) {
    await go('/__reset');
    await go(s.route);
    if (s.setup) await s.setup();
    await win.waitForTimeout(250);
    const crashed = await win.evaluate(() => document.body.innerText.includes('Não foi possível iniciar a interface'));
    const problems = crashed ? [{ kind: 'crash', detail: 'tela não renderizou' }] : await win.evaluate(audit, MIN_FIELD);
    // dedup por tipo+detalhe
    const seen = new Set();
    const uniq = problems.filter((p) => (seen.has(p.kind + p.detail) ? false : seen.add(p.kind + p.detail)));
    if (uniq.length) report.push({ size: `${w}x${h}`, screen: s.name, problems: uniq });
    if (w === 1024) await win.screenshot({ path: join(out, `${s.name}.png`) });
  }
}

const relevant = errors.filter((e) => !/Autofill|DevTools/.test(e));
writeFileSync(join(out, 'relatorio.json'), JSON.stringify({ ids, report, consoleErrors: relevant }, null, 2));
await ctx.close();

let total = 0;
for (const r of report) {
  console.log(`\n[${r.size}] ${r.screen}`);
  for (const p of r.problems.slice(0, 12)) console.log(`   ${p.kind}: ${p.detail}`);
  if (r.problems.length > 12) console.log(`   … +${r.problems.length - 12}`);
  total += r.problems.length;
}
if (relevant.length) console.log('\nErros de console:\n ' + relevant.join('\n '));
console.log(`\nLayout: ${SCREENS.length} telas × ${SIZES.length} tamanhos — ${total} problema(s), ${relevant.length} erro(s) de console.`);
process.exit(total + relevant.length > 0 ? 1 : 0);
