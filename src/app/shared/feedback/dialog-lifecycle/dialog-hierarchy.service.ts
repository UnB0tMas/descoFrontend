import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { DestroyRef, Injectable, PLATFORM_ID, inject } from '@angular/core';

const LOWER_CLASS = 'desco-modal-underlay';

/** El navegador conserva el top layer, bloqueo de interacción y restauración de foco.
 * La jerarquía visual explícita cubre también los diálogos nativos de módulos históricos. */
@Injectable({ providedIn: 'root' })
export class DialogHierarchyService {
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly destroyRef = inject(DestroyRef);
  private observer: MutationObserver | null = null;
  private order: HTMLDialogElement[] = [];

  start(): void {
    if (!this.browser || this.observer || typeof MutationObserver === 'undefined') return;
    const root = this.document.documentElement;
    if (!root) return;
    const sync = (records: MutationRecord[] = []): void => {
      const modal = (element: HTMLDialogElement): boolean => element.isConnected && element.matches(':modal');
      // Un diálogo cerrado y reabierto vuelve al último nivel, aunque conserve el mismo nodo.
      for (const record of records) {
        if (record.type !== 'attributes' || !(record.target instanceof HTMLDialogElement)) continue;
        const dialog = record.target;
        if (record.oldValue === null && modal(dialog)) {
          this.order = this.order.filter(item => item !== dialog);
          this.order.push(dialog);
        }
      }
      const active = Array.from(this.document.querySelectorAll<HTMLDialogElement>('dialog:modal'));
      for (const dialog of this.order) {
        if (!modal(dialog)) dialog.classList.remove(LOWER_CLASS);
      }
      this.order = this.order.filter(modal);
      for (const dialog of active) if (!this.order.includes(dialog)) this.order.push(dialog);
      const top = this.order[this.order.length - 1];
      for (const dialog of this.order) dialog.classList.toggle(LOWER_CLASS, dialog !== top);
    };
    // Los diálogos se cierran únicamente mediante acciones explícitas (botones o flujo exitoso).
    // cancel no burbujea; captura impide que un manejador histórico cierre con Escape.
    const preventImplicitClose = (event: Event): void => {
      const target = event.target;
      if (target instanceof HTMLDialogElement && target.matches(':modal')) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    this.document.addEventListener('cancel', preventImplicitClose, true);
    this.observer = new MutationObserver(records => sync(records));
    this.observer.observe(root, { subtree: true, childList: true, attributes: true,
      attributeFilter: ['open'], attributeOldValue: true });
    sync();
    this.destroyRef.onDestroy(() => {
      this.document.removeEventListener('cancel', preventImplicitClose, true);
      this.observer?.disconnect();
      this.observer = null;
      for (const dialog of this.order) dialog.classList.remove(LOWER_CLASS);
      this.order = [];
    });
  }
}
