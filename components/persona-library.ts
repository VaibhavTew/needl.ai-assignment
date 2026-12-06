import { customPersonaSchema } from "@/lib/contracts";

export const personaStorageKey = "expert-mode-personas-v1";

export function readPersonas() {
  const value: unknown = JSON.parse(localStorage.getItem(personaStorageKey) ?? "[]");
  return Array.isArray(value) ? value.flatMap((item: unknown) => {
    const result = customPersonaSchema.safeParse(item);
    return result.success ? [result.data] : [];
  }) : [];
}
