/** Copy a DNS or DKIM value to the clipboard. Access can be denied; ignore silently. */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Clipboard access can be denied; ignore silently.
  }
}

/** Split a comma-separated destination list into clean addresses. */
export function parseTargets(raw: string): string[] {
  return raw
    .split(',')
    .map(target => target.trim())
    .filter(Boolean);
}
