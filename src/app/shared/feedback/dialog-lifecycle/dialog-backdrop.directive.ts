import { Directive } from '@angular/core';

/** Marcador histórico: el backdrop no cierra el diálogo. Los botones conservan sus handlers. */
@Directive({
  selector: 'dialog[appDialogBackdrop]',
  standalone: true,
})
export class DialogBackdropDirective {}
