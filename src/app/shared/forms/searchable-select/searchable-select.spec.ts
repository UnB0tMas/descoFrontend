import { TestBed } from '@angular/core/testing';
import { SearchableSelectComponent } from './searchable-select';

describe('SearchableSelectComponent', () => {
  it('filtra por nombre y código sin distinguir tildes y conserva la selección', () => {
    const fixture = TestBed.createComponent(SearchableSelectComponent);
    fixture.componentRef.setInput('fieldId', 'test');
    fixture.componentRef.setInput('label', 'Producto');
    fixture.componentRef.setInput('options', [
      { id: 1, label: 'Tijera de podar · T01' },
      { id: 2, label: 'Fertilizante orgánico · F02' },
    ]);
    fixture.componentRef.setInput('selectedId', 1);
    fixture.detectChanges();
    fixture.componentInstance.query.set('organico f02');
    expect(fixture.componentInstance.matches().map(option => option.id)).toEqual([2]);
    expect(fixture.componentInstance.filtered().map(option => option.id)).toEqual([1, 2]);
  });
});
