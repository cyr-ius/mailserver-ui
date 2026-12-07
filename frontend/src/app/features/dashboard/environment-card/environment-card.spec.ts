import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { EnvironmentCard } from './environment-card';

function render(warnings: { level: 'danger' | 'warning'; variables: string[]; message: string }[]) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(EnvironmentCard);
  fixture.componentRef.setInput('tile', { loading: false, error: null, data: { warnings } });
  fixture.detectChanges();
  return fixture.componentInstance as unknown as Record<string, () => unknown>;
}

describe('EnvironmentCard', () => {
  it('flags a danger warning, and not a plain one', () => {
    const warning = { level: 'warning' as const, variables: ['A'], message: 'm' };
    expect(render([warning])['hasDangerWarning']()).toBe(false);

    TestBed.resetTestingModule();
    const danger = { level: 'danger' as const, variables: ['B'], message: 'm' };
    const page = render([warning, danger]);
    expect(page['hasDangerWarning']()).toBe(true);
    expect(page['environmentWarnings']()).toHaveLength(2);
  });
});
