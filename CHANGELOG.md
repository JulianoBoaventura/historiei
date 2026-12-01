# Changelog

## [Não lançado] — usabilidade (01/12/2026)
### Corrigido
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
### Adicionado
- `tests/e2e/layout.mjs`: 32 telas em 4 tamanhos de janela, com capturas. `tests/e2e/behavior.mjs`: 12 verificações de campos, filtros, busca, autosave e diálogos. Ambos rodam no CI (`npm run test:ui`).

## [0.1.0] — 01/12/2026
### Adicionado
- Estúdio completo em 17 telas: chat com IA, histórias, cenas, personagens, universo, 12 estilos de vídeo, imagens, áudio, legendas, editor de timeline, biblioteca, publicação (Zernio), tarefas, logs, saúde, configurações e ajuda.
- Renderização com FFmpeg (vertical, horizontal, quadrado, mobile, capa, legendas com destaque, normalização de volume).
- Cofre de credenciais, confirmação de custos, confirmação de publicação, backup e restauração.
- Testes unitários e ponta a ponta, CI e release por tag.
