import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TableSearch } from './table-search';

@Component({
  imports: [TableSearch],
  template: `
    <app-table-search label="Search mailboxes" [shown]="1" [total]="4" [(query)]="query">
      <select aria-label="Status"></select>
    </app-table-search>
  `,
})
class Host {
  readonly query = signal('');
}

describe('TableSearch', () => {
  it('writes what is typed to the bound query', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const input = (fixture.nativeElement as HTMLElement).querySelector(
      'input[aria-label="Search mailboxes"]'
    ) as HTMLInputElement;

    input.value = 'alice';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.componentInstance.query()).toBe('alice');
  });

  it('shows the row count and the projected filters', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).toContain('1 / 4');
    expect(el.querySelector('select[aria-label="Status"]')).not.toBeNull();
  });
});
