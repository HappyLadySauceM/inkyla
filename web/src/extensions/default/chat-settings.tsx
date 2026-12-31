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
          <p role="status">{ui("publicQAIsPausedYourSettingsAre")}</p>
          <button type="button" onClick={() => update({ Chat: false })}>
            <DeskText>{ui("disableSavedQASetting")}</DeskText>
          </button>
        </>
      )}
    </section>
  );
}
