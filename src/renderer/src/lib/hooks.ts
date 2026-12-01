import { useCallback, useEffect, useRef, useState } from 'react';
import type { StylePreset } from '@shared/types';
import { api } from './api';
import { reportError } from '../store/app';

/** Carrega dados assíncronos com estado de loading/erro e recarga manual. */
export function useLoad<T>(loader: () => Promise<T>, deps: unknown[], initial: T) {
  const [data, setData] = useState<T>(initial);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const reload = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const d = await loader();
      if (my === seq.current) setData(d);
    } catch (err) {
      if (my === seq.current) setError((err as Error).message);
    } finally {
      if (my === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { data, setData, loading, error, reload };
}

export function useStyles() {
  return useLoad(() => api<StylePreset[]>('styles.list'), [], [] as StylePreset[]);
}

/**
 * Salvamento automático com debounce. Chama `save` após `delay` ms sem mudanças.
 * Retorna o estado ("idle" | "pending" | "saving" | "saved" | "error") e `flush` para salvar já.
 */
export function useAutosave<T>(value: T, save: (v: T) => Promise<void>, delay = 900, enabled = true) {
  const [state, setState] = useState<'idle' | 'pending' | 'saving' | 'saved' | 'error'>('idle');
  const first = useRef(true);
  const latest = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  latest.current = value;

  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    setState('saving');
    try {
      await saveRef.current(latest.current);
      setState('saved');
    } catch (err) {
      setState('error');
      reportError(err, 'Não foi possível salvar');
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    if (first.current) {
      first.current = false;
      return;
    }
    setState('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), delay);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, enabled]);

  /** Reinicia o controle (ao trocar de documento), sem salvar. */
  const reset = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    first.current = true;
    setState('idle');
  }, []);

  return { state, flush, reset };
}

export function saveStateLabel(s: 'idle' | 'pending' | 'saving' | 'saved' | 'error'): string {
  return { idle: '', pending: 'Alterações não salvas…', saving: 'Salvando…', saved: 'Salvo', error: 'Erro ao salvar' }[s];
}

export const CAMERA_FX_LABEL: Record<string, string> = {
  none: 'Sem movimento',
  zoom_in: 'Zoom in',
  zoom_out: 'Zoom out',
  pan_left: 'Pan para a esquerda',
  pan_right: 'Pan para a direita',
  pan_up: 'Pan para cima',
  pan_down: 'Pan para baixo',
  shake: 'Tremor de câmera',
};

export const STYLE_CATEGORY_LABEL: Record<string, string> = {
  realista: 'Realista',
  cartoon: 'Cartoon / desenho',
  anime: 'Anime',
  '3d': 'Animação 3D',
  ilustracao: 'Ilustração',
  pintura: 'Pintura',
  retro: 'Retrô',
  experimental: 'Experimental',
  custom: 'Personalizado',
};
