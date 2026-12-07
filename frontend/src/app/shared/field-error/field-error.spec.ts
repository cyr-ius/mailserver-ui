import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormField, form, required } from '@angular/forms/signals';

import { fieldMessage } from '../../core/i18n/i18n.service';
import { FieldError } from './field-error';

@Component({
  imports: [FormField, FieldError],
  template: `
    <input id="name" [formField]="nameForm.name" aria-describedby="name-error" />
    <app-field-error errorId="name-error" [field]="nameForm.name()" />
  `,
})
class Host {
  readonly model = signal({ name: '' });
  readonly nameForm = form(this.model, path => {
    required(path.name, fieldMessage('login.usernameRequired'));
  });
}

describe('FieldError', () => {
  it('shows the translated error under a touched field, with the id the field points at', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const error = (fixture.nativeElement as HTMLElement).querySelector('#name-error')!;
    expect(error.classList.contains('invalid-feedback')).toBe(true);
    expect(error.textContent?.trim()).toBe('');

    fixture.componentInstance.nameForm.name().markAsTouched();
    fixture.detectChanges();

    expect(error.classList.contains('d-block')).toBe(true);
    expect(error.textContent?.trim()).toBe('Username is required');
  });
});
