# Build e publicação de versões

## Build local

```bash
npm ci
npm run build        # compila main, preload e renderer em out/
npm run dist:dir     # app desempacotado em release/win-unpacked
npm run dist:win     # instalador release/HISTORIEI-Setup.exe (Windows; no Linux exige Wine funcional)
```

No Linux sem Wine: `npx electron-builder --win --dir --publish never` e depois `scripts/build-installer-linux.sh`, que compila `build/nsis-local/historiei-local.nsi` com o makensis nativo baixado pelo electron-builder.

### FFmpeg embutido (opcional)
Coloque `ffmpeg.exe` e `ffprobe.exe` (build GPL ou LGPL, com a licença) em `resources/ffmpeg/` antes do build. Os `.exe` são ignorados pelo Git.

## CI

`.github/workflows/ci.yml` roda em push/PR: varredura de segredos, lint, typecheck, testes unitários, build, E2E com FFmpeg real (Linux) e build do instalador no Windows (artefato `HISTORIEI-Setup`, sem publicar).

## Releases e canais

**Jeito mais simples (automático):** suba a `version` do `package.json` num PR e mescle no `main`. O workflow `release.yml` percebe que a tag `vX.Y.Z` ainda não existe, gera o instalador no Windows e **publica** a release (canal Stable). Quem tem o app instalado recebe o aviso de atualização. Versões com `-beta`/`-alpha` só saem por tag.

**Por tag (manual):**

1. Atualize `version` no `package.json` e registre em `docs/RELEASE_HISTORY.md` e `CHANGELOG.md`.
2. Crie a tag e envie: `git tag v0.2.0 && git push origin v0.2.0`.
3. `.github/workflows/release.yml` (Windows) valida, gera o instalador e publica:
   - `v0.2.0` → rascunho de release (canal **Stable**). Nada chega aos usuários até você clicar em *Publish release* no GitHub.
   - `v0.2.0-beta.1` → pré-release no canal **Beta**.
   - `v0.2.0-alpha.1` → pré-release no canal **Development**.
4. O app lê o canal em Configurações → Atualizações. Baixar e instalar sempre pedem confirmação do usuário.

### Repositório
O `electron-builder.yml` publica em `JulianoBoaventura/historiei`, que é **público** desde 01/12/2026, então o electron-updater lê as releases sem token. Se o repositório voltar a ser privado, publique as releases num repositório público separado (ex.: `historiei-releases`, ajustando `publish.repo`) ou use um servidor genérico.
