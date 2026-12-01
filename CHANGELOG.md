# Changelog

## [Não lançado]
### Adicionado
- **Vídeos de referência** (tela própria, opcional): cole o link de um vídeo (Instagram, TikTok, YouTube, Kwai, Vimeo — via yt-dlp — ou link direto .mp4) ou importe um arquivo. O HISTORIEI mede localmente com FFmpeg os cortes, a duração dos planos, o ritmo, o gancho, a cor, o som e a fala, e extrai quadros-chave. Sob confirmação de custo, a IA (modelo com visão) descreve a fórmula: estética, estrutura, gancho, ritmo, narração e o que não copiar. Da fórmula saem um estilo visual e uma história nova e original com as mesmas durações de cena.
- **Biblioteca de skills** (tela própria): cada análise de vídeo soma técnicas reutilizáveis de áudio, animação e design gráfico, sem duplicar (a mesma técnica é reforçada e mostra em quantos vídeos apareceu). Dá para criar e editar skills, favoritar, exportar/importar em JSON, criar um estilo visual com elas e gerar uma história nova com as skills escolhidas, com ou sem um vídeo de referência.
- Calibração com Reels reais do Instagram: vídeos de motion contínuo (poucos cortes) agora viram cenas de até 6 s.
- Provedores de chat aceitam imagens nas mensagens (Anthropic, OpenAI/OpenRouter, Gemini).
- Saúde do sistema mostra o yt-dlp (opcional).

## [0.1.0] — 01/12/2026
### Adicionado
- Estúdio completo em 17 telas: chat com IA, histórias, cenas, personagens, universo, 12 estilos de vídeo, imagens, áudio, legendas, editor de timeline, biblioteca, publicação (Zernio), tarefas, logs, saúde, configurações e ajuda.
- Renderização com FFmpeg (vertical, horizontal, quadrado, mobile, capa, legendas com destaque, normalização de volume).
- Cofre de credenciais, confirmação de custos, confirmação de publicação, backup e restauração.
- Testes unitários e ponta a ponta, CI e release por tag.
