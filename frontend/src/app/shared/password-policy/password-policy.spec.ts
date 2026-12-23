import { TestBed } from '@angular/core/testing';

import { PasswordPolicy } from './password-policy';

function render(password: string, confirm = ''): HTMLElement {
  const fixture = TestBed.createComponent(PasswordPolicy);
  fixture.componentRef.setInput('id', 'policy');
  fixture.componentRef.setInput('password', password);
  fixture.componentRef.setInput('confirm', confirm);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('PasswordPolicy', () => {
  it('marks each rule as met or not while typing', () => {
    const element = render('short');
    const met = element.querySelectorAll('li.text-success');
    // Only the lowercase rule is met by "short".
    expect(met.length).toBe(1);
    expect(met[0].textContent).toContain('A lowercase letter');
    expect(met[0].getAttribute('title')).toBe('A lowercase letter');
  });

  it('shows whether the confirmation matches', () => {
    expect(render('Correct-Horse-9', 'Correct-Horse-9').textContent).toContain(
      'The confirmation matches'
    );
    expect(render('Correct-Horse-9', 'Correct').textContent).toContain(
      'The confirmation does not match'
    );
    expect(render('Correct-Horse-9').querySelector('[data-testid="confirm-state"]')).toBeNull();
  });
});
