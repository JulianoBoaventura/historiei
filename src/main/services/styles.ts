import type { StyleCategory, StylePreset, StylePresetData } from '@shared/types';
import { findById, findMany, insertObj, updateObj, type TableSpec } from '../db/mapper';
import { get, run } from '../db/database';
import { newId, nowIso } from '../core/ids';
import { AppError, notFound } from '../core/errors';
import { log } from '../core/logger';
import { DEFAULT_TEXT_STYLE } from './settings';

const SPEC: TableSpec = { table: 'style_presets', json: ['data'], bool: ['builtin'] };

type Builtin = { id: string; name: string; category: StyleCategory; description: string; data: Partial<StylePresetData> };

const base = (over: Partial<StylePresetData>): StylePresetData => ({
  promptSuffix: '',
  negativePrompt: 'text, watermark, logo, signature, blurry, low quality, deformed hands, extra fingers',
  palette: '',
  finish: { grain: 0, vignette: 0, saturation: 1, contrast: 1, warmth: 0 },
  defaultCameraFx: 'zoom_in',
  captionStyle: 'word_by_word',
  textStyle: { ...DEFAULT_TEXT_STYLE },
  ...over,
});

/**
 * Estilos de fábrica. Usuário pode duplicar e editar; os de fábrica ficam
 * protegidos contra edição/exclusão para servirem de referência.
 */
export const BUILTIN_STYLES: Builtin[] = [
  {
    id: 'style_doc_cinematico',
    name: 'Documentário cinematográfico',
    category: 'realista',
    description: 'Realista e dramático, 35 mm, teal/âmbar, névoa e grão. Clima de thriller documental.',
    data: {
      promptSuffix: 'cinematic documentary photo, 35mm film, teal and amber color grade, volumetric fog, film grain, dramatic lighting, photorealistic',
      palette: 'teal e âmbar, sombras profundas',
      finish: { grain: 0.35, vignette: 0.35, saturation: 0.95, contrast: 1.1, warmth: 0.1 },
      textStyle: { ...DEFAULT_TEXT_STYLE, fontFamily: 'Inter', fontSize: 72, outlineWidth: 5 },
    },
  },
  {
    id: 'style_cartoon',
    name: 'Desenho animado (cartoon)',
    category: 'cartoon',
    description: 'Traço limpo, cores vivas, contornos marcados — estilo de série animada 2D.',
    data: {
      promptSuffix: '2D cartoon illustration, clean bold outlines, flat vibrant colors, expressive characters, animated series style',
      negativePrompt: 'photorealistic, photo, 3d render, text, watermark, blurry',
      palette: 'cores saturadas e alegres',
      finish: { grain: 0, vignette: 0, saturation: 1.15, contrast: 1.05, warmth: 0.05 },
      defaultCameraFx: 'pan_right',
      textStyle: { ...DEFAULT_TEXT_STYLE, fontFamily: 'Comic Neue', color: '#FFE45C', outlineWidth: 6 },
    },
  },
  {
    id: 'style_3d_animacao',
    name: 'Animação 3D',
    category: '3d',
    description: 'Visual de longa de animação 3D: personagens estilizados, iluminação suave e materiais ricos.',
    data: {
      promptSuffix: 'stylized 3D animation still, feature animation film look, soft global illumination, subsurface scattering, detailed materials, cinematic composition',
      negativePrompt: 'photo, 2d, flat, sketch, text, watermark, low poly, blurry',
      palette: 'cores quentes e suaves',
      finish: { grain: 0, vignette: 0.15, saturation: 1.1, contrast: 1.05, warmth: 0.1 },
    },
  },
  {
    id: 'style_anime',
    name: 'Anime',
    category: 'anime',
    description: 'Estilo de anime japonês: céus detalhados, cel shading e luz dramática.',
    data: {
      promptSuffix: 'anime style illustration, cel shading, detailed background art, dramatic sky, vibrant lighting, high quality anime key visual',
      negativePrompt: 'photorealistic, 3d render, western cartoon, text, watermark, blurry, extra limbs',
      palette: 'azuis e rosas luminosos',
      finish: { grain: 0, vignette: 0.1, saturation: 1.15, contrast: 1.05, warmth: 0 },
    },
  },
  {
    id: 'style_aquarela',
    name: 'Aquarela',
    category: 'pintura',
    description: 'Pintura em aquarela com texturas de papel, bordas suaves e tons delicados.',
    data: {
      promptSuffix: 'watercolor painting, soft bleeding edges, paper texture, delicate washes, hand-painted illustration',
      negativePrompt: 'photo, 3d, harsh lines, text, watermark',
      palette: 'pastéis suaves',
      finish: { grain: 0.1, vignette: 0.1, saturation: 0.95, contrast: 0.95, warmth: 0.05 },
      defaultCameraFx: 'pan_up',
    },
  },
  {
    id: 'style_pintura_oleo',
    name: 'Pintura a óleo clássica',
    category: 'pintura',
    description: 'Pinceladas visíveis e iluminação de mestres clássicos (chiaroscuro).',
    data: {
      promptSuffix: 'classical oil painting, visible brush strokes, chiaroscuro lighting, rich pigments, museum masterpiece',
      negativePrompt: 'photo, 3d render, cartoon, text, watermark',
      palette: 'ocres, dourados e sombras profundas',
      finish: { grain: 0.15, vignette: 0.3, saturation: 1, contrast: 1.1, warmth: 0.2 },
    },
  },
  {
    id: 'style_stop_motion',
    name: 'Stop-motion / massinha',
    category: '3d',
    description: 'Personagens de massinha e cenários artesanais em miniatura.',
    data: {
      promptSuffix: 'claymation stop-motion style, handmade plasticine characters, miniature set, tactile textures, soft studio lighting',
      negativePrompt: 'photo of real people, 2d, flat, text, watermark',
      finish: { grain: 0.05, vignette: 0.15, saturation: 1.05, contrast: 1, warmth: 0.1 },
    },
  },
  {
    id: 'style_pixel_art',
    name: 'Pixel art retrô',
    category: 'retro',
    description: 'Estética de videogame 16-bit.',
    data: {
      promptSuffix: '16-bit pixel art, retro video game scene, limited color palette, crisp pixels',
      negativePrompt: 'blurry, smooth gradients, photo, 3d render, text, watermark',
      finish: { grain: 0, vignette: 0, saturation: 1.1, contrast: 1.05, warmth: 0 },
      defaultCameraFx: 'pan_right',
      textStyle: { ...DEFAULT_TEXT_STYLE, fontFamily: 'Press Start 2P', fontSize: 40 },
    },
  },
  {
    id: 'style_noir',
    name: 'Noir preto e branco',
    category: 'retro',
    description: 'Filme noir dos anos 40: alto contraste, sombras de persiana, chuva e fumaça.',
    data: {
      promptSuffix: 'film noir, black and white photography, high contrast, venetian blind shadows, rain, smoke, 1940s',
      negativePrompt: 'color, cartoon, text, watermark',
      palette: 'preto e branco',
      finish: { grain: 0.45, vignette: 0.45, saturation: 0, contrast: 1.25, warmth: 0 },
    },
  },
  {
    id: 'style_quadrinhos',
    name: 'Histórias em quadrinhos',
    category: 'ilustracao',
    description: 'Arte de HQ com retícula, tinta nanquim e cores chapadas.',
    data: {
      promptSuffix: 'comic book art, ink linework, halftone dots, bold flat colors, dynamic composition',
      negativePrompt: 'photo, 3d render, blurry, text, watermark, speech bubbles',
      finish: { grain: 0, vignette: 0.1, saturation: 1.15, contrast: 1.15, warmth: 0 },
      defaultCameraFx: 'shake',
    },
  },
  {
    id: 'style_livro_infantil',
    name: 'Livro infantil',
    category: 'ilustracao',
    description: 'Ilustração acolhedora de livro infantil, formas arredondadas e cores suaves.',
    data: {
      promptSuffix: "children's picture book illustration, warm cozy colors, rounded friendly shapes, gouache texture, whimsical",
      negativePrompt: 'scary, gore, photo, text, watermark',
      finish: { grain: 0.05, vignette: 0.05, saturation: 1.05, contrast: 0.95, warmth: 0.15 },
    },
  },
  {
    id: 'style_cyberpunk',
    name: 'Cyberpunk neon',
    category: 'experimental',
    description: 'Cidade futurista, neon roxo e azul, chuva e reflexos.',
    data: {
      promptSuffix: 'cyberpunk cityscape, neon purple and blue lights, rain-soaked streets, reflections, futuristic, cinematic',
      negativePrompt: 'daylight, rustic, text, watermark, blurry',
      palette: 'roxo, azul e magenta neon',
      finish: { grain: 0.15, vignette: 0.3, saturation: 1.15, contrast: 1.1, warmth: -0.15 },
    },
  },
];

export function ensureBuiltinStyles(): void {
  const now = nowIso();
  for (const b of BUILTIN_STYLES) {
    const exists = get<{ id: string }>('SELECT id FROM style_presets WHERE id = ?', b.id);
    const data = JSON.stringify(base(b.data));
    if (!exists) {
      run(
        'INSERT INTO style_presets (id, name, category, description, builtin, data, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)',
        b.id, b.name, b.category, b.description, data, now, now,
      );
    } else {
      // Mantém estilos de fábrica atualizados com a versão do app.
      run('UPDATE style_presets SET name = ?, category = ?, description = ?, data = ? WHERE id = ? AND builtin = 1', b.name, b.category, b.description, data, b.id);
    }
  }
}

export function listStyles(): StylePreset[] {
  return findMany<StylePreset>(SPEC, 'ORDER BY builtin DESC, name COLLATE NOCASE');
}

export function getStyle(id: string): StylePreset {
  const s = findById<StylePreset>(SPEC, id);
  if (!s) throw notFound('Estilo');
  return s;
}

export function saveStyle(input: { id?: string; name: string; category: StyleCategory; description: string; data: StylePresetData }): StylePreset {
  const now = nowIso();
  if (input.id) {
    const cur = getStyle(input.id);
    if (cur.builtin) throw new AppError('FORBIDDEN', 'Estilos de fábrica não podem ser editados.', { hint: 'Use "Duplicar" e edite a cópia.' });
    updateObj(SPEC, input.id, { name: input.name, category: input.category, description: input.description, data: input.data, updatedAt: now });
    log({ category: 'settings', action: 'style.update', source: 'user', status: 'ok', message: `Estilo atualizado: ${input.name}` });
    return getStyle(input.id);
  }
  const s: StylePreset = { id: newId('style_'), name: input.name, category: input.category, description: input.description, builtin: false, data: input.data, createdAt: now, updatedAt: now };
  insertObj(SPEC, s as unknown as Record<string, unknown>);
  log({ category: 'settings', action: 'style.create', source: 'user', status: 'ok', message: `Estilo criado: ${input.name}` });
  return s;
}

export function duplicateStyle(id: string): StylePreset {
  const s = getStyle(id);
  return saveStyle({ name: `${s.name} (cópia)`, category: s.builtin ? s.category : s.category, description: s.description, data: s.data });
}

export function deleteStyle(id: string): void {
  const s = getStyle(id);
  if (s.builtin) throw new AppError('FORBIDDEN', 'Estilos de fábrica não podem ser excluídos.');
  run('DELETE FROM style_presets WHERE id = ?', id);
  run('UPDATE projects SET style_id = NULL WHERE style_id = ?', id);
  run('UPDATE scenes SET style_id = NULL WHERE style_id = ?', id);
  log({ level: 'warn', category: 'settings', action: 'style.delete', source: 'user', status: 'ok', message: `Estilo excluído: ${s.name}` });
}

export const STYLE_EXPORT_FORMAT = 'historiei.styles.v1';

export function exportStyles(ids: string[]): string {
  const styles = ids.map(getStyle).map(({ name, category, description, data }) => ({ name, category, description, data }));
  return JSON.stringify({ format: STYLE_EXPORT_FORMAT, exportedAt: nowIso(), styles }, null, 2);
}

/** Monta o prompt final: CENA primeiro, personagem curto, estilo no fim (lição do CLIP/77 tokens). */
export function composeImagePrompt(scenePrompt: string, characterBits: string[], style: StylePreset | null): string {
  const parts = [scenePrompt.trim()];
  if (characterBits.length) parts.push(characterBits.join('; '));
  if (style?.data.promptSuffix) parts.push(style.data.promptSuffix);
  return parts.filter(Boolean).join(', ');
}
