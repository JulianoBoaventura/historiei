# Próxima sessão — por onde continuar

1. **Repositório:** quando `JulianoBoaventura/historiei` existir (privado), anexar à sessão, `git remote add origin …`, `git push -u origin main` e conferir o CI.
2. **Validação no Windows:** instalar `HISTORIEI-Setup.exe`, abrir, rodar o onboarding, conferir a tela Saúde e fazer um render de teste com FFmpeg.
3. **Integrações (com as chaves do usuário e sua autorização de custo):** testar uma chamada de cada — chat, assistente, imagem, voz, transcrição — e listar contas na Zernio (sem publicar). Ajustar o que falhar e mover os itens da matriz para "Em testes".
4. **Release oficial:** decidir onde ficam as releases para a atualização automática (ver docs/BUILD_E_RELEASE.md) e gerar `v0.1.1` pelo GitHub Actions.
5. Melhorias candidatas: FFmpeg embutido no instalador, traduções EN/ES, prévia do editor mais fiel, geração de vídeo por IA (quando o usuário escolher um provedor).

Comandos de verificação: `npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run audit:secrets`.
