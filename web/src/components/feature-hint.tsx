"use client";
import { useAdminText } from "@/lib/i18n/controls";

import { createContext, useContext } from "react";
import {
  Crown,
  ChevronRight,
  LockKeyhole,
  MessageCircleQuestion,
  PanelsTopLeft,
  Sparkles,
  Wallpaper,
} from "lucide-react";
import { useFeature } from "@/lib/features";
import { FeatureGuide, type GuidedFeature } from "@site/feature-guide";
import { DeskText } from "./desk-heading";

const features = {
  "ai.translate": {
    title: "aiTranslation",
    detail: "translateWithYourOwnModelManualEditingPublishing",
    icon: Sparkles,
  },
  "ai.chat": {
    title: "aiQA",
    detail: "readersCanAskQuestionsAboutPublicPostsAnd",
    icon: MessageCircleQuestion,
  },
  "design.hero": {
    title: "advancedHomepageDesign",
    detail: "showPublishedPagesOrInteractiveProjectsOnYour",
    icon: Wallpaper,
  },
  "pages.advanced": {
    title: "advancedPagesAndProjectHosting",
    detail: "useStandaloneLayoutsAndUploadZipFilesFor",
    icon: PanelsTopLeft,
  },
  "motion.advanced": {
    title: "advancedEffectsAndAnimationSdk",
    detail: "adjustEffectsAndCharacterAssemblyCreateTestAnd",
    icon: Sparkles,
  },
} as const satisfies Record<
  GuidedFeature,
  { title: string; detail: string; icon: typeof Wallpaper }
>;
type Feature = GuidedFeature;

export const OpenLicense = createContext<() => void>(() => {});

export function FeatureBadge({ enabled }: { enabled: boolean }) {
  const ui = useAdminText();

  return (
    <span className="feature-badge" data-unlocked={enabled}>
      {enabled ? (
        <Crown size={14} aria-hidden />
      ) : (
        <LockKeyhole size={13} aria-hidden />
      )}
      <DeskText>{enabled ? ui("unlocked") : "Pro"}</DeskText>
    </span>
  );
}

function FeatureRow({
  feature,
  enabled,
  compact,
  shortcut,
}: {
  feature: Feature;
  enabled: boolean;
  compact?: boolean;
  shortcut?: boolean;
}) {
  const ui = useAdminText();

  const { title, detail, icon: Icon } = features[feature];
  const open = useContext(OpenLicense);
  const label = (
    <>
      <Icon className="feature-icon" size={17} aria-hidden />
      <span className="feature-copy">
        <strong>
          <DeskText>{ui(title)}</DeskText>
        </strong>
        {!compact && (
          <span>
            <DeskText>{ui(detail)}</DeskText>
          </span>
        )}
      </span>
      <FeatureBadge enabled={enabled} />
    </>
  );
  const props = {
    className: "feature-row",
    "data-feature": feature,
    "data-desk-item": "",
  };
  if (enabled)
    return (
      <FeatureGuide feature={feature} title={ui(title)}>
        <button
          type="button"
          {...props}
          aria-label={ui(title) + ui("unlockedViewInstructions")}
        >
          {label}
          <ChevronRight className="feature-next" aria-hidden size={15} />
        </button>
      </FeatureGuide>
    );
  return shortcut ? (
    <button
      type="button"
      {...props}
      aria-label={ui(title) + ui("proLockedViewLicenseAndBenefits")}
      aria-haspopup="dialog"
      onClick={open}
    >
      {label}
    </button>
  ) : (
    <div {...props}>{label}</div>
  );
}

export function FeatureHint({
  feature,
  compact,
}: {
  feature: Feature;
  compact?: boolean;
}) {
  const enabled = useFeature(feature);
  return (
    <FeatureRow
      feature={feature}
      enabled={enabled}
      compact={compact}
      shortcut
    />
  );
}

export function FeatureList({ granted = [] }: { granted?: string[] }) {
  const ui = useAdminText();

  return (
    <div className="feature-list" role="group" aria-label={ui("proFeatures")}>
      {(Object.keys(features) as Feature[]).map((feature) => (
        <FeatureRow
          key={feature}
          feature={feature}
          enabled={granted.includes(feature)}
        />
      ))}
    </div>
  );
}
