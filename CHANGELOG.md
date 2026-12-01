# Changelog

## [0.2.0] — 01/12/2026
Junta numa versão só: atualizador para repositório público, usabilidade, vídeos de referência com biblioteca de skills e o novo motor de render.

### Motor de render
- Render até 3× mais rápido na CPU e ~5× com placa de vídeo (NVENC, Quick Sync ou AMF, escolha automática com volta para a CPU).
- Vídeos longos: a timeline é renderizada em trechos de ~30 s. Vídeos de 5 min ou mais, que falhavam no Windows, agora funcionam, e a memória não cresce com a duração.
- Configurações → Mídia ganhou "Velocidade do render"; Saúde do sistema mostra a GPU detectada.

### Vídeos de referência e skills
- **Vídeos de referência** (tela própria, opcional): cole o link de um vídeo (Instagram, TikTok, YouTube, Kwai, Vimeo — via yt-dlp — ou link direto .mp4) ou importe um arquivo. O HISTORIEI mede localmente com FFmpeg os cortes, a duração dos planos, o ritmo, o gancho, a cor, o som e a fala, e extrai quadros-chave. Sob confirmação de custo, a IA (modelo com visão) descreve a fórmula: estética, estrutura, gancho, ritmo, narração e o que não copiar. Da fórmula saem um estilo visual e uma história nova e original com as mesmas durações de cena.
- **Biblioteca de skills** (tela própria): cada análise de vídeo soma técnicas reutilizáveis de áudio, animação e design gráfico, sem duplicar (a mesma técnica é reforçada e mostra em quantos vídeos apareceu). Dá para criar e editar skills, favoritar, exportar/importar em JSON, criar um estilo visual com elas e gerar uma história nova com as skills escolhidas, com ou sem um vídeo de referência.
- Calibração com Reels reais do Instagram: vídeos de motion contínuo (poucos cortes) agora viram cenas de até 6 s.
- Provedores de chat aceitam imagens nas mensagens (Anthropic, OpenAI/OpenRouter, Gemini).
- Saúde do sistema mostra o yt-dlp (opcional).

### Usabilidade — corrigido
- Telas apertadas na janela mínima (1024×680): Histórias, Cenas, Personagens, Legendas, Configurações, Editor, Publicação, Imagens e Estilos se reorganizam pela largura disponível. O assistente vira gaveta lateral abaixo de 1360 px.
- Busca global, da biblioteca, de histórias e de logs ignora acentos e maiúsculas (“acao” acha “AÇÃO”) e trata `%` e `_` como texto. A busca global abre a cena, o personagem ou o item do universo certo e funciona pelo teclado.
- Campos numéricos aceitam vírgula decimal, podem ser apagados e respeitam limites. Campos de cor e caminhos do FFmpeg não perdem o que está sendo digitado.
- Autosave salva o que estava pendente ao sair da tela. Janelas de diálogo não roubam o foco enquanto se digita, prendem o Tab e só a do topo fecha com Esc.
- Publicação: botão para fechar o rascunho e confirmação antes de descartar alterações; o rascunho fecha ao trocar de projeto.
- Áudio: o texto da narração não some ao trocar de aba.
- Legendas: confirmação ao trocar de arquivo com alterações não salvas; a exportação não segue se o salvamento falhar.
- Links com `?id` de outro projeto não abrem item errado; filtros sem resultado mostram “Limpar filtros”.
- Excluir uma história apaga também as versões dela; reordenar cenas aceita lista parcial; cenas criadas pelo assistente são gravadas numa transação.
- Erros de carregamento que antes eram engolidos agora aparecem como aviso.
### Usabilidade — testes
- `tests/e2e/layout.mjs`: 32 telas em 4 tamanhos de janela, com capturas. `tests/e2e/behavior.mjs`: 12 verificações de campos, filtros, busca, autosave e diálogos. Ambos rodam no CI (`npm run test:ui`).

### Atualização automática
- Sem nenhuma versão publicada no GitHub, a verificação mostra "você está na versão mais recente" em vez de erro.

## [0.1.0] — 01/12/2026
### Adicionado
- Estúdio completo em 17 telas: chat com IA, histórias, cenas, personagens, universo, 12 estilos de vídeo, imagens, áudio, legendas, editor de timeline, biblioteca, publicação (Zernio), tarefas, logs, saúde, configurações e ajuda.
- Renderização com FFmpeg (vertical, horizontal, quadrado, mobile, capa, legendas com destaque, normalização de volume).
- Cofre de credenciais, confirmação de custos, confirmação de publicação, backup e restauração.
- Testes unitários e ponta a ponta, CI e release por tag.
