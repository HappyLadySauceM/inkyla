const inks = [
  "var(--primary)",
  "var(--ochre)",
  "var(--sage)",
  "var(--clay)",
  "var(--slate)",
  "var(--plum)",
  "var(--sand)",
  "var(--moss)",
  "var(--muted-foreground)",
];

export function chartInk(index: number) {
  return inks[index] ?? "hsl(" + ((index * 137.5) % 360) + " 23% 54%)";
}
