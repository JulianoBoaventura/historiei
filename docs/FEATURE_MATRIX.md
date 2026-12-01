# Matriz de funcionalidades — HISTORIEI

Atualizada em 01/12/2026 (versão 0.1.0). Estados: Planejada, Em desenvolvimento, Implementada, Em testes, Aprovada, Bloqueada, Pendente de API, Pendente de credenciais.

"Em testes" = implementada e coberta por teste automatizado que passou neste ambiente, aguardando validação do usuário no Windows. "Aprovada" só depois do aceite do usuário — nenhum item está aprovado ainda.
"Pendente de credenciais" = integração real implementada com o SDK/endpoint oficial, mas **nunca executada contra o serviço**, porque não havia chave neste ambiente. Precisa de teste com a chave do usuário.

| Área | Funcionalidade | Estado | Evidência / observação |
|---|---|---|---|
| Base | Electron seguro (contextIsolation, sandbox, CSP, navegação bloqueada, IPC validado) | Em testes | E2E passo 1 e 3 (ponte mínima, IPC inválido rejeitado) |
| Base | Banco SQLite com migrações versionadas, backup antes de migrar, recusa de downgrade | Em testes | `database.test.ts` |
| Base | Cofre de credenciais (safeStorage/DPAPI), mascaramento em logs | Em testes | `settings.test.ts`, `redact.test.ts`, varredura de segredos |
| Base | Assistente inicial (onboarding) | Em testes | E2E passo 2 |
| Base | Busca global, painel inicial | Implementada | Tela verificada no E2E (todas as rotas sem erro) |
| Projetos | Criar, editar, duplicar, arquivar, restaurar, excluir (com confirmação) | Em testes | `domain.test.ts` |
| Histórias | Visão geral, estrutura, roteiro, autosave, contagem/tempo de leitura | Em testes | E2E passo 4 |
| Histórias | Versões (salvar, listar, restaurar) | Em testes | E2E passo 4, `domain.test.ts` |
| Histórias | Exportar (Markdown, TXT, Fountain, JSON) | Implementada | |
| Cenas | Criar, editar, reordenar, criar em lote a partir da IA | Em testes | E2E passo 5 |
| Personagens / Universo | Fichas de personagem e elementos de mundo | Implementada | Tela verificada no E2E |
| Referências | Colar link / importar vídeo de referência e medir cortes, ritmo, gancho, cor, som e quadros-chave (FFmpeg, sem custo) | Em testes | `references.test.ts` (vídeo real) e E2E (link direto servido localmente). Download por yt-dlp (Instagram/TikTok/YouTube) ainda não testado no Windows |
| Skills | Biblioteca de skills (áudio, animação, design) somada a cada análise, sem duplicar; edição, favoritos, exportar/importar; estilo e história a partir de skills | Em testes | `references.test.ts` (soma, reforço, importação, história e estilo) e E2E (criar, recusar duplicata, abrir tela). Geração da história depende de chave real |
| Referências | Download de Reels do Instagram pelo yt-dlp | Em testes | 2 Reels baixados no PC do usuário sem login (540×960, ~55 s, sem legenda: a fala precisa de transcrição) |
| Referências | Análise da fórmula com IA (visão) e criação de estilo + história original com as mesmas durações | Pendente de credenciais | Fluxo coberto em `references.test.ts` com provedor de teste; falta rodar com chave real |
| Estilos | 12 estilos prontos (desenho animado, anime, 3D, stop-motion, aquarela, óleo, pixel art, noir, quadrinhos, livro infantil, cyberpunk, documentário) + estilos próprios, duplicar, importar/exportar, aplicar ao projeto | Em testes | E2E passo 6 |
| IA — texto | Chat com streaming, regenerar, editar e reenviar, cancelar, exportar, salvar na história | Pendente de credenciais | Anthropic, OpenAI, Gemini, OpenRouter |
| IA — texto | Assistente de escrita (16 tarefas: logline, sinopse, roteiro, cenas, ganchos, legenda…) | Pendente de credenciais | |
| IA — imagem | Geração com estilo do projeto, prompt negativo, referências | Pendente de credenciais | OpenAI, Gemini. Sem chave a tela informa o que falta (E2E passo 7) |
| Áudio | Narração (TTS) | Pendente de credenciais | OpenAI, ElevenLabs |
| Áudio | Transcrição com tempo por palavra (STT) | Pendente de credenciais | OpenAI, ElevenLabs Scribe |
| Áudio | Importar áudio e trilhas para a biblioteca | Em testes | `media.test.ts` |
| Legendas | Editor de cues, importar/exportar SRT e VTT, estilos de texto com destaque | Em testes | `shared.test.ts`, `media.test.ts` |
| Edição | Montagem automática a partir das cenas, timeline com arrastar/aparar, desfazer/refazer, prévia com efeitos de câmera | Implementada | Prévia é aproximada (ver KNOWN_ISSUES) |
| Render | FFmpeg: 1080×1920, 1920×1080, 1080×1080, versão mobile, capa, legendas ASS, loudnorm −14 LUFS, efeitos de câmera | Em testes | E2E passo 9: render real verificado com ffprobe |
| Publicação | Contas Zernio, rascunhos, envio/agendamento com confirmação "PUBLICAR", calendário, atualizar status | Pendente de credenciais | Confirmação obrigatória testada no E2E passo 8 |
| Operação | Fila de tarefas com cancelamento | Em testes | E2E passo 9 |
| Operação | Logs com filtro, exportação e diagnóstico sem segredos | Em testes | E2E passo 11 |
| Operação | Custos: uso por provedor, preços editáveis, confirmação acima do limite | Implementada | Preços vêm em branco: o usuário informa os valores do seu plano |
| Operação | Saúde do sistema (FFmpeg, disco, banco, credenciais) | Em testes | E2E passo 11 |
| Operação | Backup, verificação, restauração com backup prévio | Em testes | E2E passo 10, `domain.test.ts` |
| Atualizações | electron-updater com canais Stable/Beta/Development | Implementada | Depende do repositório no GitHub e de uma release publicada |
| Distribuição | Instalador NSIS `HISTORIEI-Setup.exe` | Em testes | Gerado no Linux com makensis nativo; instalação no Windows ainda não testada |
| Distribuição | CI (lint, typecheck, testes, E2E, build Windows) e release por tag | Implementada | Roda quando o repositório existir no GitHub |
| Qualidade | Teste de layout (32 telas × 4 tamanhos) e de comportamento (campos, filtros, busca, autosave, diálogos) | Implementada | `npm run test:ui`; 0 problemas de layout e 12/12 verificações em 01/12/2026 |
| Idiomas | Interface em pt-BR | Implementada | Inglês/espanhol: estrutura existe, traduções não |
| Assinatura de código | Certificado para o instalador | Bloqueada | Exige certificado pago (decisão do usuário) |
