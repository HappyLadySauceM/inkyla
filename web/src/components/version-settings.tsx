"use client";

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
  const [license, show] = useState(initialLicense);
  return (
    <>
      <nav className="version-tabs" aria-label="版本与授权">
        <button
          type="button"
          aria-pressed={!license}
          onClick={() => show(false)}
        >
          <RefreshCw size={15} aria-hidden />
          <DeskText>系统更新</DeskText>
        </button>
        <button type="button" aria-pressed={license} onClick={() => show(true)}>
          <KeyRound size={15} aria-hidden />
          <DeskText>许可证与权益</DeskText>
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
                  <DeskText>站点许可证</DeskText>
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
