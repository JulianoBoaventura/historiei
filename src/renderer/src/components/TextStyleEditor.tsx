import type { TextStyle } from '@shared/types';
import { Field, Input, Select, Toggle } from './ui';

export const FONT_CHOICES = ['Inter', 'Arial', 'Arial Black', 'Impact', 'Segoe UI', 'Bahnschrift', 'Georgia', 'Times New Roman', 'Courier New', 'Comic Sans MS', 'Verdana', 'Trebuchet MS'];

/** Editor de estilo de texto/legenda (fonte, tamanho, cores, contorno, destaque, posição). */
export function TextStyleEditor({ value, onChange, disabled }: { value: TextStyle; onChange: (v: TextStyle) => void; disabled?: boolean }) {
  const set = <K extends keyof TextStyle>(k: K, v: TextStyle[K]) => onChange({ ...value, [k]: v });
  return (
    <fieldset disabled={disabled} className="grid grid-cols-2 gap-3 disabled:opacity-70">
      <Field label="Fonte" hint="Precisa estar instalada no Windows para o render.">
        <Input list="historiei-fonts" value={value.fontFamily} onChange={(e) => set('fontFamily', e.target.value)} />
        <datalist id="historiei-fonts">
          {FONT_CHOICES.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </Field>
      <Field label={`Tamanho (${value.fontSize}px em 1080p)`}>
        <input type="range" min={20} max={160} value={value.fontSize} onChange={(e) => set('fontSize', Number(e.target.value))} className="accent-[var(--c-accent)]" />
      </Field>
      <Field label="Cor do texto">
        <ColorInput value={value.color} onChange={(v) => set('color', v)} />
      </Field>
      <Field label="Cor de destaque (números e *palavras*)">
        <ColorInput value={value.highlightColor ?? '#FFD400'} onChange={(v) => set('highlightColor', v)} />
      </Field>
      <Field label="Cor do contorno">
        <ColorInput value={value.outlineColor} onChange={(v) => set('outlineColor', v)} />
      </Field>
      <Field label={`Contorno (${value.outlineWidth}px)`}>
        <input type="range" min={0} max={12} value={value.outlineWidth} onChange={(e) => set('outlineWidth', Number(e.target.value))} className="accent-[var(--c-accent)]" />
      </Field>
      <Field label="Posição">
        <Select value={value.position} onChange={(e) => set('position', e.target.value as TextStyle['position'])}>
          <option value="top">Topo</option>
          <option value="middle">Meio</option>
          <option value="bottom">Base</option>
        </Select>
      </Field>
      <Field label="Alinhamento">
        <Select value={value.align} onChange={(e) => set('align', e.target.value as TextStyle['align'])}>
          <option value="left">Esquerda</option>
          <option value="center">Centro</option>
          <option value="right">Direita</option>
        </Select>
      </Field>
      <div className="col-span-2 flex flex-wrap gap-6">
        <Toggle checked={value.shadow} onChange={(v) => set('shadow', v)} label="Sombra" disabled={disabled} />
        <Toggle checked={!!value.uppercase} onChange={(v) => set('uppercase', v)} label="CAIXA ALTA" disabled={disabled} />
      </div>
    </fieldset>
  );
}

function ColorInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-2">
      <input type="color" aria-label="Cor" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff'} onChange={(e) => onChange(e.target.value.toUpperCase())} className="h-9 w-10 cursor-pointer rounded border border-line bg-transparent" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono text-xs" maxLength={9} />
    </div>
  );
}

/** Pré-visualização aproximada da legenda (o render final usa libass/FFmpeg). */
export function CaptionPreview({ style, text, background, aspect = '9 / 16', className }: { style: TextStyle; text: string; background?: string; aspect?: string; className?: string }) {
  const scale = 0.28;
  const parts = text.split(/(\*[^*]+\*|\d[\d.,%]*)/g).filter(Boolean);
  const shadow = [
    style.outlineWidth > 0 &&
      Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        const w = Math.max(1, style.outlineWidth * scale);
        return `${(Math.cos(a) * w).toFixed(1)}px ${(Math.sin(a) * w).toFixed(1)}px 0 ${style.outlineColor}`;
      }).join(','),
    style.shadow && `2px 3px 4px rgba(0,0,0,.6)`,
  ]
    .filter(Boolean)
    .join(',');
  return (
    <div
      className={`relative flex overflow-hidden rounded-lg ${className ?? ''}`}
      style={{
        aspectRatio: aspect,
        background: background ?? 'linear-gradient(160deg,#1d2b3a,#3b2a1a)',
        alignItems: style.position === 'top' ? 'flex-start' : style.position === 'middle' ? 'center' : 'flex-end',
        justifyContent: style.align === 'left' ? 'flex-start' : style.align === 'right' ? 'flex-end' : 'center',
        padding: '12% 8%',
      }}
    >
      <span
        style={{
          fontFamily: `'${style.fontFamily}', sans-serif`,
          fontSize: `${Math.max(8, style.fontSize * scale)}px`,
          color: style.color,
          fontWeight: 800,
          textShadow: shadow,
          textAlign: style.align,
          textTransform: style.uppercase ? 'uppercase' : 'none',
          lineHeight: 1.15,
        }}
      >
        {parts.map((p, i) => {
          const hl = /^\*.+\*$/.test(p) || /^\d/.test(p);
          return (
            <span key={i} style={hl ? { color: style.highlightColor ?? '#FFD400' } : undefined}>
              {p.replace(/^\*|\*$/g, '')}
            </span>
          );
        })}
      </span>
    </div>
  );
}
