import { Injectable, signal } from '@angular/core';

export interface Toast { id: number; kind: 'success' | 'error' | 'info'; text: string; }
export interface ConfirmRequest { title: string; message: string; confirmLabel: string; danger: boolean; resolve: (ok: boolean) => void; }

/** Feedback visual (toasts) e diálogo de confirmação para ações destrutivas. */
@Injectable({ providedIn: 'root' })
export class UiService {
  readonly toasts = signal<Toast[]>([]);
  readonly confirmation = signal<ConfirmRequest | null>(null);
  private nextId = 1;

  success(text: string) { this.push('success', text); }
  error(text: string) { this.push('error', text, 7000); }
  info(text: string) { this.push('info', text); }

  dismiss(id: number) { this.toasts.update(list => list.filter(t => t.id !== id)); }

  confirm(message: string, options: { title?: string; confirmLabel?: string; danger?: boolean } = {}): Promise<boolean> {
    return new Promise(resolve => {
      this.confirmation()?.resolve(false);
      this.confirmation.set({
        title: options.title ?? 'Confirmar ação', message, confirmLabel: options.confirmLabel ?? 'Confirmar',
        danger: options.danger ?? false,
        resolve: ok => { this.confirmation.set(null); resolve(ok); }
      });
    });
  }

  private push(kind: Toast['kind'], text: string, ttl = 4000) {
    const id = this.nextId++;
    this.toasts.update(list => [...list, { id, kind, text }]);
    setTimeout(() => this.dismiss(id), ttl);
  }
}
