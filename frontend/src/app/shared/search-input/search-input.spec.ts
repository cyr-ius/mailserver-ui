import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SearchInput } from './search-input';

@Component({
  imports: [SearchInput],
  template: `<app-search-input label="Search mailboxes" [(query)]="query" />`,
})
class Host {
  readonly query = signal('');
}

describe('SearchInput', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    document.body.appendChild(el);
    return {
      fixture,
      input: el.querySelector('input[aria-label="Search mailboxes"]') as HTMLInputElement,
      cross: () => el.querySelector<HTMLButtonElement>('button[aria-label="Clear the search"]'),
    };
  }

  it('shows the cross only when there is a text to clear', () => {
    const { fixture, input, cross } = setup();
    expect(cross()).toBeNull();

    input.value = 'alice';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(fixture.componentInstance.query()).toBe('alice');
    expect(cross()).not.toBeNull();
  });

  it('clears the search and gives the focus back to the field', () => {
    const { fixture, input, cross } = setup();
    input.value = 'alice';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    cross()!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.query()).toBe('');
    expect(input.value).toBe('');
    expect(cross()).toBeNull();
    expect(document.activeElement).toBe(input);
  });
});
