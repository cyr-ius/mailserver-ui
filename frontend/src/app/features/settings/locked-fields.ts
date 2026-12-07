import {
  disabled,
  PathKind,
  SchemaPath,
  SchemaPathRules,
  SchemaPathTree,
} from '@angular/forms/signals';

/**
 * Disable each of `fields` while an environment variable sets it: the server
 * refuses to change such a field, so the form does not offer to.
 */
export function disableLockedFields<T extends object>(
  schemaPath: SchemaPathTree<T>,
  fields: readonly (keyof T & string)[],
  lockedBy: (field: keyof T & string) => string | undefined
): void {
  for (const field of fields) {
    // Each field has its own value type; the rule does not depend on it.
    const path = (schemaPath as unknown as Record<string, unknown>)[field] as SchemaPath<
      unknown,
      SchemaPathRules.Supported,
      PathKind.Child
    >;
    disabled(path, { when: () => lockedBy(field) !== undefined });
  }
}
