const RESERVED = new Set(["admin", "administrator", "security", "support", "help", "bazaara", "bazid", "bmail", "root", "system", "official", "abuse", "postmaster", "webmaster"]);
export function normalizeHandle(value: string) { return value.trim().replace(/^@/, "").toLowerCase(); }
export function handlePolicyError(value: string): string | undefined {
  const handle = normalizeHandle(value);
  if (!/^[a-z][a-z0-9._]{2,29}$/.test(handle) || /\.\.|^\.|\.$/.test(handle)) return "Use 3–30 characters, beginning with a letter. Letters, numbers, dots and underscores are supported.";
  if (RESERVED.has(handle.replace(/[._]/g, ""))) return "This handle is reserved.";
  return undefined;
}

export function parsePrivateBirthday(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value || date > new Date() || date.getUTCFullYear() < 1900) return undefined;
  return date;
}
