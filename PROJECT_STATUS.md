# Estado do projeto — HISTORIEI

**Versão:** 0.1.0 (primeira versão executável) · **Atualizado:** 01/12/2026

## Resumo
O aplicativo está completo do ponto de vista de estrutura e fluxo: 17 telas, 100+ canais de IPC validados, banco com migrações, cofre de credenciais, provedores de IA reais, pipeline de render FFmpeg validado e instalador Windows gerado. A parte que depende de serviços pagos (texto, imagem, voz, transcrição, publicação) está implementada com os SDKs oficiais e **aguarda as chaves do usuário** para o primeiro teste real.

## Qualidade (última execução, 01/12/2026)
- Lint: 0 erros, 0 avisos
- Typecheck (main + renderer): ok
- Testes unitários: 48/48
- Teste ponta a ponta no Electron: 14/14, incluindo render real 1080×1920 + mobile + capa conferidos com ffprobe
- Teste de layout: 32 telas × 4 tamanhos de janela (1024×680 a 1920×1080), 0 problemas
- Teste de comportamento (campos, filtros, busca, autosave, diálogos): 12/12
- Varredura de segredos: 0 achados
- Instalador: `release/HISTORIEI-Setup.exe` (≈111 MB) gerado com makensis nativo — instalação no Windows ainda não testada

## Bloqueios e dependências do usuário
- Chaves de API (Anthropic/OpenAI/Gemini/OpenRouter, ElevenLabs, Zernio) para validar as integrações.
- FFmpeg no PC (ou embutido no build) para renderizar.
- Certificado de assinatura de código (opcional, custo).

Detalhes por recurso: [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md). Próximos passos: [docs/NEXT_SESSION.md](docs/NEXT_SESSION.md).
