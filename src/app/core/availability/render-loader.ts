import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, inject, input, OnDestroy, viewChild } from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { faLeaf } from '@fortawesome/free-solid-svg-icons';
import { ThemeService } from '../ui/theme.service';

@Component({
  selector: 'app-render-loader',
  standalone: true,
  imports: [FaIconComponent],
  templateUrl: './render-loader.html',
  styleUrl: './render-loader.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RenderLoaderComponent implements AfterViewInit, OnDestroy {
  readonly theme = inject(ThemeService);
  readonly brandIcon = faLeaf;
  readonly reconnecting = input<boolean>(false);
  private readonly modal = viewChild.required<ElementRef<HTMLDialogElement>>('modal');
  private dialog: HTMLDialogElement | null = null;

  ngAfterViewInit(): void {
    const dialog = this.modal().nativeElement;
    this.dialog = dialog;
    // Top layer: bloquea incluso ventanas de diálogo que ya estaban abiertas.
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  ngOnDestroy(): void {
    const dialog = this.dialog;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
  }
}
