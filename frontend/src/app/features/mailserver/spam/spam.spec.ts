import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { Spam } from './spam';

const CONFIG = {
  scope: 'rules',
  content: 'score X 1.0',
  feature: 'ENABLE_SPAMASSASSIN',
  feature_enabled: true,
};

async function render(config = CONFIG) {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(Spam);
  const httpMock = TestBed.inject(HttpTestingController);
  httpMock.expectOne('/api/mailserver/spam/rules').flush(config);
  await fixture.whenStable();
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const textarea = () => el.querySelector('textarea') as HTMLTextAreaElement;
  const save = () => Array.from(el.querySelectorAll('button')).at(-1) as HTMLButtonElement;
  return { fixture, httpMock, el, textarea, save };
}

describe('Spam', () => {
  it('warns when the feature reading the file is switched off', async () => {
    const { el } = await render({ ...CONFIG, feature_enabled: false });

    expect(el.querySelector('.alert-warning')?.textContent).toContain('ENABLE_SPAMASSASSIN');
  });

  it('opens another file when the scope changes', async () => {
    const { fixture, httpMock, el, textarea } = await render();

    (el.querySelectorAll('[role="group"] button')[3] as HTMLButtonElement).click();
    httpMock
      .expectOne('/api/mailserver/spam/amavis')
      .flush({ scope: 'amavis', content: '1;', feature: 'ENABLE_AMAVIS', feature_enabled: true });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(textarea().value).toBe('1;');
  });

  it('saves the edited file and confirms with its name', async () => {
    const { fixture, httpMock, el, textarea, save } = await render();
    textarea().value = 'score Y 2.0';
    textarea().dispatchEvent(new Event('input'));

    save().click();
    const req = httpMock.expectOne('/api/mailserver/spam/rules');
    expect(req.request.body).toEqual({ content: 'score Y 2.0' });
    req.flush({ ...CONFIG, content: 'score Y 2.0' });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('.alert-success')?.textContent).toContain('spamassassin-rules.cf');
  });
});
