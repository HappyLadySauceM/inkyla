"use client";

import { useState, type ReactNode } from "react";
import { KeyRound, RefreshCw } from "lucide-react";
import { DeskText } from "./desk-heading";
import { FeatureList } from "./feature-hint";
import { UpdateSettings } from "./update-settings";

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
                <p className="text-sm text-muted-foreground">
                  当前运行的是独立开源版。要使用激活码，请先备份站点并切换到官方组合版，再到这里激活。原有文章和设置可继续使用。
                </p>
                <FeatureList />
              </section>
            </div>
          </div>
        ))
      )}
    </>
  );
}
