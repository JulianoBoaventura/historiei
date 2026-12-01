# Changelog

## [Não lançado]
### Melhorado
- Render até 3× mais rápido na CPU e ~5× com placa de vídeo (NVENC, Quick Sync ou AMF, escolha automática com volta para a CPU).
- Vídeos longos: a timeline é renderizada em trechos de ~30 s. Vídeos de 5 min ou mais, que falhavam no Windows, agora funcionam, e a memória não cresce com a duração.
- Configurações → Mídia ganhou "Velocidade do render"; Saúde do sistema mostra a GPU detectada.

## [0.1.0] — 01/12/2026
### Adicionado
- Estúdio completo em 17 telas: chat com IA, histórias, cenas, personagens, universo, 12 estilos de vídeo, imagens, áudio, legendas, editor de timeline, biblioteca, publicação (Zernio), tarefas, logs, saúde, configurações e ajuda.
- Renderização com FFmpeg (vertical, horizontal, quadrado, mobile, capa, legendas com destaque, normalização de volume).
- Cofre de credenciais, confirmação de custos, confirmação de publicação, backup e restauração.
- Testes unitários e ponta a ponta, CI e release por tag.
