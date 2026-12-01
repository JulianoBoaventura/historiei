import OpenAI, { toFile } from 'openai';
import { GoogleGenAI } from '@google/genai';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { ModelInfo } from '@shared/types';
import { AppError } from '../../core/errors';
import { requireCredential } from '../../services/credentials';

export interface ImageRequest {
  model: string;
  prompt: string;
  negativePrompt?: string;
  size?: string;
  aspectRatio?: string;
  quality?: string;
  n: number;
  /** Arquivos locais de referência (consistência de personagem), quando o provedor suportar. */
  referenceFiles: Array<{ path: string; mime: string }>;
  signal?: AbortSignal;
}

export interface GeneratedImage {
  data: Buffer;
  ext: 'png' | 'jpeg' | 'webp';
  revisedPrompt?: string;
}

export interface ImageResult {
  images: GeneratedImage[];
  usage?: { inputTokens?: number; outputTokens?: number };
  notes: string[];
}

export interface ImageProvider {
  id: string;
  supportsNegativePrompt: boolean;
  supportsReferences: boolean;
  suggestedModels(): Promise<ModelInfo[]>;
  generate(req: ImageRequest): Promise<ImageResult>;
}

/* --------------------------------- OpenAI --------------------------------- */

/** Modelos de imagem segundo os tipos do SDK oficial openai (ImageModel). A disponibilidade depende da conta. */
const OPENAI_IMAGE_MODELS = ['gpt-image-2', 'gpt-image-1.5', 'gpt-image-1', 'gpt-image-1-mini', 'dall-e-3', 'dall-e-2'];

function openaiImageProvider(): ImageProvider {
  const client = new OpenAI({ apiKey: requireCredential('openai'), maxRetries: 1, timeout: 5 * 60_000 });
  return {
    id: 'openai',
    supportsNegativePrompt: false,
    supportsReferences: true,
    async suggestedModels() {
      const visible = new Set<string>();
      try {
        for await (const m of client.models.list()) if (/image|dall-e/i.test(m.id)) visible.add(m.id);
      } catch {
        /* sem listagem: usa sugestões do SDK */
      }
      const ids = visible.size ? [...visible] : OPENAI_IMAGE_MODELS;
      return ids.sort().map((id) => ({ id, label: id }));
    },
    async generate(req) {
      const notes: string[] = [];
      if (req.negativePrompt) notes.push('A OpenAI não aceita prompt negativo; ele foi incorporado como instrução "evitar".');
      const prompt = req.negativePrompt ? `${req.prompt}\n\nAvoid: ${req.negativePrompt}` : req.prompt;
      const isDalle = req.model.startsWith('dall-e');
      const common = {
        model: req.model,
        prompt,
        n: req.n,
        ...(req.size ? { size: req.size as '1024x1024' } : {}),
        ...(req.quality ? { quality: req.quality as 'high' } : {}),
        ...(isDalle ? { response_format: 'b64_json' as const } : {}),
      };
      let res: OpenAI.Images.ImagesResponse;
      if (req.referenceFiles.length && !isDalle) {
        const files = await Promise.all(req.referenceFiles.map((f) => toFile(readFileSync(f.path), basename(f.path), { type: f.mime })));
        res = await client.images.edit({ ...common, image: files }, { signal: req.signal });
        notes.push(`${files.length} imagem(ns) de referência enviada(s) ao provedor.`);
      } else {
        if (req.referenceFiles.length) notes.push('Este modelo não aceita imagens de referência; geração feita só com o texto.');
        res = (await client.images.generate(common, { signal: req.signal })) as OpenAI.Images.ImagesResponse;
      }
      const images: GeneratedImage[] = [];
      for (const d of res.data ?? []) {
        if (d.b64_json) images.push({ data: Buffer.from(d.b64_json, 'base64'), ext: 'png', revisedPrompt: d.revised_prompt ?? undefined });
      }
      if (!images.length) throw new AppError('PROVIDER_ERROR', 'O provedor não retornou imagens.');
      const u = res.usage as { input_tokens?: number; output_tokens?: number } | undefined;
      return { images, notes, usage: u ? { inputTokens: u.input_tokens, outputTokens: u.output_tokens } : undefined };
    },
  };
}

/* --------------------------------- Gemini --------------------------------- */

function geminiImageProvider(): ImageProvider {
  const ai = new GoogleGenAI({ apiKey: requireCredential('gemini') });
  return {
    id: 'gemini',
    supportsNegativePrompt: true,
    supportsReferences: true,
    async suggestedModels() {
      const out: ModelInfo[] = [];
      const pager = await ai.models.list({ config: { pageSize: 100 } });
      for await (const m of pager) {
        const id = (m.name ?? '').replace(/^models\//, '');
        // Somente modelos cujo nome indica saída de imagem (Imagen ou variantes "image").
        if (/imagen|image/i.test(id)) out.push({ id, label: m.displayName || id, capabilities: m.supportedActions });
      }
      return out;
    },
    async generate(req) {
      const notes: string[] = [];
      if (req.model.startsWith('imagen')) {
        if (req.referenceFiles.length) notes.push('Modelos Imagen não usam imagens de referência nesta integração.');
        const r = await ai.models.generateImages({
          model: req.model,
          prompt: req.prompt,
          config: {
            numberOfImages: req.n,
            ...(req.aspectRatio ? { aspectRatio: req.aspectRatio } : {}),
            ...(req.negativePrompt ? { negativePrompt: req.negativePrompt } : {}),
            abortSignal: req.signal,
          },
        });
        const images = (r.generatedImages ?? [])
          .map((g) => g.image?.imageBytes)
          .filter((b): b is string => Boolean(b))
          .map((b) => ({ data: Buffer.from(b, 'base64'), ext: 'png' as const }));
        if (!images.length) throw new AppError('PROVIDER_ERROR', 'O provedor não retornou imagens (o conteúdo pode ter sido filtrado).');
        return { images, notes };
      }
      const images: GeneratedImage[] = [];
      let usage: ImageResult['usage'];
      for (let i = 0; i < req.n; i++) {
        const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = req.referenceFiles.map((f) => ({
          inlineData: { mimeType: f.mime, data: readFileSync(f.path).toString('base64') },
        }));
        parts.push({ text: req.negativePrompt ? `${req.prompt}\n\nAvoid: ${req.negativePrompt}` : req.prompt });
        const r = await ai.models.generateContent({
          model: req.model,
          contents: [{ role: 'user', parts }],
          config: {
            responseModalities: ['IMAGE', 'TEXT'],
            ...(req.aspectRatio ? { imageConfig: { aspectRatio: req.aspectRatio } } : {}),
            abortSignal: req.signal,
          },
        });
        for (const p of r.candidates?.[0]?.content?.parts ?? []) {
          const data = p.inlineData?.data;
          if (data) images.push({ data: Buffer.from(data, 'base64'), ext: p.inlineData?.mimeType === 'image/jpeg' ? 'jpeg' : 'png' });
        }
        if (r.usageMetadata) usage = { inputTokens: (usage?.inputTokens ?? 0) + (r.usageMetadata.promptTokenCount ?? 0), outputTokens: (usage?.outputTokens ?? 0) + (r.usageMetadata.candidatesTokenCount ?? 0) };
      }
      if (req.referenceFiles.length) notes.push(`${req.referenceFiles.length} imagem(ns) de referência enviada(s) ao provedor.`);
      if (!images.length) throw new AppError('PROVIDER_ERROR', 'O modelo não retornou imagem. Verifique se o modelo escolhido gera imagens.');
      return { images, notes, usage };
    },
  };
}

const factories: Record<string, () => ImageProvider> = { openai: openaiImageProvider, gemini: geminiImageProvider };
let overrides: Record<string, () => ImageProvider> = {};

export function getImageProvider(id: string): ImageProvider {
  const f = overrides[id] ?? factories[id];
  if (!f) throw new AppError('UNSUPPORTED', `Provedor de imagem não suportado: ${id}`);
  return f();
}

export function imageProviderIds(): string[] {
  return Object.keys(factories);
}

export function registerImageProviderForTesting(id: string, f: (() => ImageProvider) | null): void {
  if (f) overrides[id] = f;
  else delete overrides[id];
}
export function resetImageProvidersForTesting(): void {
  overrides = {};
}
