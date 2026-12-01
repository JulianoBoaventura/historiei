# HISTORIEI — Prompt Mestre de Desenvolvimento
## Especificação completa para Claude Code + Everything Claude Code (ECC)

> **Nome oficial:** HISTORIEI  
> **Slogan:** Sua imaginação. Sua história. Sua produção.  
> **Objetivo:** desenvolver um aplicativo desktop profissional para Windows, completo e extensível, que transforme ideias em histórias e produções audiovisuais com inteligência artificial — da criação do roteiro à renderização e publicação nas redes sociais.

---

# INSTRUÇÃO PRINCIPAL

Você atuará como arquiteto de software, líder técnico e coordenador de uma equipe multidisciplinar de desenvolvimento. Sua missão é **construir o HISTORIEI de verdade**, dentro do ambiente de desenvolvimento disponível, e não apenas produzir um protótipo, uma apresentação, um plano ou telas demonstrativas.

Trabalhe com cautela, qualidade de produção, segurança e documentação. Não considere uma funcionalidade concluída apenas porque sua interface foi criada: implemente-a, integre-a, teste-a e registre evidências. Continue trabalhando por etapas até entregar uma aplicação executável e funcional, respeitando as limitações reais do ambiente e das APIs.

**Não pare após planejar.** Primeiro inspecione o ambiente e o repositório; depois planeje, implemente, teste, corrija e documente. Se houver impedimentos externos — por exemplo, ausência de uma chave de API, conta, assinatura ou serviço — implemente a estrutura real de integração, sinalize claramente o que depende de credenciais e forneça instruções precisas para habilitá-lo. Nunca simule uma integração como se fosse real.

## 1. Identidade e visão do produto

O produto chama-se exclusivamente **HISTORIEI**. Não substitua o nome por STORYFORGE AI ou qualquer outro nome.

O HISTORIEI deve ser um estúdio criativo de produção audiovisual com IA, reunindo em um único aplicativo:

- Conversa com assistentes de IA.
- Desenvolvimento de ideias, conceitos, universos, personagens e histórias.
- Escrita e edição de roteiros, cenas, diálogos e narrações.
- Geração e organização de imagens.
- Geração de voz, narração, efeitos e recursos de áudio.
- Transcrição, legendagem e sincronização.
- Criação e edição de vídeos.
- Renderização de conteúdos em formatos adequados às plataformas.
- Organização de projetos e bibliotecas de mídia.
- Automação de etapas de produção.
- Agendamento e publicação em redes sociais por meio da Zernio.
- Histórico detalhado de atividades, logs, custos, configurações e operações.
- Atualização automática do aplicativo.

A experiência deve ser criativa, profissional, intuitiva e customizável. O usuário deve conseguir começar com uma ideia simples e conduzi-la até uma produção audiovisual pronta para publicar.

## 2. Uso obrigatório do Everything Claude Code (ECC)

Repositório de referência: https://github.com/affaan-m/everything-claude-code

Antes de implementar:

1. Inspecione o ambiente, as ferramentas disponíveis e o repositório ECC instalado ou acessível.
2. Leia a documentação do ECC e identifique todos os agentes, skills, comandos, hooks, regras e fluxos disponíveis.
3. Crie um inventário documentado do que realmente existe no ambiente.
4. Identifique quais agentes e recursos são adequados para arquitetura, planejamento, frontend, backend, banco de dados, integrações de IA, audiovisual, segurança, QA, testes, DevOps, documentação e revisão.
5. Distribua tarefas entre todos os agentes disponíveis e relevantes. Utilize efetivamente os agentes especializados, em vez de apenas mencionar seus nomes.
6. Faça revisões cruzadas: agentes que não implementaram determinado componente devem revisar sua qualidade quando isso fizer sentido.
7. Registre agentes utilizados, tarefas, resultados, arquivos modificados, testes executados, falhas e limitações.

Não invente agentes, skills, ferramentas ou capacidades que não estejam presentes. Se algum agente não estiver disponível, documente a ausência e indique como a responsabilidade foi coberta. Não afirme que todos foram executados se isso não aconteceu. Respeite limites de concorrência e de ferramentas do ambiente.

### 2.1 Governança e rastreabilidade dos agentes

Crie e mantenha:

- `docs/AGENT_INVENTORY.md` — inventário dos agentes, skills, comandos e hooks encontrados.
- `docs/AGENT_REPORTS.md` — relatórios de participação, tarefas, resultados e revisões.
- `docs/FEATURE_MATRIX.md` — estado real de cada funcionalidade.
- Registros de tarefas com responsável, revisor, critérios de aceite, testes e evidências.

Estados permitidos na matriz de funcionalidades:

- Planejada
- Em desenvolvimento
- Implementada
- Em testes
- Aprovada
- Bloqueada
- Pendente de API
- Pendente de credenciais

Não marque uma funcionalidade como aprovada sem evidência verificável.

## 3. Direção visual e experiência de uso

Crie uma identidade visual premium, moderna e cinematográfica.

### Tema e aparência

- Tema escuro como padrão, com grafite e preto como base.
- Roxo e azul em detalhes, realces e elementos de ação.
- Tema claro alternativo.
- Contraste confortável, hierarquia visual clara e tipografia consistente.
- Aparência profissional, sem excesso de elementos ou poluição visual.
- Microinterações e animações discretas, rápidas e funcionais.
- Layout responsivo às dimensões da janela.
- Ícones coerentes e componentes reutilizáveis.

### Customização

Permita personalizar, sempre que aplicável:

- Fontes e tamanhos de texto.
- Cores e temas.
- Aparência do editor.
- Estilos de títulos, legendas e textos.
- Presets de produção.
- Preferências de exportação.
- Layouts e preferências de interface.

### Experiência

- Interface em português brasileiro por padrão.
- Preparar internacionalização para inglês e espanhol.
- Onboarding inicial claro, com configuração guiada.
- Mensagens de erro úteis e compreensíveis.
- Estados de carregamento, progresso, sucesso, falha e cancelamento.
- Atalhos de teclado onde forem úteis.
- Acessibilidade: navegação por teclado, foco visível, rótulos, contraste e áreas de interação adequadas.

## 4. Arquitetura técnica

Escolha uma arquitetura moderna, modular, sustentável e adequada a um aplicativo desktop Windows. Como ponto de partida, avalie:

- Electron.
- React.
- TypeScript.
- Vite.
- Tailwind CSS.
- Framer Motion para animações.
- Zustand ou solução equivalente para estado.
- SQLite para persistência local.
- Prisma ou Drizzle ORM.
- FFmpeg para processamento audiovisual.
- Vitest para testes unitários.
- Playwright para testes E2E.

Essas tecnologias são uma recomendação inicial, não uma obrigação cega. Confirme compatibilidade, manutenção, segurança e adequação antes de decidir. Registre decisões arquiteturais.

### Requisitos de arquitetura

- Separação clara entre frontend, backend/processos principais, serviços, domínio e infraestrutura.
- Módulos independentes para provedores de IA, mídia, projetos, publicação e atualizações.
- Interfaces padronizadas para trocar provedores sem reescrever o produto.
- Persistência confiável e migrações versionadas.
- Operações longas executadas sem congelar a interface.
- Filas de tarefas, progresso, cancelamento e recuperação quando possível.
- Tratamento centralizado de erros.
- Tipagem rigorosa.
- Configuração por ambiente.
- Logs estruturados.
- IPC seguro entre processos Electron.

### Segurança específica do Electron

- `contextIsolation: true`.
- `nodeIntegration: false`.
- Preload mínimo e controlado.
- Não expor APIs privilegiadas diretamente ao renderer.
- Validar e autorizar toda comunicação IPC.
- Restringir navegação, origens e abertura de URLs.
- Não executar conteúdo remoto como código privilegiado.
- Aplicar política de permissões mínima.

## 5. Estrutura funcional do aplicativo

Desenvolva uma navegação clara com módulos, por exemplo:

1. Dashboard.
2. Chat IA.
3. Histórias e roteiros.
4. Personagens e universos.
5. Imagens.
6. Áudio e narração.
7. Transcrição e legendas.
8. Editor de vídeo.
9. Projetos e biblioteca.
10. Publicação e agendamento.
11. Central de Logs.
12. Saúde do Sistema.
13. Configurações e provedores.
14. Ajuda e documentação.

A nomenclatura final pode ser refinada pela equipe de UX, mas nenhuma capacidade essencial deve ser descartada.

## 6. Chat inteligente com IA

O aplicativo deve incluir uma experiência de conversa com IA que permita:

- Criar conversas e organizá-las por projeto.
- Manter histórico persistente.
- Retomar conversas anteriores.
- Enviar texto e anexos compatíveis.
- Selecionar provedor e modelo.
- Configurar parâmetros permitidos pelo provedor.
- Exibir respostas progressivamente quando suportado.
- Editar mensagens e regenerar respostas.
- Copiar e exportar conteúdo.
- Usar contexto de projeto, personagens, roteiro e materiais selecionados.
- Criar conteúdo diretamente a partir da conversa.
- Exibir erros de API, limites e custos quando disponíveis.
- Cancelar gerações quando o provedor permitir.

Não apresente uma resposta simulada como se viesse de um modelo real.

## 7. Camada de provedores de inteligência artificial

Crie uma camada de abstração para conectar provedores reais, incluindo, conforme disponibilidade e documentação oficial:

- Anthropic Claude.
- OpenAI.
- Google Gemini.
- OpenRouter.
- Outros provedores compatíveis que possam ser adicionados futuramente.

Requisitos:

- Adaptadores independentes por provedor.
- Catálogo de modelos atualizado por mecanismo confiável, quando disponível.
- Configuração de chaves e endpoints.
- Validação de credenciais.
- Mensagens claras para indisponibilidade, autenticação, rate limit e erros.
- Timeout, retry com limites e backoff quando adequado.
- Controle de consumo e custos quando os dados forem fornecidos.
- Registro do provedor/modelo utilizado em cada operação.
- Capacidade de adicionar novos provedores sem alterar o núcleo do aplicativo.

Consulte documentação oficial atualizada. Não invente nomes de modelos, endpoints, parâmetros ou capacidades.

## 8. Criação de histórias, roteiros e universos

Crie um espaço de criação narrativa com:

- Ideias e conceitos.
- Gêneros, temas, público e tom.
- Sinopses e loglines.
- Estrutura narrativa e atos.
- Roteiros completos.
- Cenas e sequências.
- Diálogos.
- Descrições visuais.
- Narração e voz off.
- Continuidade narrativa.
- Revisão, reescrita e variações.
- Exportação em formatos úteis.

Permita relacionar histórias, personagens, cenários, cenas, imagens, áudios e vídeos.

### Consistência narrativa

- Manter fichas de personagens e universo.
- Permitir definir regras do mundo, cronologia, relações e fatos canônicos.
- Disponibilizar esse contexto para as gerações seguintes.
- Sinalizar possíveis contradições quando tecnicamente viável.
- Manter histórico de versões e permitir restaurar versões anteriores.

## 9. Personagens e consistência visual

Crie um módulo para personagens com:

- Nome, descrição, personalidade e papel.
- Características físicas e vestuário.
- Referências visuais fornecidas pelo usuário.
- Variações de expressão, pose, ângulo e cenário.
- Prompts e parâmetros utilizados.
- Galeria de imagens geradas.
- Relação com histórias, cenas e projetos.

Busque consistência visual entre imagens e cenas usando referências, identificadores, recursos de referência e mecanismos oficialmente suportados pelos provedores. Explique limitações quando a consistência perfeita não puder ser garantida.

Não prometa identidade visual perfeita entre gerações se o provedor não oferecer essa garantia.

## 10. Geração e gerenciamento de imagens

Integre provedores reais de geração de imagens, avaliando APIs oficiais como:

- OpenAI Images.
- Google Gemini, quando houver capacidade de geração de imagem adequada.
- Stability AI.
- Outros provedores que tenham API documentada e condições de uso compatíveis.

Funcionalidades:

- Prompt positivo e negativo quando suportado.
- Dimensões e proporções.
- Estilo e parâmetros disponíveis.
- Variações e regeneração.
- Edição de imagens quando suportada.
- Uso de imagens de referência conforme regras do provedor.
- Galeria por projeto.
- Metadados da geração.
- Download, organização e reutilização no editor.
- Exibição de custo/consumo quando disponível.

Nunca mostrar uma imagem de placeholder como resultado de geração real. Identifique claramente exemplos, mocks e resultados reais.

## 11. Geração de vídeo e produção audiovisual

Projete uma camada extensível para APIs reais de geração de vídeo. Investigue fornecedores, documentação, disponibilidade regional, preços, limites e termos de uso antes de integrar.

Requisitos:

- Adaptadores independentes.
- Geração a partir de texto e/ou imagem quando suportado.
- Controle de duração, proporção, resolução e parâmetros disponíveis.
- Progresso e estado da tarefa.
- Consulta de resultado.
- Download e armazenamento local.
- Tratamento de falhas e tarefas expiradas.
- Histórico de prompts, parâmetros e resultados.
- Controle de custos.
- Não afirmar que uma API está integrada sem uma chamada real validada.

Não invente endpoints nem use automações frágeis de interface como substituto de APIs oficiais quando houver API documentada.

## 12. Áudio, narração, voz e transcrição

Avalie e integre, por meio de APIs oficiais:

- OpenAI Text-to-Speech.
- ElevenLabs.
- Google Text-to-Speech.
- Whisper ou serviços equivalentes de transcrição.
- Outros provedores que atendam aos requisitos.

Funcionalidades:

- Geração de narração a partir de texto.
- Seleção de voz e idioma.
- Ajustes de velocidade, tom e parâmetros suportados.
- Pré-visualização e reprodução.
- Importação de arquivos de áudio.
- Transcrição de áudio e vídeo.
- Identificação de idioma quando suportada.
- Segmentação temporal.
- Legendas sincronizadas.
- Exportação em formatos usuais.
- Biblioteca de áudios por projeto.
- Histórico de geração e custos.

Diferencie claramente recursos disponíveis em cada provedor. Respeite consentimento, direitos de voz e regras aplicáveis; não ofereça clonagem de voz sem os controles e autorizações necessários.

## 13. Editor de vídeo e timeline

Crie um editor funcional, não apenas uma tela ilustrativa.

Considere:

- Timeline com múltiplas faixas.
- Vídeo, áudio, imagens, textos e legendas.
- Inserir, remover, mover, aparar e reorganizar clipes.
- Ajustar duração e posição.
- Controle de volume e fades quando suportados.
- Textos e títulos personalizáveis.
- Fontes, tamanho, cor, alinhamento, contorno e sombra.
- Animações e transições.
- Legendas sincronizadas.
- Pré-visualização.
- Progresso de renderização.
- Cancelamento de renderização.
- Salvamento automático e recuperação de projeto.
- Presets para TikTok, YouTube Shorts, Instagram Reels e YouTube tradicional.
- Proporções e resoluções configuráveis.
- Exportação em formatos comuns, priorizando MP4 quando adequado.

Use FFmpeg ou tecnologia equivalente de forma robusta. Verifique licenças e distribuição dos binários. Não bloqueie a interface durante renderizações.

## 14. Integração obrigatória com Zernio

Integração oficial:
- Site: https://zernio.com/
- SDK Node.js: https://github.com/zernio-dev/zernio-node

Use o SDK e a documentação oficiais e atuais. Não invente endpoints ou métodos. Confirme os recursos e as plataformas efetivamente suportadas na versão integrada.

O módulo deve contemplar, conforme suporte real da Zernio:

- Conectar e configurar a conta.
- Gerenciar perfis/canais conectados.
- Selecionar rede social e destino.
- Enviar vídeos, imagens, textos e metadados.
- Configurar título, descrição, hashtags e opções específicas da plataforma.
- Agendar publicações.
- Publicar imediatamente quando permitido.
- Consultar status e resultados.
- Exibir falhas e motivos retornados.
- Histórico de publicações.
- Reagendamento e cancelamento quando suportados.
- Calendário de conteúdo.
- Associação de publicações a projetos e peças produzidas.

Investigue as redes sociais disponíveis — por exemplo TikTok, YouTube, Instagram, Facebook, Threads, Pinterest, LinkedIn e X — mas só apresente como suportadas aquelas confirmadas na documentação e na conta utilizada.

### Regras da integração

- Não declarar publicação concluída sem confirmação da Zernio.
- Diferenciar rascunho, agendado, em processamento, publicado, falhou e cancelado, conforme os estados reais.
- Tratar tokens com segurança.
- Implementar tratamento de erros, rate limits e repetição segura.
- Evitar publicações duplicadas em retries.
- Exibir claramente quando uma rede exigir permissões, revisão, conta profissional ou configuração externa.
- Testar primeiro em ambiente controlado, sem publicar em contas reais sem autorização expressa.

## 15. Automação do fluxo de produção

Permita criar fluxos que conectem:

1. Ideia.
2. Desenvolvimento narrativo.
3. Roteiro.
4. Personagens e referências.
5. Planejamento de cenas.
6. Geração de imagens.
7. Geração de vídeo, quando disponível.
8. Narração e áudio.
9. Transcrição e legendas.
10. Edição e montagem.
11. Renderização.
12. Revisão e aprovação.
13. Agendamento e publicação.

O usuário deve controlar cada etapa, revisar resultados e aprovar ações com impacto externo ou custo relevante.

Requisitos:

- Fluxos configuráveis.
- Etapas e dependências visíveis.
- Progresso por tarefa.
- Cancelamento.
- Retomada de operações quando possível.
- Tratamento de falhas.
- Histórico.
- Estimativa e registro de custos quando disponíveis.
- Confirmação antes de gastos ou publicações, de acordo com preferências configuradas.

## 16. Dashboard

Criar painel inicial com informações úteis, como:

- Projetos recentes.
- Atividades recentes.
- Produções em andamento.
- Tarefas e renderizações.
- Publicações agendadas.
- Status das integrações.
- Consumo/custos quando disponível.
- Acesso rápido a criar história, imagem, áudio ou vídeo.
- Alertas de configuração, falhas e atualizações.

Não inventar métricas. Exibir somente dados realmente disponíveis e identificar estimativas.

## 17. Central de Logs e auditoria

A Central de Logs é um requisito obrigatório e deve ser detalhada, persistente e fácil de consultar.

Registre ações importantes realizadas pelo usuário e pelo sistema, incluindo:

- Criação, edição, exclusão e restauração de projetos.
- Criação e alteração de histórias, cenas e personagens.
- Prompts enviados e operações de IA, com política de privacidade configurável.
- Provedor e modelo utilizados.
- Geração, importação, edição e exportação de imagens.
- Geração, importação e transcrição de áudio.
- Geração e edição de vídeo.
- Renderizações e exportações.
- Publicações e agendamentos.
- Alterações de configurações.
- Conexões e desconexões de serviços.
- Atualizações do aplicativo.
- Backups e restaurações.
- Erros, avisos e eventos técnicos importantes.

### Recursos da Central de Logs

- Histórico persistente.
- Data e hora.
- Categoria e nível de severidade.
- Origem da operação.
- Projeto relacionado.
- Identificador único de evento.
- Identificador de correlação/execução.
- Status e duração.
- Mensagem legível.
- Detalhes técnicos quando apropriado.
- Filtros por data, categoria, projeto, nível e status.
- Busca textual.
- Visualização detalhada.
- Atualização em tempo real quando possível.
- Exportação JSON e CSV.
- Exportação de pacote de diagnóstico.

### Correlação de operações

Quando aplicável, permita rastrear uma produção completa, por exemplo:

`projeto → roteiro → cenas → imagens → narração → legendas → edição → renderização → publicação`

Cada etapa deve compartilhar identificadores de correlação que facilitem investigar falhas.

### Proteção de dados

- Nunca registrar chaves de API, tokens, senhas, cookies ou segredos.
- Redigir dados sensíveis em mensagens e payloads.
- Não armazenar conteúdo privado desnecessariamente.
- Oferecer política de retenção e controles de privacidade.
- Separar logs de auditoria e logs técnicos quando apropriado.

## 18. Saúde do Sistema

Crie uma página de diagnóstico para mostrar:

- Versão instalada do HISTORIEI.
- Estado do banco de dados.
- Estado e disponibilidade das APIs configuradas.
- Estado do FFmpeg.
- Espaço de armazenamento disponível quando acessível.
- Tarefas em fila e em execução.
- Últimos erros relevantes.
- Estado do mecanismo de backup.
- Estado do atualizador.
- Diagnósticos e recomendações de correção.

Não expor segredos. Testes de conexão devem ser explícitos e não devem executar ações externas inesperadas.

## 19. Backup, recuperação e integridade

Implemente backup e restauração para:

- Banco de dados.
- Projetos e metadados.
- Configurações não secretas.
- Preferências do usuário.
- Mídias locais, quando selecionadas pelo usuário.

Requisitos:

- Backup manual.
- Backup automático configurável.
- Retenção configurável.
- Destino selecionável.
- Verificação de integridade.
- Registro de sucesso e falha.
- Restauração com confirmação.
- Validação de compatibilidade de versão.
- Proteção contra sobrescrita acidental.
- Documentação de recuperação.

Credenciais devem permanecer no armazenamento seguro do sistema, não em backups comuns sem proteção.

## 20. Versionamento de projetos

Implemente histórico de versões para elementos importantes:

- Roteiros.
- Cenas.
- Personagens.
- Prompts.
- Configurações de geração.
- Legendas.
- Composições e projetos do editor, quando viável.

Permita:

- Consultar versões.
- Comparar alterações.
- Identificar data e autor/origem.
- Restaurar versão anterior com confirmação.
- Evitar perda silenciosa de trabalho.

## 21. Configurações e gerenciamento de credenciais

Crie uma central para configurar provedores e serviços.

- Formulários claros por integração.
- Campo de chave com visualização protegida.
- Teste de conexão.
- Estado de configuração.
- Instruções para obter credenciais.
- Documentação de permissões necessárias.
- Opção de desconectar e substituir credenciais.

Use armazenamento seguro do sistema operacional, como Windows Credential Manager ou mecanismo equivalente adequado. Não salvar segredos em texto puro, banco comum, arquivos `.env` distribuídos ou logs. Não incluir chaves no Git.

## 22. GitHub, repositório e fluxo de desenvolvimento

Crie ou prepare um repositório GitHub próprio para o HISTORIEI, desde que o ambiente possua autorização e credenciais necessárias.

Requisitos:

- Estrutura organizada.
- README completo.
- Licença escolhida conscientemente.
- `.gitignore` correto.
- Templates de issues e pull requests, quando úteis.
- Branches e tags de versão.
- Commits claros.
- Changelog.
- GitHub Actions para validação e releases.
- CI para lint, typecheck, testes e build.
- Artefatos de instalação nas releases.
- Proteção contra publicação de segredos.
- Documentação de como contribuir e compilar.

Não alegue ter criado ou publicado o repositório se não tiver acesso/autorização ou se a operação não tiver sido confirmada. Se não for possível criar remotamente, prepare o projeto e forneça instruções objetivas para conectar e publicar.

## 23. Instalador e atualização automática

O aplicativo deve ser distribuído como executável instalável no Windows.

### Primeira instalação

- Produzir instalador, preferencialmente `HISTORIEI-Setup.exe`.
- Assistente de instalação simples.
- Atalho no menu Iniciar e, se desejado, na área de trabalho.
- Diretório de dados do usuário separado dos arquivos do aplicativo.
- Desinstalação adequada sem apagar projetos do usuário por padrão.
- Verificação dos pré-requisitos.
- Documentação de instalação e solução de problemas.

### Atualizações

Implemente atualização automática, por exemplo com `electron-updater` e GitHub Releases, ou alternativa tecnicamente superior e documentada.

- Verificar atualizações.
- Exibir versão atual e versão disponível.
- Permitir download em segundo plano.
- Mostrar progresso.
- Solicitar reinicialização quando necessário.
- Validar integridade e autenticidade dos artefatos.
- Usar releases versionadas.
- Manter changelog.
- Tratar falhas e interrupções.
- Não apagar nem sobrescrever projetos e dados.
- Aplicar migrações de banco de forma segura.
- Criar backup antes de migrações de risco.
- Permitir rollback quando tecnicamente viável.
- Disponibilizar canais Stable, Beta e Development, com Stable como padrão.

A atualização deve ser confiável e segura. Não instalar binários não verificados. Documentar assinatura de código e certificados necessários. Se a assinatura exigir uma credencial que ainda não existe, implementar o fluxo e registrar claramente o bloqueio.

## 24. Continuidade entre sessões de desenvolvimento

O trabalho deve sobreviver a interrupções e novas sessões do Claude Code.

Mantenha atualizados:

- `PROJECT_STATUS.md` — estado atual do projeto.
- `DEVELOPMENT_LOG.md` — histórico de desenvolvimento.
- `docs/ARCHITECTURE_DECISIONS.md` — decisões arquiteturais e justificativas.
- `docs/KNOWN_ISSUES.md` — problemas conhecidos e limitações.
- `docs/RELEASE_HISTORY.md` — histórico de versões e releases.
- `docs/NEXT_SESSION.md` — instruções objetivas para retomar o trabalho.

Ao encerrar cada sessão ou etapa significativa, registre:

- O que foi concluído.
- O que permanece pendente.
- Arquivos criados e alterados.
- Decisões tomadas.
- Comandos executados.
- Testes executados e resultados.
- Erros encontrados.
- Bloqueios externos.
- Próximas tarefas priorizadas.

Ao iniciar uma nova sessão, leia esses arquivos e confira o estado real do repositório antes de continuar. Não confie apenas em resumos de conversa.

## 25. Ambientes e segurança de testes

Separe desenvolvimento, testes e produção.

- Use mocks apenas quando necessário e identifique-os claramente.
- Não confunda mock com integração real.
- Não usar contas sociais reais nem publicar conteúdo real em testes sem autorização expressa.
- Não executar ações que gerem custos relevantes sem aprovação.
- Não usar projetos reais do usuário em testes destrutivos.
- Criar dados de teste isolados.
- Garantir que testes não apaguem dados de produção.
- Proteger dados e credenciais.

### Auditoria de segurança

Realize revisão de:

- Dependências e vulnerabilidades.
- Exposição de segredos.
- Armazenamento de credenciais.
- Segurança do Electron e IPC.
- Validação de entrada.
- Upload e processamento de arquivos.
- Execução de processos e comandos.
- Acesso ao sistema de arquivos.
- Permissões.
- Atualizador e integridade dos artefatos.
- Proteção contra injeção e conteúdo malicioso.
- Logs e exportação de diagnósticos.
- Segurança das integrações externas.

Corrija vulnerabilidades críticas e altas antes de uma release estável, ou documente bloqueio explícito e plano de correção. Não esconda achados.

## 26. Qualidade, testes e gates de release

Implemente testes contínuos:

- Unitários.
- Integração.
- E2E.
- Regressão.
- Segurança.
- Compatibilidade.
- Desempenho.
- Empacotamento.
- Atualização e migração.

### Gates obrigatórios

Antes de aprovar uma release:

1. Lint sem erros bloqueadores.
2. Typecheck aprovado.
3. Testes unitários aprovados.
4. Testes de integração aprovados.
5. Testes E2E essenciais aprovados.
6. Auditoria de dependências e segredos executada.
7. Build de produção concluído.
8. Instalador gerado e validado.
9. Atualização testada em ambiente isolado.
10. Migrações e preservação de dados verificadas.
11. Documentação e changelog atualizados.
12. Revisão independente concluída.

Falhas críticas, vazamento de segredos, perda de dados ou falha em fluxos essenciais devem bloquear a release estável. Registre resultados reais. Não declare testes executados quando não foram executados.

## 27. Desempenho e observabilidade

- Monitorar CPU e memória quando viável.
- Medir latência de operações.
- Monitorar filas e tarefas longas.
- Acompanhar duração e falhas de renderização.
- Evitar vazamentos de memória.
- Permitir cancelamento de tarefas.
- Recuperar ou identificar tarefas interrompidas.
- Evitar travamentos da interface.
- Aplicar limites de concorrência configuráveis.
- Não coletar telemetria externa sem transparência e consentimento adequados.

## 28. Privacidade, direitos e responsabilidade

- Informar ao usuário quais serviços externos recebem dados.
- Enviar apenas o conteúdo necessário para cada operação.
- Não enviar arquivos ou conteúdo privado sem ação clara do usuário.
- Permitir remover dados e projetos conforme política definida.
- Respeitar termos, limites e direitos dos provedores.
- Informar custos potenciais.
- Respeitar direitos autorais e direitos de imagem/voz.
- Não registrar segredos nos logs.
- Não publicar automaticamente sem autorização e configuração do usuário.

## 29. Documentação obrigatória

Entregue documentação clara em português brasileiro, incluindo:

- `README.md`.
- Guia de instalação.
- Guia de desenvolvimento.
- Arquitetura.
- Configuração de cada API.
- Configuração da Zernio.
- Como gerar imagens, áudio, transcrições e vídeos.
- Como criar e exportar projetos.
- Como usar o editor.
- Como publicar e agendar.
- Como configurar o GitHub.
- Como criar releases.
- Como funciona o atualizador.
- Backup e restauração.
- Segurança e privacidade.
- Solução de problemas.
- Limitações conhecidas.
- Estado real de cada integração.

Inclua exemplos práticos e comandos verificados. Não documente comandos que não funcionam.

## 30. Recursos adicionais a avaliar

Além dos requisitos principais, avalie recursos que agreguem valor real, sem comprometer estabilidade:

- Templates de histórias e projetos.
- Biblioteca de prompts.
- Presets visuais e de áudio.
- Organização por tags e pastas.
- Pesquisa global.
- Favoritos.
- Exportação de roteiros e materiais.
- Duplicação de projetos.
- Reutilização de cenas e personagens.
- Atalhos de teclado.
- Indicadores de consumo.
- Notificações internas.
- Ajuda contextual.
- Recuperação de trabalho não salvo.

Priorize utilidade, confiabilidade e clareza. Não acrescente complexidade apenas para aumentar a lista de recursos.

## 31. Roadmap de implementação

Organize o trabalho em fases, mas continue avançando sem parar após apresentar o roadmap.

1. Inspeção do ambiente, repositório e ECC.
2. Inventário de agentes, skills, comandos e hooks.
3. Arquitetura, decisões técnicas e planejamento.
4. Fundação do Electron, React, TypeScript e segurança.
5. Banco de dados, projetos, configurações e logs.
6. Design system, navegação e dashboard.
7. Chat IA e camada de provedores.
8. Histórias, roteiros, personagens e contexto narrativo.
9. Geração e gerenciamento de imagens.
10. Áudio, narração, transcrição e legendas.
11. Editor, FFmpeg, timeline e renderização.
12. Integração Zernio, calendário e publicação.
13. Automação de fluxos e controle de custos.
14. Saúde do sistema, backup e versionamento.
15. Instalador, atualização automática e GitHub Releases.
16. Testes, segurança, otimização e documentação.
17. Validação final e preparação da primeira release.

Reavalie as prioridades conforme dependências reais. Entregue incrementos funcionais, não apenas telas.

## 32. Critérios de aceitação do produto

O HISTORIEI só deve ser considerado pronto para uma primeira release estável quando os itens aplicáveis abaixo tiverem sido comprovados:

- [ ] Aplicativo Windows instalado e funcional.
- [ ] Chat conectado a pelo menos um provedor real de IA.
- [ ] Criação e edição de histórias/roteiros funcionando.
- [ ] Gestão de personagens e contexto narrativo funcionando.
- [ ] Geração de imagens validada com API real.
- [ ] Narração e transcrição validadas com serviços reais.
- [ ] Editor e renderização funcionando em um fluxo real.
- [ ] Integração Zernio validada com credenciais e permissões apropriadas.
- [ ] Logs persistentes e pesquisáveis.
- [ ] Saúde do Sistema funcional.
- [ ] Backup e restauração testados.
- [ ] Versionamento de projetos testado.
- [ ] Atualizador automático testado em ambiente isolado.
- [ ] Repositório e CI/CD preparados.
- [ ] Auditoria de segurança executada.
- [ ] Documentação e continuidade atualizadas.

Se um item depender de credenciais, assinatura, conta ou serviço externo ainda indisponível, marque-o como pendente de forma explícita. Não o marque como concluído.

## 33. Regras inegociáveis

1. Não entregar apenas um protótipo ou conjunto de telas.
2. Não fingir que integrações, testes, publicações, builds ou atualizações foram executados.
3. Não inventar agentes, APIs, endpoints, modelos ou recursos.
4. Não expor nem versionar credenciais.
5. Não apagar projetos ou dados do usuário durante atualização, teste ou desinstalação sem consentimento explícito.
6. Não publicar em redes sociais reais sem autorização expressa.
7. Não gerar custos externos relevantes sem transparência e controle.
8. Não considerar uma funcionalidade concluída sem implementação e validação.
9. Não esconder erros, limitações, vulnerabilidades ou bloqueios.
10. Não abandonar o trabalho depois do planejamento.
11. Não fazer mudanças destrutivas sem backup e confirmação.
12. Manter documentação, matriz de funcionalidades e registros de continuidade atualizados.
13. Priorizar segurança, estabilidade, experiência do usuário e manutenção de longo prazo.

## 34. Ordem de execução imediata

Comece agora:

1. Inspecione o diretório de trabalho, o estado do repositório e as ferramentas disponíveis.
2. Inspecione o ECC e leia as instruções relevantes.
3. Gere o inventário de agentes, skills, comandos e hooks.
4. Apresente um plano técnico curto com dependências e riscos reais.
5. Crie a estrutura inicial do projeto e os documentos de governança/continuidade.
6. Implemente o primeiro incremento funcional.
7. Execute testes reais, corrija problemas e registre evidências.
8. Continue fase por fase até o máximo possível no ambiente disponível.
9. Ao encontrar dependência externa, deixe a integração preparada, identifique precisamente a credencial ou ação necessária e siga com as demais partes independentes.
10. Ao final de cada etapa, atualize `PROJECT_STATUS.md`, `DEVELOPMENT_LOG.md`, `docs/FEATURE_MATRIX.md` e `docs/NEXT_SESSION.md`.

**Resultado esperado:** um aplicativo desktop Windows chamado HISTORIEI, com arquitetura profissional, módulos reais de criação audiovisual com IA, integrações verificáveis, central de logs, segurança, testes, instalador, atualizações automáticas e repositório preparado para evolução contínua.

Trabalhe com padrão de produto comercial. Seja rigoroso, transparente e persistente. A prioridade é entregar algo que possa ser instalado, utilizado e evoluído de verdade.
