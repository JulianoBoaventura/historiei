import { useState } from 'react';
import type { Asset } from '@shared/types';
import { Badge, Button, Modal, cx } from './ui';
import { MediaThumb } from './common';

/** Seleção de mídias do projeto (com ordem de seleção e limite). */
export function AssetPicker({ assets, selected, max, onClose, onConfirm, title = 'Escolher imagens' }: { assets: Asset[]; selected: string[]; max: number; onClose: () => void; onConfirm: (ids: string[]) => void; title?: string }) {
  const [sel, setSel] = useState<string[]>(selected);
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      width="max-w-3xl"
      footer={
        <>
          <span className="mr-auto self-center text-xs text-muted">
            {sel.length} de até {max}
          </span>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => onConfirm(sel)}>
            Confirmar
          </Button>
        </>
      }
    >
      {assets.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma imagem no projeto. Gere ou importe imagens primeiro.</p>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {assets.map((a) => {
            const on = sel.includes(a.id);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setSel(on ? sel.filter((x) => x !== a.id) : sel.length < max ? [...sel, a.id] : sel)}
                className={cx('relative aspect-square overflow-hidden rounded-lg border-2', on ? 'border-accent' : 'border-transparent')}
                title={a.title}
              >
                <MediaThumb asset={a} />
                {on && <Badge tone="accent" className="absolute left-1 top-1">{sel.indexOf(a.id) + 1}</Badge>}
              </button>
            );
          })}
        </div>
      )}
    </Modal>
  );
}
