/** Last 9 digits, so 612345678 and +34 612 345 678 are the same client. */
export function phoneKey(value: string | null | undefined) {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.length < 9) return "";
  return digits.slice(-9);
}
