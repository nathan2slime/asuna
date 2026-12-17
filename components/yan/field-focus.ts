import { signal } from "nsh";

interface Field {
  focus: () => void;
  focused: () => boolean;
}
const fields = signal(new Map<string, Field>());

export function bindField(id: string, field: Field) {
  fields.update((current) => new Map(current).set(id, field));
  return () =>
    fields.update((current) => {
      if (current.get(id) !== field) return current;
      const next = new Map(current);
      next.delete(id);
      return next;
    });
}

export const fieldFor = (id?: string) => (id ? fields().get(id) : undefined);
