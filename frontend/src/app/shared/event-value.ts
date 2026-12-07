/**
 * Value of the input, select or textarea that fired `event`, for templates that bind a signal
 * to a plain field: `(input)="search.set(eventValue($event))"` with `eventValue` exposed by
 * the component. Typed, so the template needs no `$any()`.
 */
export function eventValue(event: Event): string {
  const target = event.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
  return target?.value ?? '';
}
