# HISTORIEI

**Sua imaginação. Sua história. Sua produção.**

HISTORIEI é um estúdio desktop para Windows que leva uma ideia até um vídeo pronto para publicar: conversa com IA, roteiro e cenas, personagens e universo, estilos visuais, imagens, narração, legendas, edição em timeline, renderização com FFmpeg e agendamento de publicações pela Zernio. Tudo fica no seu computador; as chaves de API ficam no cofre do Windows.

## Instalar (usuário)

1. Execute `HISTORIEI-Setup.exe`. A instalação é por usuário e não pede administrador.
2. O Windows SmartScreen pode avisar "editor desconhecido", porque o instalador ainda não tem assinatura de código. Clique em **Mais informações → Executar assim mesmo**.
3. Na primeira abertura, o assistente inicial pede o nome do seu primeiro projeto e mostra onde cadastrar as chaves de API (Configurações → Provedores).
4. Para renderizar vídeos é preciso o **FFmpeg**. O HISTORIEI procura nesta ordem: o caminho definido em Configurações → Mídia, a pasta `ffmpeg` dentro da instalação e o `PATH` do Windows. A tela **Saúde** diz se ele foi encontrado.

Seus dados ficam em `%APPDATA%\HISTORIEI` (banco, mídias, backups, logs). Desinstalar o programa **não** apaga essa pasta.

## O que funciona hoje

Veja o estado real de cada recurso em [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md). Resumo:

- **Sem chave nenhuma:** projetos, histórias, cenas, personagens, universo, 12 estilos de vídeo (e os seus próprios), biblioteca de mídia, legendas (editor, importação/exportação SRT/VTT), timeline, renderização (1080×1920, 1920×1080, 1080×1080, versão mobile e capa), versões, backup/restauração, logs, custos e saúde do sistema.
- **Com chave do provedor:** chat e assistente de escrita (Anthropic, OpenAI, Gemini, OpenRouter), imagens (OpenAI, Gemini), voz (OpenAI, ElevenLabs), transcrição com tempo por palavra (OpenAI, ElevenLabs), publicação e agendamento (Zernio).

Nada é simulado: sem chave, a tela diz o que falta e onde configurar.

## Segurança e custos

- Chaves de API são cifradas com a proteção do Windows (DPAPI via `safeStorage`) e nunca vão para o banco, os logs, arquivos `.env` ou o Git.
- Ações que custam dinheiro (gerar imagem, voz, transcrição) mostram a estimativa e pedem confirmação acima do limite definido em Configurações → Custos.
- Publicar em rede social exige confirmação explícita digitando **PUBLICAR**. Restaurar backup exige digitar **RESTAURAR**, e um backup automático é feito antes.
- Electron com `contextIsolation`, sandbox, sem `nodeIntegration`, preload mínimo, IPC validado com zod e navegação externa bloqueada.

## Desenvolvimento

Requisitos: Node 22.13+ (usa `node:sqlite`), npm.

```bash
npm ci
npm run dev          # app em modo desenvolvimento
npm run lint         # ESLint sem avisos
npm run typecheck    # TypeScript (main + renderer)
npm test             # testes unitários (Vitest)
npm run test:e2e     # build + teste ponta a ponta no Electron (precisa de FFmpeg no PATH)
npm run audit:secrets
npm run dist:win     # instalador Windows (no Windows, ou no Linux com Wine)
```

Estrutura:

```
src/main       processo principal: banco (SQLite), serviços, provedores de IA, FFmpeg, IPC
src/preload    ponte mínima e tipada (window.historiei)
src/renderer   interface React + Tailwind (17 telas)
src/shared     tipos e contratos de IPC (zod) usados pelos dois lados
tests          unitários (Vitest) e ponta a ponta (Playwright + Electron)
docs           documentação de continuidade, decisões e guias
```

Build e publicação de versões: [docs/BUILD_E_RELEASE.md](docs/BUILD_E_RELEASE.md).

## Documentação de continuidade

[PROJECT_STATUS.md](PROJECT_STATUS.md) · [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md) · [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md) · [docs/NEXT_SESSION.md](docs/NEXT_SESSION.md) · [docs/ARCHITECTURE_DECISIONS.md](docs/ARCHITECTURE_DECISIONS.md) · [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) · [docs/RELEASE_HISTORY.md](docs/RELEASE_HISTORY.md) · [docs/AGENT_INVENTORY.md](docs/AGENT_INVENTORY.md) · [docs/AGENT_REPORTS.md](docs/AGENT_REPORTS.md)

© 2026 Juliano Boaventura. Todos os direitos reservados (software proprietário, `UNLICENSED`).
