/** Formats a number as Bangladeshi Taka, e.g. 1500 -> "৳1,500". */
export function formatTaka(amount: number) {
  return `৳${amount.toLocaleString("en-US")}`;
}

/** Shortens big numbers, e.g. 3200 -> "3.2k". */
export function formatCompact(value: number) {
  return new Intl.NumberFormat("en", { notation: "compact" }).format(value);
}

/**
 * Count + correctly pluralized noun, e.g. pluralize(1, "course") -> "1 course",
 * pluralize(3, "course") -> "3 courses". Pass `plural` for irregular words.
 */
export function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return `${count.toLocaleString("en-US")} ${count === 1 ? singular : plural}`;
}

/** Just the word, for when the number is rendered separately (e.g. animated). */
export function plural(count: number, singular: string, pluralForm = `${singular}s`) {
  return count === 1 ? singular : pluralForm;
}

/** 125 -> "2m 05s" */
export function formatDuration(seconds: number) {
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}
