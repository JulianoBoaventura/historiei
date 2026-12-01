# RESUMO: tudo o que aprendemos no projeto Historize

> Use este arquivo como base para um projeto novo, seja o próximo vídeo ou o app **Historize Studio**. Cole-o no início da conversa ou deixe-o na pasta do projeto.

---

## 1. O canal e como trabalhamos

- **Canal:** @historize.ai no TikTok, com histórias reais contadas em PT-BR e formato vertical curto (9:16).
- **Idioma:** tudo em português do Brasil, inclusive as mensagens de progresso.
- **Fluxo atual:**
  1. Claude escreve o roteiro e salva o texto para o ElevenLabs.
  2. Você gera a narração no ElevenLabs e envia o mp3.
  3. Claude gera imagens, monta, mixa e entrega o vídeo, a capa e o guia de postagem.
- **Regras combinadas:**
  - Preferir ferramentas que já estão no PC e instalar algo só com o seu OK.
  - Não reaproveitar quadros de vídeos de outros canais, porque o TikTok pune conteúdo reutilizado.
  - Documentos oficiais do governo dos EUA são domínio público e podem ser usados.
- **Tempo de produção:** cerca de 1h50 por vídeo depois que o áudio chega.

## 2. Vídeos já feitos

| # | Tema | Duração | Arquivos |
|---|---|---|---|
| 1 | Tsutomu Yamaguchi (sobreviveu às duas bombas atômicas) | — | `POSTAGEM_DOC_YAMAGUCHI.md`, `PROMPT_VIRAL_YAMAGUCHI.md` |
| 2 | Violet Jessop (Titanic, Olympic e Britannic) | — | `POSTAGEM_VIOLET_JESSOP.md` |
| 3 | **Arquivos Liberados #1: O Pé Grande** (série nova) | 1:35 | `historize-video/out/historize_pe_grande*.mp4`, `capa_pe_grande.jpg`, `POSTAGEM_PE_GRANDE.md` |

**Próximo da série:** o comentário fixado do Pé Grande pergunta qual vai ser o "Arquivos Liberados #2".

## 3. Estilo aprovado e estilo rejeitado

**Aprovado: documentário cinematográfico realista em Full HD**
- Imagens realistas e dramáticas, com clima de thriller: 35 mm, grade de cor teal/âmbar, névoa e grão de filme.
- Câmera em movimento: paralaxe 3D, zoom, pan e tremor nos momentos de impacto.
- Legendas palavra por palavra, com números em dígitos ("1949", "+16.000") e palavras-chave destacadas.
- Carimbos de máquina de escrever com datas e locais reais (ex.: "ARQUIVO 1 · MONTANA / 1949").
- Carimbo vermelho de impacto ("FRAUDE") com som de carimbo.
- Gancho forte nos primeiros 3 s, com selo da série e título grande.
- CTA no fim e **loop**: a última frase recomeça na primeira ("…sem avisar ninguém" → "Sem avisar ninguém, o governo…").
- Efeitos sonoros por momento: rosnado, passos, galho, máquina de escrever, gaveta, floresta, boom, riser, batimento.

**Rejeitado:** motion graphics com ícones, mapa genérico e texto animado sem imagens reais. Sua reação foi "Não gostei. Ficou muito feio".

## 4. Estrutura do roteiro que funciona

1. **Gancho (0–3 s):** uma frase chocante que depois fecha o loop. Ex.: "Sem avisar ninguém, o governo americano liberou três arquivos secretos… sobre o Pé Grande."
2. **Contexto:** quem, quando e onde, com data real.
3. **Atos numerados** ("Arquivo um… dois… três"), cada um com data e local na tela.
4. **Virada ou conclusão oficial** (ex.: "Fraude. Caso encerrado.").
5. **Dado forte** (ex.: "+16 mil avistamentos… nenhum pelo, nenhum osso, nenhum DNA").
6. **Pergunta final** que volta para a frase do gancho (loop).

**Duração:** a voz Paulo Becker (ElevenLabs) fala devagar. O roteiro do Pé Grande deu 95 s, então **corte cerca de 20% do texto** para ficar em 60–75 s.

## 5. Pipeline técnico (o que roda no PC)

**Pastas**
- Projeto: `C:\Users\Administrator\Downloads\HISTORIZE\historize-video` (Remotion 4.0.547 + scripts Python em `tts/`).
- SDXL: `C:\historize-sd`, com o modelo RealVisXL V4.0 e o venv `C:\historize-sd\venv` (torch já instalado).
- Render a partir de `subst Y:` apontando para o projeto. O caminho longo do Windows quebra o render sem isso.

**Passo a passo**
1. **Roteiro:** `out/ELEVENLABS_<TEMA>.txt`, frases separadas por pausas.
2. **Alinhamento:** silencedetect no mp3 + frases do roteiro (`align_b.py`) gera `src/<tema>-words.json`. No Pé Grande, as 35 frases bateram de primeira.
3. **Cenas:** `tts/shots_<tema>.json`, com os campos:
   - `style`, `suffix` e `negative` globais;
   - `chars`: personagens fixos, ex.: `{h}` = caçadores de 1940;
   - por cena: `id`, `t` (segundo de início), `fx` (in/out/pan/up/shake), `p` (prompt), `neg` e `seed`.
   - Repetir o prompt e a seed da cena 1 na última deixa o loop perfeito.
4. **Imagens:** SDXL a 768x1344, 28 passos, guidance 6.
5. **Revisão:** monte a folha de contato e refaça as cenas ruins com 4 variantes de seed (`variants.py`, saída definida por `HZ_VAR`).
6. **Full HD:** hires img2img com força 0.33 para 1152x2048.
7. **Paralaxe:** mapas de profundidade com Depth-Anything-V2-Small geram as placas com crossfade (`plates.mp4`).
8. **Remotion:** composição `<Tema>Video.tsx` com legendas, carimbos, overlays, SFX e CTA. Renderize com a prop `voice:false`.
9. **Mixagem limpa** (`finalize_v.py`):
   - EQ e compressor na voz;
   - `sidechaincompress` na trilha e nos efeitos;
   - −14 LUFS e limitador;
   - encoder AAC `aac_mf`, porque o `aac` nativo do ffmpeg estoura picos.
10. **Entregas:**
    - vídeo mestre;
    - versão para celular (libx264, cerca de 6 Mbps);
    - capa (quadro do gancho com o título);
    - `POSTAGEM_<TEMA>.md` com legenda, hashtags, comentário fixado e horários.

Os scripts são genéricos e recebem variáveis de ambiente: `HZ_PROJ`, `HZ_SHOTS`, `HZ_WORDS`, `HZ_LOOP` e `HZ_VAR`.

## 6. Lições aprendidas (erros que não devem se repetir)

- **Prompts:** ponha a **cena primeiro** e o personagem curto no fim. O CLIP corta depois de 77 tokens, e com o personagem no início a cena se perdia.
- **Personagem consistente:** uma descrição fixa (ex.: "1980s forest service biologist with a moustache in a khaki uniform shirt") mantém o mesmo rosto sem instalar nada.
- **Limites do SDXL:**
  - erra relógios, horários e textos (jornal com letras embaralhadas);
  - às vezes sai em preto e branco, com elementos duplicados (dois alces) ou poses estranhas;
  - não desenha hélice de navio (vira barco de madeira), então troque a ideia da cena;
  - funde elementos próximos (alce + criatura virou um monstro com chifres). Separe os elementos ou mude o conceito, por exemplo para uma trilha de arrasto na lama com uma silhueta ao longe.
- **Render travado:** às vezes o render de um quadro isolado trava. Mate o node e repita com `--timeout`.
- **Overlay apagado:** o carimbo com blend "screen" ficou rosado e fraco. Use cor sólida com fundo escuro.
- **Legendas do YouTube** vieram triplicadas. Remova as duplicatas por regex e decodifique com `errors='replace'`.
- **Site bloqueado:** fs.usda.gov bloqueia download automático (403). Não insista nem tente contornar. Peça para você baixar no navegador ou use carimbos com as datas reais.
- **Volume:** confira o LUFS em momentos-chave (−13,6 a −16 é ok) para a voz nunca ficar coberta.
- **Loop:** compare o último e o primeiro quadro antes de entregar.

## 7. Postagem

- **Horários:** 12h–13h ou 19h–21h (Brasília). Responda aos comentários na primeira hora.
- **Legenda:** frase do gancho com emoji, 3 linhas com os fatos e uma pergunta ("Você acredita? 👇"), mais hashtags do tema e do canal (#historia #curiosidades #documentario #fyp #historize).
- **Comentário fixado:** puxa o próximo episódio da série.
- **Arquivo pesado:** acima de 30 MB, o vídeo só aparece no app do computador e não no celular remoto. Use a versão "celular".

## 8. Ideia do próximo projeto: app desktop "Historize Studio"

Você pediu um **app executável para Windows** que faça tudo o que este chat faz, construído com o **plugin ECC (affaan-m/ECC)** e todos os agentes dele.

**Requisitos que você definiu**
- Repositório no GitHub com **atualização automática** (releases).
- APIs para imagens, áudio e transcrição.
- **Publicação automática pelo Zernio.**
- Layout bonito e fácil, e tudo **muito customizável** (fontes, textos, cores, legendas, carimbos e o que mais fizer sentido).
- Algo profissional, bem pensado e criativo.

**Proposta rascunhada**
- **Stack:**
  - Electron + React + TypeScript + Vite, reaproveitando o Remotion do projeto atual;
  - `electron-builder` (instalador NSIS) e `electron-updater` com GitHub Releases;
  - GitHub Actions para gerar a release a cada tag;
  - chaves de API guardadas com `safeStorage` (criptografia do Windows), nunca no chat.
- **Assistente em 7 etapas:**
  1. Ideia e pesquisa (tema, link ou texto, com fontes)
  2. Roteiro (estrutura da seção 4, botão "encurtar 20%")
  3. Narração (TTS com timestamps ou mp3 importado)
  4. Cenas (tabela editável de prompts, seeds e efeitos)
  5. Imagens (folha de contato, 4 variantes, upscale e paralaxe)
  6. Montagem (preview ao vivo, render, mixagem −14 LUFS, mestre, celular e capa)
  7. Publicação (legenda, hashtags, Zernio, calendário)
- **Provedores plugáveis:**
  - LLM: Claude API (`claude-sonnet-5-5` / `claude-opus-5-5`);
  - imagens: fal.ai, OpenAI, Replicate ou SDXL local;
  - TTS: ElevenLabs;
  - transcrição: ElevenLabs STT, Whisper ou WhisperX local;
  - SFX: ElevenLabs Sound Effects.
- **Customização:** presets/temas exportáveis em JSON, com:
  - tipografia (importar fontes), estilo de legenda e palavras destacadas;
  - gancho, CTA e carimbos;
  - grade de cor, grão e paralaxe;
  - áudio e LUFS, logo/marca-d'água, formato (9:16, 1:1, 16:9);
  - modelos de roteiro e de postagem;
  - editor com prévia ao vivo.
- **Extras:** biblioteca de projetos e séries com numeração automática, fila de tarefas em segundo plano, estimativa de custo por vídeo, retomada a partir da etapa que falhou e logs.
- **Visual:** tema escuro cinematográfico (preto/grafite com âmbar e vermelho-carimbo), barra lateral e stepper com o player sempre visível.
- **Agentes ECC por fase:**

| Fase | Agentes e skills |
|---|---|
| Planejamento | `/ecc:plan-prd`, `planner`, `architect` (com ADRs) |
| Design | `gan-design` |
| MVP | `orch-build-mvp`, `tdd-guide` |
| Revisão | `code-reviewer`, `typescript-reviewer`, `react-reviewer`, `security-reviewer`, `silent-failure-hunter`, `a11y-architect` |
| Testes | `e2e-runner`, `windows-desktop-e2e` |
| Release | `deployment-patterns`, `github-ops` |
| Documentação | `doc-updater` |
| Avaliação final | `agent-evaluator` |

- **Critério de aceite:** recriar o vídeo do Pé Grande inteiro dentro do app, do tema até o agendamento, sem abrir o Claude Code.
- **Pontos de confirmação:** o plano, o layout (com screenshots), qualquer instalação, a criação do repositório (público ou privado; o repo privado exige token para o update) e cada publicação.
- **Assinatura de código:** sem certificado, o Windows mostra o aviso do SmartScreen. Comprar o certificado é decisão sua.

**API do Zernio** (confira os campos exatos em https://docs.zernio.com/platforms/tiktok)

| Ação | Endpoint e detalhes |
|---|---|
| Upload de mídia | `POST /v1/media/presign` (até 5 GB) ou URL do vídeo |
| Criar, agendar ou rascunho | `POST /v1/posts` com `mediaItems` (`type: "video"`), `platforms` (`platform: "tiktok"`, `accountId`) e `platformSpecificData` (privacidade, dueto/stitch, capa, aviso de IA) |
| Agendar ou rascunho | `scheduledFor` com data agenda; `null` cria rascunho |
| Status e edição | `GET /v1/posts/{id}` e `PUT /v1/posts/{id}` |

Limites: legenda de 2.200 caracteres e limite de posts por 24 h.

## 9. Como começar o projeto novo

1. Abra uma sessão nova do Claude Code numa pasta nova, por exemplo `HISTORIZE\historize-studio`, com o plugin ECC ativo.
2. Anexe este arquivo e diga o objetivo: um vídeo novo ou o app.
3. Para o app, peça para começar pelo PRD e pelo plano, e aprove antes de qualquer código.
4. O projeto `historize-video` continua sendo a **referência que funciona**. Não apague essa pasta.
