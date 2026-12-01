# Diário de desenvolvimento

## 30/11 a 01/12/2026 — versão 0.1.0

**Base (commit 73fd76c).** Estrutura electron-vite (Electron 45, React 19, TypeScript, Tailwind 4, Zustand). Banco `node:sqlite` com migrações versionadas e backup prévio. Cofre de credenciais com `safeStorage`. Roteador de IPC único com validação zod e erros tipados. Provedores: Anthropic, OpenAI, Gemini, OpenRouter (texto), OpenAI/Gemini (imagem), OpenAI/ElevenLabs (voz e transcrição), Zernio (publicação). Fila de tarefas, logs com mascaramento, custos, backup/restauração, atualizador.

**Interface (commit b03e530).** 17 telas em pt-BR: início, chat, histórias (estrutura, roteiro, cenas, versões), personagens e universo, estilos (12 prontos: documentário cinematográfico, desenho animado, animação 3D, anime, aquarela, pintura a óleo, stop-motion/massinha, pixel art, noir P&B, quadrinhos, livro infantil, cyberpunk neon), imagens, áudio, legendas, editor de timeline, biblioteca, publicação, tarefas, logs, saúde, configurações e ajuda. Correções: seletores do Zustand que criavam arrays novos (loop de render), parâmetros perdidos em `chat.sendMessage`, versão idêntica com nota agora promove a última versão.

**Testes (commit 8c0f510).** 34 testes unitários (banco, migrações, credenciais, mascaramento, domínio, mídia, legendas, texto). Teste ponta a ponta com Playwright no Electron em diretório de dados temporário, cobrindo segurança da ponte, onboarding, rejeição de IPC inválido, autosave, versões, cenas, estilos, ausência de simulação, confirmação de publicação, render real com FFmpeg, backup, saúde, todas as rotas sem erros de console.

**Empacotamento e CI (este commit).** Ícone gerado (`scripts/make-icon.py`), `electron-builder.yml` (NSIS por usuário, dados preservados na desinstalação), varredura de segredos, workflows de CI e release por tag com canais. O Wine falhou neste ambiente (`free(): invalid pointer`, inclusive `wine cmd`), então o instalador foi compilado com o makensis nativo do Linux (`scripts/build-installer-linux.sh`). Texto de ajuda do FFmpeg corrigido (dizia que o instalador já incluía o FFmpeg, o que não é verdade nesta versão). Documentação de continuidade criada.

## 01/12/2026 — motor de render

Diagnóstico medido no PC de referência (ver docs/DESEMPENHO_RENDER.md). Achados: só libx264 na CPU com a GPU parada; `colorbalance` do acabamento dominava os filtros; um FFmpeg único com todas as cenas fazia a memória crescer com a duração e estourava o limite de 32.767 caracteres de linha de comando do Windows a partir de ~5 min. Correções: render em trechos paralelos, encoder por GPU com fallback, `lutyuv` para o calor. Kit de benchmark em `tests/bench` (`npm run bench:render`).

