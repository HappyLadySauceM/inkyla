import type { ReactElement } from "react";

export type GuidedFeature =
  | "ai.translate"
  | "design.hero"
  | "pages.advanced"
  | "motion.advanced"
  | "ai.chat";

export function FeatureGuide({
  children,
}: {
  feature: GuidedFeature;
  title: string;
  children: ReactElement;
}) {
  return children;
}
