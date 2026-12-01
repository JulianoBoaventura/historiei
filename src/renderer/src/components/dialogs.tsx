import { create } from 'zustand';
import { useState } from 'react';
import { Button, Input, Modal } from './ui';

interface ConfirmOpts {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  /** Exige digitar esta palavra para confirmar (ações destrutivas). */
  typeToConfirm?: string;
}

interface DialogState {
  current: (ConfirmOpts & { resolve: (v: boolean) => void }) | null;
  open: (o: ConfirmOpts) => Promise<boolean>;
  close: (v: boolean) => void;
}

const useDialog = create<DialogState>((set, get) => ({
  current: null,
  open: (o) => new Promise<boolean>((resolve) => set({ current: { ...o, resolve } })),
  close: (v) => {
    get().current?.resolve(v);
    set({ current: null });
  },
}));

export const confirmDialog = (o: ConfirmOpts) => useDialog.getState().open(o);

export function DialogHost() {
  const { current, close } = useDialog();
  const [typed, setTyped] = useState('');
  if (!current) return null;
  const blocked = current.typeToConfirm ? typed.trim() !== current.typeToConfirm.trim() : false;
  const done = (v: boolean) => {
    setTyped('');
    close(v);
  };
  return (
    <Modal
      open
      onClose={() => done(false)}
      title={current.title}
      footer={
        <>
          <Button onClick={() => done(false)}>Cancelar</Button>
          <Button data-autofocus variant={current.danger ? 'danger' : 'primary'} disabled={blocked} onClick={() => done(true)}>
            {current.confirmLabel ?? 'Confirmar'}
          </Button>
        </>
      }
    >
      <p className="whitespace-pre-line text-sm text-muted">{current.message}</p>
      {current.typeToConfirm && (
        <div className="mt-4 space-y-1.5">
          <p className="text-xs text-muted">
            Digite <strong className="text-fg">{current.typeToConfirm}</strong> para confirmar:
          </p>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Confirmação" />
        </div>
      )}
    </Modal>
  );
}
