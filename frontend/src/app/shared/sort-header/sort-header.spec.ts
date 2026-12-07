import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TableSort } from '../table-sort';
import { SortHeader } from './sort-header';

@Component({
  imports: [SortHeader],
  template: `<app-sort-header [sort]="sort" column="name">Name</app-sort-header>`,
})
class Host {
  readonly sort = new TableSort<'name' | 'size'>({
    key: 'sort-header-spec',
    columns: ['name', 'size'],
    column: 'size',
  });
}

describe('SortHeader', () => {
  beforeEach(() => localStorage.clear());

  it('sorts on its column when clicked, then flips the direction', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    const sort = fixture.componentInstance.sort;

    expect(button.textContent).toContain('Name');
    expect(button.querySelector('i')!.classList).toContain('bi-arrow-down-up');

    button.click();
    fixture.detectChanges();
    expect(sort.column()).toBe('name');
    expect(sort.direction()).toBe('asc');
    expect(button.querySelector('i')!.classList).toContain('bi-sort-down-alt');

    button.click();
    fixture.detectChanges();
    expect(sort.direction()).toBe('desc');
    expect(button.querySelector('i')!.classList).toContain('bi-sort-up-alt');
  });
});
