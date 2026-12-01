# Decisões de arquitetura

| # | Decisão | Motivo |
|---|---|---|
| 1 | Electron + electron-vite + React 19 + TypeScript | Desktop Windows com ecossistema maduro; um único idioma em todo o código. |
| 2 | `node:sqlite` (SQLite embutido no Node/Electron) | Sem módulo nativo para compilar; banco local único em `%APPDATA%\HISTORIEI`. Migrações versionadas, backup antes de migrar, recusa de abrir banco de versão mais nova. |
| 3 | Credenciais com `safeStorage` (DPAPI) em arquivo cifrado separado | Exigência de nunca guardar chave em texto puro, banco, log ou Git. |
| 4 | Um canal de IPC (`invoke`) com mapa de contratos zod em `src/shared/ipc.ts` | Validação central de toda entrada vinda do renderer e tipos compartilhados. |
| 5 | Preload mínimo (`window.historiei`: invoke, on, off) | Superfície de ataque pequena com contextIsolation e sandbox. |
| 6 | Mídia servida por protocolo próprio restrito à pasta de dados | Renderer nunca recebe caminho arbitrário de disco. |
| 7 | Provedores atrás de interfaces (texto, imagem, TTS, STT, publicação) | Trocar/adicionar serviço sem mexer nas telas; testes registram provedores falsos só em ambiente de teste. |
| 8 | Render via FFmpeg externo (filtergraph gerado + legendas ASS) | Qualidade e formatos padrão de mercado; sem codecs próprios. |
| 9 | Ações com custo passam por `CONFIRMATION_REQUIRED` | O usuário vê a estimativa e confirma acima do limite configurado. |
| 10 | Publicação exige `confirm: true` + digitar "PUBLICAR" | Nenhuma publicação real sem autorização expressa. |
| 11 | Estilos de vídeo como dados (12 prontos + do usuário, import/export JSON) | Extensível sem código. |
| 12 | Instalador NSIS por usuário, sem apagar dados na desinstalação | Não exige administrador; protege projetos do usuário. |
| 13 | Releases por tag com canais Stable (rascunho), Beta e Development (pré-release) | Nada chega aos usuários sem publicação manual da release estável. |
