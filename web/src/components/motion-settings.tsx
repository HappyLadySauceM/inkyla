import { DeskText } from "@/components/desk-heading";
import { FeatureHint } from "@/components/feature-hint";
import { tip } from "@/components/ui/tips";
import { useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Images,
  PenLine,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { useFeature } from "@/lib/features";
import { AdvancedGuide, AdvancedSettings } from "@site/motion";
import { previewKey, type MotionConfig } from "@/motion/settings";
import { motionChoices, assemblyLabel } from "@site/motion-registry";
import { Button } from "./ui/button";

import { useDeskMotion, useDeskPreferences } from "./desk-motion";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "./ui/sheet";
import { SettingSwitch } from "./ui/setting-switch";

function DeskPreview() {
  const [run, replay] = useState(0);
  const motion = useDeskMotion();
  return (
    <section className="motion-preview">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-medium">动效预览</h3>
        <Button
          variant="outline"
          size="sm"
          type="button"
          className="motion-reduce:hidden"
          aria-label="重播后台动效"
          onClick={() => replay((count) => count + 1)}
        >
          <RotateCcw />
          重播
        </Button>
        <small className="hidden motion-reduce:block">
          系统已开启减少动态效果
        </small>
      </div>
      <div
        key={run}
        {...motion}
        aria-label="后台动效预览"
        className="grid min-w-0 grid-cols-3 gap-2 overflow-hidden"
      >
        {(
          [
            [BookOpen, "文章"],
            [PenLine, "草稿"],
            [Images, "媒体"],
          ] as const
        ).map(([Icon, label]) => (
          <div
            key={label}
            data-desk-item
            className="flex flex-wrap items-center justify-center gap-2 rounded-lg bg-muted px-1 py-3 text-sm"
          >
            <Icon size={16} />
            <DeskText>{label}</DeskText>
          </div>
        ))}
      </div>
    </section>
  );
}

export function DeskMotionSetting() {
  const { checked, options, setEnabled, setOptions } = useDeskPreferences();
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open && checked} onOpenChange={setOpen}>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label>
            <SettingSwitch
              aria-label="后台入场动效"
              checked={checked}
              onCheckedChange={setEnabled}
            />
            <DeskText>后台入场动效</DeskText>
          </label>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" disabled={!checked}>
              <SlidersHorizontal />
              <DeskText>动效设置</DeskText>
            </Button>
          </SheetTrigger>
        </div>
        <small className="block">
          仅在当前浏览器自动保存，不影响访客首页。系统开启「减少动态效果」时暂停播放。
        </small>
      </div>
      <SheetContent className="preferences motion-settings">
        <header>
          <SheetTitle>后台动效设置</SheetTitle>
          <SheetDescription>
            调整后立即预览，偏好自动保存在当前浏览器。
          </SheetDescription>
        </header>
        <DeskPreview />
        <div className="sheet-scroll">
          <div className="fields">
            <MotionSettings scope="desk" value={options} change={setOptions} />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function MotionGuide() {
  const advanced = useFeature("motion.advanced");
  return (
    <section className="panel site-preview motion-guide self-start text-sm leading-6">
      <h2>
        <DeskText>首页动效如何生效</DeskText>
      </h2>
      <p>
        从首页大屏向下翻页时，导航栏随画面切换，文章卡片和侧栏按位置依次入场。继续滚动时，新进入视口的卡片也会使用所选动效。
      </p>
      <dl className="space-y-3">
        <div>
          <dt className="font-medium">
            <DeskText>选择风格</DeskText>
          </dt>
          <dd className="text-muted-foreground">
            轻量渐入让内容轻轻上移，柔焦缩放让卡片从虚焦变清晰。斜向揭幕沿斜线展开画面，立体翻页让大屏侧翻。Pro
            专属的字符聚合会打散画面，再拼出封面和文字。
          </dd>
        </div>
      </dl>
      <FeatureHint feature="motion.advanced" />
      {advanced && <AdvancedGuide />}
    </section>
  );
}

export function MotionSettings({
  scope = "home",
  value = { library: "" },
  change,
}: {
  scope?: "home" | "desk";
  value?: MotionConfig;
  change: (motion: MotionConfig) => void;
}) {
  const desk = scope === "desk";
  const report = (error: string) => tip(error, "error");
  const advanced = useFeature("motion.advanced");
  const { library, packages = [] } = value;
  const lockedAssembly = !advanced && library === "character-assembly";
  const selected = packages.find((item) => item.id === library);
  const descriptions: Record<string, string> = {
    "": advanced
      ? "默认使用字符聚合，可通过部署环境指定其他动画库。"
      : "默认使用轻量渐入，也可以在部署配置中选择免费动效。",
    "character-assembly": desk
      ? "卡片逐行入场，数字、操作和配置文字依次聚合。"
      : "大屏粉碎后，封面、文字与侧栏依次聚合。",
    minimal: "轻微上移，渐入显示，不绘制粒子。",
    "inkyla:soft-zoom": "卡片从轻微虚焦中放大，逐渐清晰。",
    "inkyla:ink-wipe": "沿倾斜边缘逐步揭开画面和文字。",
    "inkyla:page-turn": "模拟翻页的纵深，卡片从上边缘向下展开。",
  };
  const panel = useRef<HTMLDivElement>(null);
  function preview() {
    const invalid = panel.current?.querySelector<HTMLInputElement>(":invalid");
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    const tab = window.open("about:blank", "_blank");
    if (!tab) return report("请允许打开新标签页后重试。");
    try {
      tab.opener = null;
      tab.sessionStorage.setItem(
        previewKey,
        JSON.stringify({ ...value, packages: selected ? [selected] : [] }),
      );
      tab.location.replace("/?" + previewKey + "=1");
    } catch {
      tab.close();
      report("无法创建预览，请允许浏览器使用会话存储。");
    }
  }

  return (
    <div ref={panel} className="w-full min-w-0 space-y-3 rounded-xl border p-4">
      <label>
        <DeskText>{desk ? "后台动画库" : "动画库"}</DeskText>
        <select
          value={library}
          onChange={(e) => {
            change(
              advanced
                ? { ...value, library: e.target.value }
                : { library: e.target.value, packages: value.packages },
            );
          }}
        >
          {!desk && <option value="">跟随部署配置</option>}
          {!advanced && (
            <option disabled value="character-assembly">
              {assemblyLabel} · 🔒 Pro
            </option>
          )}
          {motionChoices(scope, advanced).map(({ id, name }) => (
            <option value={id} key={id}>
              {name}
            </option>
          ))}
          {!advanced && selected && (
            <option disabled value={library}>
              {selected.name} · 已发布
            </option>
          )}
          {advanced &&
            packages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.id}
              </option>
            ))}
        </select>
      </label>
      <p className="text-sm text-muted-foreground">
        {lockedAssembly
          ? "字符聚合需要 Pro 授权。当前使用轻量渐入，恢复授权后会自动切回。"
          : selected
            ? "使用自定义包中的关键帧。"
            : (descriptions[library] ?? "使用部署中注册的动效库。")}
      </p>
      {desk && <FeatureHint feature="motion.advanced" />}
      {advanced ? (
        <AdvancedSettings
          desk={desk}
          value={value}
          change={change}
          preview={preview}
        />
      ) : desk ? null : (
        <div className="space-y-3">
          {!lockedAssembly &&
            !selected &&
            value.duration == null &&
            value.stagger == null && (
              <Button type="button" size="sm" onClick={preview}>
                <ArrowUpRight />
                <DeskText>预览动效</DeskText>
              </Button>
            )}
          {(selected ||
            value.duration != null ||
            value.stagger != null ||
            packages.length > 0) && (
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  change({
                    library: selected || lockedAssembly ? "minimal" : library,
                  })
                }
              >
                清空自定义包和参数
              </Button>
              <small className="block mt-1">
                保存后生效，清空前请备份原动效。
              </small>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
