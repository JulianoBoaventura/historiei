# Diário de desenvolvimento

## 30/11 a 01/12/2026 — versão 0.1.0

**Base (commit 73fd76c).** Estrutura electron-vite (Electron 45, React 19, TypeScript, Tailwind 4, Zustand). Banco `node:sqlite` com migrações versionadas e backup prévio. Cofre de credenciais com `safeStorage`. Roteador de IPC único com validação zod e erros tipados. Provedores: Anthropic, OpenAI, Gemini, OpenRouter (texto), OpenAI/Gemini (imagem), OpenAI/ElevenLabs (voz e transcrição), Zernio (publicação). Fila de tarefas, logs com mascaramento, custos, backup/restauração, atualizador.

**Interface (commit b03e530).** 17 telas em pt-BR: início, chat, histórias (estrutura, roteiro, cenas, versões), personagens e universo, estilos (12 prontos: documentário cinematográfico, desenho animado, animação 3D, anime, aquarela, pintura a óleo, stop-motion/massinha, pixel art, noir P&B, quadrinhos, livro infantil, cyberpunk neon), imagens, áudio, legendas, editor de timeline, biblioteca, publicação, tarefas, logs, saúde, configurações e ajuda. Correções: seletores do Zustand que criavam arrays novos (loop de render), parâmetros perdidos em `chat.sendMessage`, versão idêntica com nota agora promove a última versão.

**Testes (commit 8c0f510).** 34 testes unitários (banco, migrações, credenciais, mascaramento, domínio, mídia, legendas, texto). Teste ponta a ponta com Playwright no Electron em diretório de dados temporário, cobrindo segurança da ponte, onboarding, rejeição de IPC inválido, autosave, versões, cenas, estilos, ausência de simulação, confirmação de publicação, render real com FFmpeg, backup, saúde, todas as rotas sem erros de console.

**Empacotamento e CI (este commit).** Ícone gerado (`scripts/make-icon.py`), `electron-builder.yml` (NSIS por usuário, dados preservados na desinstalação), varredura de segredos, workflows de CI e release por tag com canais. O Wine falhou neste ambiente (`free(): invalid pointer`, inclusive `wine cmd`), então o instalador foi compilado com o makensis nativo do Linux (`scripts/build-installer-linux.sh`). Texto de ajuda do FFmpeg corrigido (dizia que o instalador já incluía o FFmpeg, o que não é verdade nesta versão). Documentação de continuidade criada.

## 01/12/2026 — usabilidade, layout e campos (branch `fix/usabilidade`)

Pedido do usuário: a tela de histórias ficava apertada na janela mínima, e ele pediu testes que pegassem esse tipo de problema, lacunas, filtros e campos com defeito, usando o Everything Claude Code (ECC).

**Revisão com o ECC.** O ECC foi clonado do repositório oficial dentro da sessão e quatro agentes dele revisaram a interface: `react-reviewer`, `a11y-architect`, `silent-failure-hunter` e `typescript-reviewer`. As skills `e2e-testing`, `windows-desktop-e2e` (que indica Playwright para Electron) e `verification-loop` guiaram os testes. Juntos apontaram cerca de 60 problemas; o resumo está em docs/AGENT_REPORTS.md.

**Teste de layout.** `tests/e2e/layout.mjs` abre 32 telas e abas em 1024×680, 1280×800, 1440×900 e 1920×1080 e mede no DOM real: rolagem horizontal, elementos fora da janela, campos espremidos, botões com texto cortado e erros de console. A primeira rodada achou 49 problemas; a final, 0.

**Teste de comportamento.** `tests/e2e/behavior.mjs` (12 verificações na janela mínima): busca sem acento e com `_`/`%`, Ctrl+K abrindo a cena certa, filtro de histórias com “Limpar filtros”, autosave ao sair da tela, digitação em diálogo, duração com vírgula e limites, texto da narração ao trocar de aba, confirmação de descarte na publicação, troca de projeto com `?id` antigo, tempo de legenda com vírgula e busca de logs sem acento. 12/12 passando.

**Principais correções.** Busca normalizada no SQLite com a função `norm()` registrada no `node:sqlite`; `NumberField`/`DraftInput` para campos numéricos e de texto validado; `SideDock` para o assistente; container queries do Tailwind nos editores; seletores do Zustand com `useShallow`; guardas contra respostas atrasadas; `tx()` aceita transações aninhadas.

**Verificação.** lint sem avisos, typecheck, 48 testes unitários (14 novos), E2E completo com render real do FFmpeg, layout 0 problemas e comportamento 12/12.

## 01/12/2026 — motor de render

Diagnóstico medido no PC de referência (ver docs/DESEMPENHO_RENDER.md). Achados: só libx264 na CPU com a GPU parada; `colorbalance` do acabamento dominava os filtros; um FFmpeg único com todas as cenas fazia a memória crescer com a duração e estourava o limite de 32.767 caracteres de linha de comando do Windows a partir de ~5 min. Correções: render em trechos paralelos, encoder por GPU com fallback, `lutyuv` para o calor. Kit de benchmark em `tests/bench` (`npm run bench:render`).

