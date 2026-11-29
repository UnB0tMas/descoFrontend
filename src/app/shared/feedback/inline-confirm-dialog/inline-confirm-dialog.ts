import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, ViewChild, input, output } from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faTriangleExclamation, faXmark } from '@fortawesome/free-solid-svg-icons';

/** Confirmación reutilizable con prioridad nativa y restauración de foco. */
@Component({
  selector: 'app-inline-confirm-dialog',
  standalone: true,
  imports: [FaIconComponent],
  templateUrl: './inline-confirm-dialog.html',
  styleUrl: './inline-confirm-dialog.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InlineConfirmDialogComponent implements OnDestroy {
  @ViewChild('dialog', { static: true }) private dialogRef!: ElementRef<HTMLDialogElement>;
  private static nextId = 0;
  readonly messageId = `inline-confirm-message-${++InlineConfirmDialogComponent.nextId}`;

  readonly title = input.required<string>();
  readonly message = input.required<string>();
  readonly confirmLabel = input('Confirmar');
  readonly cancelLabel = input('Volver');
  readonly tone = input<'warning' | 'primary'>('primary');
  readonly confirmed = output<void>();
  readonly cancelled = output<void>();
  readonly iconWarning = faTriangleExclamation;
  readonly iconClose = faXmark;

  constructor() {
    afterNextRender(() => {
      const dialog = this.dialogRef.nativeElement;
      if (dialog.isConnected && !dialog.open) dialog.showModal();
    });
  }

  onCancel(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.cancel();
  }

  cancel(): void {
    this.closeDialog();
    this.cancelled.emit();
  }

  confirm(): void {
    this.closeDialog();
    this.confirmed.emit();
  }

  ngOnDestroy(): void {
    this.closeDialog();
  }

  private closeDialog(): void {
    const dialog = this.dialogRef?.nativeElement;
    if (dialog?.open) dialog.close();
  }
}
