# Desempenho do motor de render

Medido em 01/12/2026 no PC de referência (AMD Ryzen 7 5700X 8C/16T, 16 GB, RTX 3060 Ti, SSD NVMe, FFmpeg 9.1 full),
com timelines sintéticas iguais às da montagem automática: 1080×1920, 30 fps, uma imagem a cada 4 s com movimento de câmera,
narração, trilha, legendas palavra a palavra e o estilo "Documentário cinematográfico" (grão, vinheta, cor, calor).

| Vídeo | Versão 0.1.0 (um FFmpeg, CPU) | Nova, só CPU (x264 medium) | Nova, GPU (NVENC) |
|---|---|---|---|
| 1 min | 57 s | 32 s | 17 s |
| 3 min | 2 min 51 s | 1 min 36 s | 39 s |
| 5 min | falha (linha de comando > 32.767 caracteres) | 2 min 41 s | 59 s |
| 15 min | falha | ~8 min (estimado, 0,54× tempo real) | 2 min 54 s |
| 30 min | falha | ~16 min (estimado) | 5 min 48 s |

RAM por processo FFmpeg: 0.1.0 crescia com a duração (1,9 GB em 1 min, 3,1 GB em 3 min); a nova fica em ~1,5 GB (CPU) ou ~1 GB (GPU) em qualquer duração.

## O que mudou

1. **Render em trechos** (`planSegments`/`buildRenderPlan`/`executePlan` em `src/main/services/render.ts`): a timeline é cortada em
   trechos de ~30 s entre cenas; cada trecho é um FFmpeg só com as cenas dele, o áudio é mixado à parte e tudo é unido por cópia.
   Resolve o limite de linha de comando do Windows, a memória crescente e permite rodar trechos em paralelo.
2. **Encoder por GPU** (Configurações → Mídia → Velocidade do render): automático testa NVENC, Quick Sync e AMF e volta para a CPU se a GPU falhar.
3. **Calor do estilo** via `lutyuv` em vez de `colorbalance`, que sozinho consumia ~70% do tempo dos filtros.

## Como medir de novo

```
npm run bench:render -- --durs=60,180,300 --out=C:\bench
```

Gera mídia sintética, monta os planos com o código do app e mede CPU (medium), CPU rápida (veryfast) e cada GPU que funcionar.
Resultados em `<out>/planos/resultados.json` (`xTempoReal` = tempo de render ÷ duração do vídeo).
