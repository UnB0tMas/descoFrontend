import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

export interface SearchableSelectOption {
  id: number;
  label: string;
  searchText?: string;
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

@Component({
  selector: 'app-searchable-select',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [':host { display:block; min-width:0; } .searchable-select-fields { display:grid; gap:.75rem; }'],
  template: `
    <div class="searchable-select-fields">
      <div class="admin-field">
      <label [attr.for]="fieldId() + '-search'">{{ searchLabel() }}</label>
      <input [id]="fieldId() + '-search'" class="admin-input" type="search"
        [value]="query()" [disabled]="disabled()" placeholder="Buscar por nombre o código"
        (input)="query.set($any($event.target).value)" (keydown.enter)="$event.preventDefault()" />
      </div>
      <div class="admin-field">
      <label [attr.for]="fieldId()">{{ label() }}</label>
      <select [id]="fieldId()" class="admin-select" [value]="selectedId()" [disabled]="disabled()"
        (change)="selectedIdChange.emit(+$any($event.target).value)">
        <option value="0">{{ emptyLabel() }}</option>
        @for (option of filtered(); track option.id) {
          <option [value]="option.id" [selected]="option.id === selectedId()">{{ option.label }}</option>
        }
      </select>
      </div>
      @if (query().trim() && !matches().length) {
        <small class="text-desco-muted" role="status">No se encontraron coincidencias.</small>
      }
    </div>
  `,
})
export class SearchableSelectComponent {
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly searchLabel = input('Buscar');
  readonly emptyLabel = input('Seleccionar');
  readonly options = input<readonly SearchableSelectOption[]>([]);
  readonly selectedId = input(0);
  readonly disabled = input(false);
  readonly selectedIdChange = output<number>();
  readonly query = signal('');
  readonly matches = computed(() => {
    const terms = normalize(this.query()).split(/\s+/).filter(Boolean);
    return this.options().filter(option => terms.every(term =>
      normalize(`${option.label} ${option.searchText ?? ''}`).includes(term)));
  });
  readonly filtered = computed(() => {
    const matches = this.matches();
    const selected = this.options().find(option => option.id === this.selectedId());
    return selected && !matches.some(option => option.id === selected.id)
      ? [selected, ...matches] : matches;
  });
}
