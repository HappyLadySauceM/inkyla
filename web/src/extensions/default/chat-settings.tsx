"use client";
import { useCommonText } from "@/lib/i18n/common";
import type { Config } from "@/components/agent-settings";
import { DeskText } from "@/components/desk-heading";
import { FeatureHint } from "@/components/feature-hint";

export type ChatSettingsProps = {
  children?: React.ReactNode;
  value: Config;
  clear: boolean;
  update: (change: Partial<Config>) => void;
};

export function ChatSettings({ value, update }: ChatSettingsProps) {
  const ui = useCommonText();
  return (
    <section className="panel">
      <FeatureHint feature="ai.chat" />
      {value.Chat && (
        <>
          <p role="status">
            {ui("公开站内问答已暂停。本站保留原设置，恢复授权后将自动启用。")}
          </p>
          <button type="button" onClick={() => update({ Chat: false })}>
            <DeskText>{ui("关闭已保存的问答开关")}</DeskText>
          </button>
        </>
      )}
    </section>
  );
}
