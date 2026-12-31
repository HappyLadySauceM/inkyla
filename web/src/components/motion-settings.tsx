import { useSettingsText } from "@/lib/i18n/controls";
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

import { useDeskMotion, type useDeskPreferences } from "./desk-motion";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "./ui/sheet";
import { SettingSwitch } from "./ui/setting-switch";

function DeskPreview({ options }: { options: MotionConfig }) {
  const ui = useSettingsText();

  const [run, replay] = useState(0);
  const motion = useDeskMotion(options);
  return (
    <section className="motion-preview">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-medium">{ui("animationPreview")}</h3>
        <Button
          variant="outline"
          size="sm"
          type="button"
          className="motion-reduce:hidden"
          aria-label={ui("replayDashboardEffects")}
          onClick={() => replay((count) => count + 1)}
        >
          <RotateCcw />
          {ui("replay")}
        </Button>
        <small className="hidden motion-reduce:block">
          {ui("reducedMotionEnabled")}
        </small>
      </div>
      <div
        key={run}
        {...motion}
        aria-label={ui("dashboardPreview")}
        className="grid min-w-0 grid-cols-3 gap-2 overflow-hidden"
      >
        {(
          [
            [BookOpen, ui("posts")],
            [PenLine, ui("draft")],
            [Images, ui("media")],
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

export function DeskMotionSetting({
  preferences,
}: {
  preferences: ReturnType<typeof useDeskPreferences>;
}) {
  const ui = useSettingsText();

  const { checked, options, setEnabled, setOptions } = preferences;
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open && checked} onOpenChange={setOpen}>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label>
            <SettingSwitch
              aria-label={ui("dashboardEntranceEffects")}
              checked={checked}
              onCheckedChange={setEnabled}
            />
            <DeskText>{ui("dashboardEntranceEffects")}</DeskText>
          </label>
          <SheetTrigger asChild>
            <Button type="button" variant="outline" disabled={!checked}>
              <SlidersHorizontal />
              <DeskText>{ui("animationSettings")}</DeskText>
            </Button>
          </SheetTrigger>
        </div>
        <small className="block">
          {ui("savedOnlyInThisBrowserDoesNotAffect")}
        </small>
      </div>
      <SheetContent className="preferences motion-settings">
        <header>
          <SheetTitle>{ui("dashboardAnimationSettings")}</SheetTitle>
          <SheetDescription>
            {ui("previewChangesImmediatelyPreferencesAreSavedInThis")}
          </SheetDescription>
        </header>
        <DeskPreview options={options} />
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
  const ui = useSettingsText();

  const advanced = useFeature("motion.advanced");
  return (
    <section className="panel site-preview motion-guide self-start text-sm leading-6">
      <h2>
        <DeskText>{ui("howHomepageEffectsWork")}</DeskText>
      </h2>
      <p>{ui("whenLeavingTheCoverNavigationChangesAndCards")}</p>
      <dl className="space-y-3">
        <div>
          <dt className="font-medium">
            <DeskText>{ui("chooseAStyle")}</DeskText>
          </dt>
          <dd className="text-muted-foreground">
            {ui("fadeMovesContentUpGentlySoftZoomSharpens")}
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
  const ui = useSettingsText();

  const desk = scope === "desk";
  const report = (error: string) => tip(error, "error");
  const advanced = useFeature("motion.advanced");
  const { library, packages = [] } = value;
  const lockedAssembly = !advanced && library === "character-assembly";
  const selected = packages.find((item) => item.id === library);
  const descriptions: Record<string, string> = {
    "": advanced
      ? ui("characterAssemblyIsTheDefaultDeploymentSettingsCan")
      : ui("fadeIsTheDefaultChooseAnotherFreeEffect"),
    "character-assembly": desk
      ? ui("cardsEnterInRowsNumbersControlsAndLabels")
      : ui("theCoverBreaksIntoParticlesThenImagesText"),
    minimal: ui("fadeInWithSlightUpwardMovementAndNo"),
    "inkyla:soft-zoom": ui("zoomInFromASlightBlur"),
    "inkyla:ink-wipe": ui("revealTextAndImagesAlongADiagonalEdge"),
    "inkyla:page-turn": ui("cardsUnfoldFromTheTopLikeTurningPages"),
  };
  const panel = useRef<HTMLDivElement>(null);
  function preview() {
    const invalid = panel.current?.querySelector<HTMLInputElement>(":invalid");
    if (invalid) {
      invalid.reportValidity();
      return;
    }
    const tab = window.open("about:blank", "_blank");
    if (!tab) return report(ui("allowNewTabsAndTryAgain"));
    try {
      tab.opener = null;
      tab.sessionStorage.setItem(
        previewKey,
        JSON.stringify({ ...value, packages: selected ? [selected] : [] }),
      );
      tab.location.replace("/?" + previewKey + "=1");
    } catch {
      tab.close();
      report(ui("enableSessionStorageToCreateAPreview"));
    }
  }

  return (
    <div ref={panel} className="w-full min-w-0 space-y-3 rounded-xl border p-4">
      <label>
        <DeskText>
          {desk ? ui("dashboardAnimationLibrary") : ui("animationLibrary")}
        </DeskText>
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
          {!desk && <option value="">{ui("deploymentDefault")}</option>}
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
              {selected.name} {ui("published2")}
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
          ? ui("characterAssemblyRequiresProFadeIsUsedUntil")
          : selected
            ? ui("useKeyframesFromTheCustomPack")
            : (descriptions[library] ??
              ui("useTheAnimationLibraryRegisteredInThisDeployment"))}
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
                <DeskText>{ui("previewMotion")}</DeskText>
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
                {ui("clearCustomPackAndParameters")}
              </Button>
              <small className="block mt-1">
                {ui("takesEffectAfterSavingBackUpTheOriginal")}
              </small>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
