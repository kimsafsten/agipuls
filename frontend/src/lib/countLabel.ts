// "1 klass" / "2 klasser": picks the singular form for exactly one.
export function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}
