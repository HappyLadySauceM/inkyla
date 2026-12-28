"use client";
import { useInterfaceText } from "@/lib/i18n/controls";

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
    title: "AI 翻译",
    detail: "使用站主配置的模型翻译内容。手动编辑、发布和订阅永久免费。",
    icon: Sparkles,
  },
  "ai.chat": {
    title: "AI 智能问答",
    detail: "让读者围绕公开文章提问，查看回答和原文出处。",
    icon: MessageCircleQuestion,
  },
  "design.hero": {
    title: "高级首页设计",
    detail: "让首页大屏跟随已发布页面更新，或直接展示交互项目。",
    icon: Wallpaper,
  },
  "pages.advanced": {
    title: "高级页面与项目托管",
    detail: "使用独立页面布局，上传 ZIP 托管 H5 或 WASM 项目。",
    icon: PanelsTopLeft,
  },
  "motion.advanced": {
    title: "高级动效与动画 SDK",
    detail: "解锁字符聚合、动效参数和自定义动效包，使用 SDK 开发和试跑动画。",
    icon: Sparkles,
  },
} satisfies Record<
  GuidedFeature,
  { title: string; detail: string; icon: typeof Wallpaper }
>;
type Feature = GuidedFeature;

export const OpenLicense = createContext<() => void>(() => {});

export function FeatureBadge({ enabled }: { enabled: boolean }) {
  const ui = useInterfaceText();

  return (
    <span className="feature-badge" data-unlocked={enabled}>
      {enabled ? (
        <Crown size={14} aria-hidden />
      ) : (
        <LockKeyhole size={13} aria-hidden />
      )}
      <DeskText>{enabled ? ui("已授权解锁") : "Pro"}</DeskText>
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
  const ui = useInterfaceText();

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
          aria-label={title + ui("，已授权解锁，查看使用说明")}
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
      aria-label={title + ui("，Pro 未解锁，查看许可证与权益")}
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
  const ui = useInterfaceText();

  return (
    <div className="feature-list" role="group" aria-label={ui("Pro 功能")}>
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
