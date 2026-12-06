import axe from 'axe-core';

/**
 * Run axe-core on a rendered component and list its violations, one line each.
 *
 * jsdom computes no layout, so the rules that need one (color contrast) are
 * left to a browser; the page-level rules (landmarks, a single h1) do not apply
 * to a component rendered on its own.
 */
export async function axeViolations(element: Element): Promise<string[]> {
  const results = await axe.run(element, {
    rules: {
      'color-contrast': { enabled: false },
      region: { enabled: false },
      'page-has-heading-one': { enabled: false },
      'landmark-one-main': { enabled: false },
    },
  });
  return results.violations.map(
    violation =>
      `${violation.id} (${violation.impact}): ${violation.nodes
        .map(node => node.target.join(' '))
        .join(', ')}`
  );
}
