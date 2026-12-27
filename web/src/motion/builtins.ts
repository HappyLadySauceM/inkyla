const freeMotions = [
  "minimal",
  "inkyla:ink-wipe",
  "inkyla:page-turn",
  "inkyla:soft-zoom",
];

export function freeMotion(library: string) {
  return freeMotions.includes(library);
}

export function builtinMotion(library: string) {
  return library === "character-assembly" || freeMotion(library);
}
