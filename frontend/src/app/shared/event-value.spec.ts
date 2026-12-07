import { eventValue } from './event-value';

describe('eventValue', () => {
  it('reads the value of the field that fired the event', () => {
    const input = document.createElement('input');
    input.value = 'typed';
    let value = '';
    input.addEventListener('input', event => (value = eventValue(event)));
    input.dispatchEvent(new Event('input'));
    expect(value).toBe('typed');
  });

  it('gives an empty string when the event has no target', () => {
    expect(eventValue(new Event('input'))).toBe('');
  });
});
