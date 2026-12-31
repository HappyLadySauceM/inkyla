"use client";

import { useAdminLocale } from "@/lib/i18n/admin";
import { version as messagesCatalog } from "@/lib/i18n/catalogs";
import { useState, type ReactNode } from "react";
import { KeyRound, RefreshCw } from "lucide-react";
import { DeskText } from "./desk-heading";
import { FeatureList } from "./feature-hint";
import { UpdateSettings } from "./update-settings";
import { ProUpgrade } from "./pro-upgrade";

export function VersionSettings({
  initialLicense = false,
  children,
}: {
  initialLicense?: boolean;
  children?: ReactNode;
}) {
  const t = messagesCatalog.useText(useAdminLocale());
  const [license, show] = useState(initialLicense);
  return (
    <>
      <nav className="version-tabs" aria-label={t("version")}>
        <button
          type="button"
          aria-pressed={!license}
          onClick={() => show(false)}
        >
          <RefreshCw size={15} aria-hidden />
          <DeskText>{t("system")}</DeskText>
        </button>
        <button type="button" aria-pressed={license} onClick={() => show(true)}>
          <KeyRound size={15} aria-hidden />
          <DeskText>{t("license")}</DeskText>
        </button>
      </nav>
      {!license ? (
        <UpdateSettings />
      ) : (
        (children ?? (
          <div className="sheet-scroll">
            <div className="agent-fields">
              <section className="panel">
                <h2>
                  <KeyRound size={18} />
                  <DeskText>{t("site")}</DeskText>
                </h2>
                <ProUpgrade onTrack={() => show(false)} />
                <FeatureList />
              </section>
            </div>
          </div>
        ))
      )}
    </>
  );
}
