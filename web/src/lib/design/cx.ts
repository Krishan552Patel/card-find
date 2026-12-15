/**
 * Tiny className joiner. Filters out falsy values so conditional classes can be
 * written inline without a class-variance / clsx dependency.
 */
export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export default cx;
