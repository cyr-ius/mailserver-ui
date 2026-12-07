import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

import { Aliases } from './aliases/aliases';
import { Dkim } from './dkim/dkim';
import { Dovecot } from './dovecot/dovecot';
import { Relay } from './relay/relay';
import { Restrictions } from './restrictions/restrictions';

/** Submit the form with the given handler and return the text of the error element `errorId`. */
async function submitError<T>(component: Type<T>, handler: string, errorId: string) {
  localStorage.clear();
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(component);
  await fixture.whenStable();
  // The data requests stay pending: leave the loading state so the forms are rendered.
  (fixture.componentInstance as Record<string, { set?: (v: boolean) => void }>)['loading']?.set?.(
    false
  );
  (fixture.componentInstance as Record<string, () => void>)[handler]();
  await fixture.whenStable();
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const input = root.querySelector(`[aria-describedby="${errorId}"]`);
  return {
    text: root.querySelector(`#${errorId}`)?.textContent?.trim(),
    invalid: input?.classList.contains('is-invalid'),
  };
}

describe('Mailserver forms field errors', () => {
  const cases: [string, Type<unknown>, string, string][] = [
    ['relay', Relay, 'onCreateRelay', 'relay-host-error'],
    ['relay exclusion', Relay, 'onAddExclusion', 'exclusion-sender-error'],
    ['dkim', Dkim, 'onGenerate', 'dkim-selector-error'],
    ['dovecot', Dovecot, 'onCreateMaster', 'master-name-error'],
    ['restrictions', Restrictions, 'onAdd', 'restriction-address-error'],
    ['system alias', Aliases, 'onAddSystemAlias', 'system-alias-name-error'],
    ['regex alias', Aliases, 'onAddRegexAlias', 'regex-alias-pattern-error'],
  ];

  for (const [name, component, handler, errorId] of cases) {
    it(`shows the error under the empty required field of the ${name} form`, async () => {
      if (name === 'dkim') {
        // The selector starts filled: empty it to trigger the validator.
        localStorage.clear();
        TestBed.configureTestingModule({
          providers: [provideHttpClient(), provideHttpClientTesting()],
        });
        const fixture = TestBed.createComponent(Dkim);
        await fixture.whenStable();
        fixture.componentInstance['dkimModel'].update(m => ({ ...m, selector: '' }));
        fixture.componentInstance['onGenerate']();
        await fixture.whenStable();
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        expect(root.querySelector(`#${errorId}`)?.textContent?.trim()).not.toBe('');
        expect(root.querySelector('#dkim-selector')?.classList).toContain('is-invalid');
        return;
      }
      const result = await submitError(component, handler, errorId);
      expect(result.text).toBeTruthy();
      expect(result.invalid).toBe(true);
    });
  }
});
