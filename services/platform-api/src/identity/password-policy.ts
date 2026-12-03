/** Local screening is intentionally not presented as a complete breach database. */
const COMMON = new Set([
  "password", "password123", "password123456", "password123456!", "password123!",
  "123456789012", "1234567890123456", "qwertyuiop12", "qwerty123456", "letmein123456",
  "welcome123456", "iloveyou12345", "admin12345678", "bazaara123456", "changeme12345",
]);

export function passwordPolicyError(password: string, identifiers: string[] = []): string | undefined {
  if (password.length < 12 || password.length > 256) return "Use between 12 and 256 characters.";
  const clean = password.toLowerCase();
  const compact = clean.replace(/[^a-z0-9]/g, "");
  if (COMMON.has(clean) || COMMON.has(compact) || /^(password|qwerty|letmein|welcome|changeme|admin)\d*[!@#$%]*$/i.test(password)) {
    return "Choose a less predictable password or a unique passphrase.";
  }
  if (/^(.)\1+$/u.test(password) || /^(..{0,3})\1{2,}$/u.test(password) ||
      (compact.length >= 8 && ("012345678901234567890123456789".includes(compact) ||
      "abcdefghijklmnopqrstuvwxyz".includes(compact)))) {
    return "Avoid repeated characters and simple sequences.";
  }
  const words = identifiers.flatMap((value) => value.toLowerCase().split(/[\s@.+_-]+/)).filter((value) => value.length >= 4);
  if (words.some((word) => compact.includes(word))) return "Keep your name and account identifier out of your password.";
  return undefined;
}
