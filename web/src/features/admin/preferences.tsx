"use client";
import { useAdminText } from "@/lib/i18n/controls";

import { useAdminLocale } from "@/lib/i18n/admin";
import { useState, useEffect } from "react";
import { Sparkles, Settings as SettingsIcon, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SafeLink as Link, useGuard } from "@/components/providers";
import { type LayoutTab } from "@/lib/pages";
import { admin } from "@site/admin";
import { AgentSettings } from "@/components/agent-settings";
import { navigation as navigationCatalog } from "@/lib/i18n/catalogs";
import { DeskHeading, DeskText } from "@/components/desk-heading";
import { useDeskMotion } from "@/components/desk-motion";

import { ask } from "@/components/desk-data";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { SettingsPage } from "./settings";
export type Preferences = LayoutTab | "updates";
export function PreferencesPage({ page }: { page: "settings" | "ai" | "mcp" }) {
  const ui = useAdminText();

  const guard = useGuard();
  useEffect(() => () => guard.setDirty(false), [guard]);
  const site = page === "settings";
  return (
    <div className="preferences settings-page config-page">
      <DeskHeading
        title={
          site ? (
            <>
              <SettingsIcon />
              {ui("siteSettings")}
            </>
          ) : (
            <>
              <Sparkles />
              {ui("aiAndMcp")}
            </>
          )
        }
        description={
          site
            ? ui("manageSiteDetailsAppearanceSearchAndAccess")
            : ui("configureModelsAiFeaturesAndToolPermissions")
        }
      >
        {!site && (
          <Link
            className="solid"
            href={page === "mcp" ? "/admin/calls/mcp" : "/admin/calls"}
          >
            <DeskText>
              {page === "mcp"
                ? ui("viewMcpActivity")
                : ui("viewRequestDetails")}
            </DeskText>
            <ArrowUpRight size={16} />
          </Link>
        )}
      </DeskHeading>
      {site ? (
        <SettingsPage mark={(dirty) => guard.setDirty(dirty)} />
      ) : (
        <>
          <nav aria-label={ui("aiAndMcp")} className="flex flex-wrap gap-2">
            {(["ai", "mcp"] as const).map((tab) => (
              <Button key={tab} asChild variant="ghost">
                <Link
                  href={tab === "ai" ? "/admin/ai" : "/admin/ai/mcp"}
                  aria-current={page === tab ? "page" : undefined}
                >
                  <DeskText>
                    {tab === "ai" ? ui("aiSettings") : ui("mcpAccess")}
                  </DeskText>
                </Link>
              </Button>
            ))}
          </nav>
          <AgentSettings page={page} mark={(dirty) => guard.setDirty(dirty)} />
        </>
      )}
    </div>
  );
}
export function PreferencesDrawer({
  page,
  close,
  restore,
}: {
  page: Preferences | "license";
  close: () => void;
  restore: () => void;
}) {
  const ui = useAdminText();

  const locale = useAdminLocale();
  const labels = navigationCatalog.useText(locale);
  const version = page === "updates" || page === "license";
  const [dirty, mark] = useState(false);
  const motion = useDeskMotion();
  const guard = useGuard();
  useEffect(() => {
    if (version) return;
    guard.setDirty(dirty, "preferences");
    return () => guard.setDirty(false, "preferences");
  }, [dirty, guard, version]);
  async function dismiss() {
    if (dirty && !(await ask(ui("discardUnsavedSettings")))) return;
    close();
  }
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) void dismiss();
      }}
    >
      <SheetContent
        {...motion}
        className={
          version ? "preferences agent-settings" : "preferences site-settings"
        }
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          restore();
        }}
      >
        <header>
          <SheetTitle>
            {version ? labels("updates") : ui("siteLayout")}
          </SheetTitle>
          <SheetDescription>
            {version
              ? locale === "zh-CN"
                ? admin.updates.description
                : ui("versionAndLicenseDescription")
              : ui("customizeAnimationsSectionsLinksAndDisplayOrder")}
          </SheetDescription>
        </header>
        {version ? (
          <admin.updates.Panel initialLicense={page === "license"} />
        ) : (
          <SettingsPage layout={page} mark={mark} dismiss={dismiss} />
        )}
      </SheetContent>
    </Sheet>
  );
}
