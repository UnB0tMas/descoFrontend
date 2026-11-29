import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ScreenLoadingService } from './screen-loading.service';

@Component({
  selector: 'app-screen-loading',
  standalone: true,
  templateUrl: './screen-loading.html',
  styleUrl: './screen-loading.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScreenLoadingComponent {
  readonly loadingService = inject(ScreenLoadingService);
}
