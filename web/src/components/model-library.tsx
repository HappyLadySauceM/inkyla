"use client";
import { ask } from "./desk-data";
import { DeskText } from "./desk-heading";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useSettingsText } from "@/lib/i18n/controls";
import { useQueryClient } from "@tanstack/react-query";
import { api, message } from "@/lib/api/client";
import type { Config } from "./agent-settings";
import { TranslationSheet } from "./translation-sheet";
import { Button } from "./ui/button";

export type Profile = {
  ID: string;
  Name: string;
  URL: string;
  Model: string;
  Input: number;
  Output: number;
  Effort: string;
};
const path = "/admin/ai/settings";
export function ModelSelect({
  config,
  value,
  required,
  onChange,
}: {
  config?: Config;
  value: string;
  required: boolean;
  onChange: (id: string) => void;
}) {
  const ui = useSettingsText();
  return (
    <select
      required={required}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{ui("selectModel")}</option>
      {value && !value.startsWith("@model/") && (
        <option value={value}>{value}</option>
      )}
      {config?.Models?.map((m) => (
        <option key={m.ID} value={m.ID}>
          {m.Name}
        </option>
      ))}
    </select>
  );
}
export function ModelLibrary({
  config,
  locked,
  onSaved,
}: {
  config: Config;
  locked: boolean;
  onSaved: (fresh: Config) => void;
}) {
  const ui = useSettingsText();
  const client = useQueryClient();
  const [editor, open] = useState<{ profile: Profile; version: number }>();
  const [busy, wait] = useState(false);
  const [error, show] = useState("");
  const models = config.Models ?? [];
  const legacy = config.HasKey
    ? (["Summary", "Chat"] as const).filter(
        (k) =>
          config[`${k}Model` as const] &&
          !config[`${k}Model` as const].startsWith("@model/"),
      )
    : [];
  function edit(profile: Profile) {
    show("");
    open({ profile, version: config.Version });
  }
  async function persist(ModelChange: Profile, Key: string, Remove = false) {
    if (busy) return;
    const Version = editor?.version ?? config.Version;
    wait(true);
    show("");
    try {
      await api(path, {
        method: "PUT",
        body: { ModelChange, Key, Remove, Version },
      });
      open(undefined);
      await client.invalidateQueries({ queryKey: [path] });
      const fresh = client.getQueryData<Config>([path]);
      if (fresh?.Version === Version + 1) onSaved(fresh);
    } catch (e) {
      show(message(e, ui));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <small>{ui("modelHint")}</small>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={locked || busy || !config.Ready}
          onClick={() =>
            edit({
              ID: "",
              Name: "",
              URL: config.URL,
              Model: "",
              Input: 0,
              Output: 0,
              Effort: "",
            })
          }
        >
          <Plus />
          {ui("addModel")}
        </Button>
      </div>
      {legacy.map((k) => {
        const id = config[`${k}Model` as const];
        return (
          <div
            key={k}
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              {k === "Summary" ? ui("summaryModel") : ui("modelId")} · {id}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={locked || busy}
              onClick={() =>
                edit({
                  ID: "",
                  Name: id,
                  Model: id,
                  URL: config.URL,
                  Input: config[`${k}Input` as const],
                  Output: config[`${k}Output` as const],
                  Effort: config[`${k}Effort` as const],
                })
              }
            >
              {ui("addModel")}
            </Button>
          </div>
        );
      })}
      {models.length > 0 && (
        <div className="model-table">
          <div className="model-line text-xs text-muted-foreground bg-muted/50">
            <span>{ui("modelName")}</span>
            <span>{ui("modelId")}</span>
            <span>{ui("thinkingMode")}</span>
            <span />
          </div>
          {models.map((m) => (
            <div className="model-line" key={m.ID}>
              <span className="font-medium">
                {m.Name}
                <small className="block">{URL.parse(m.URL)?.host}</small>
              </span>
              <span>{m.Model}</span>
              <span>
                {!m.Effort
                  ? ui("modelDefault")
                  : m.Effort === "none"
                    ? ui("disableThinking")
                    : m.Effort}
              </span>
              <div className="flex items-center justify-end gap-1">
                <button
                  type="button"
                  disabled={locked || busy}
                  aria-label={ui("editModel") + " · " + m.Name}
                  onClick={() => edit(m)}
                >
                  <Pencil size={15} />
                </button>
                <button
                  type="button"
                  disabled={
                    locked ||
                    busy ||
                    config.SummaryModel === m.ID ||
                    config.ChatModel === m.ID
                  }
                  aria-label={ui("deleteModel") + " · " + m.Name}
                  onClick={async () => {
                    if (await ask(ui("deleteModel") + " · " + m.Name + "?"))
                      void persist(m, "", true);
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {error && !editor && <p role="alert">{error}</p>}
      {editor && (
        <ModelEditor
          profile={editor.profile}
          config={config}
          busy={busy}
          error={error}
          close={() => {
            open(undefined);
            show("");
          }}
          save={persist}
        />
      )}
    </>
  );
}
function ModelEditor({
  profile,
  config,
  busy,
  error,
  close,
  save,
}: {
  profile: Profile;
  config: Config;
  busy: boolean;
  error: string;
  close: () => void;
  save: (m: Profile, key: string) => Promise<void>;
}) {
  const ui = useSettingsText();
  const [v, set] = useState(profile);
  const [key, secret] = useState("");
  const update = (patch: Partial<Profile>) => set({ ...v, ...patch });
  const effort = v.Effort;
  const thinking = !!effort && effort !== "none";
  const keep = profile.URL === v.URL && (!!profile.ID || config.HasKey);
  return (
    <TranslationSheet
      title={ui(profile.ID ? "editModel" : "addModel")}
      description={ui("modelHint")}
      close={close}
      busy={busy}
      dirty={v !== profile || !!key}
      footer={
        <>
          {error && (
            <p className="text-destructive w-full" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" form="model-editor" disabled={busy}>
            {ui("saveModel")}
          </Button>
        </>
      }
    >
      <form
        id="model-editor"
        inert={busy}
        className="grid gap-4 text-sm [&_label]:grid [&_label]:gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void save(v, key);
        }}
      >
        <label>
          {ui("modelName")}
          <input
            required
            maxLength={100}
            value={v.Name}
            onChange={(e) => update({ Name: e.target.value })}
          />
        </label>
        <label>
          {ui("openaiCompatibleEndpoint")}
          <input
            type="url"
            required
            value={v.URL}
            onChange={(e) => update({ URL: e.target.value })}
          />
        </label>
        {/^http:/i.test(v.URL) && (
          <small className="text-destructive">
            {ui("httpSendsKeysAndContentInPlainText")}
          </small>
        )}
        <label>
          API Key
          <input
            type="password"
            autoComplete="new-password"
            required={!keep}
            placeholder={
              keep
                ? ui("encryptedLeaveBlankToKeepTheCurrentKey")
                : ui("providerApiKey")
            }
            value={key}
            onChange={(e) => secret(e.target.value)}
          />
        </label>
        {!!profile.ID && !keep && !key && (
          <small>{ui("enterYourKeyAgainWhenChangingTheEndpoint")}</small>
        )}
        <label>
          {ui("modelId")}
          <input
            required
            maxLength={200}
            value={v.Model}
            placeholder={ui("enterModelId")}
            onChange={(e) => update({ Model: e.target.value })}
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label>
            <DeskText>{ui("thinkingMode")}</DeskText>
            <select
              value={thinking ? "on" : effort}
              onChange={(e) =>
                update({
                  Effort: e.target.value === "on" ? "medium" : e.target.value,
                })
              }
            >
              <option value="">{ui("modelDefault")}</option>
              <option value="none">{ui("disableThinking")}</option>
              <option value="on">{ui("enableThinking")}</option>
            </select>
          </label>
          <label>
            <DeskText>{ui("reasoningEffort")}</DeskText>
            <select
              value={thinking ? effort : ""}
              disabled={!thinking}
              onChange={(e) => update({ Effort: e.target.value })}
            >
              {!thinking && <option value="">—</option>}
              {["low", "medium", "high", "max"].map((level, i) => (
                <option key={level} value={level}>
                  {ui.label(["低", "中", "高", "最大"][i])} · {level}
                </option>
              ))}
            </select>
          </label>
          <label>
            <DeskText>{ui("inputTokenLimitEstimated")}</DeskText>
            <input
              type="number"
              min={1024}
              max={262144}
              placeholder={ui("default")}
              value={v.Input || ""}
              onChange={(e) => update({ Input: Number(e.target.value) })}
            />
          </label>
          <label>
            <DeskText>{ui("maxOutputTokens")}</DeskText>
            <input
              type="number"
              min={64}
              max={32768}
              placeholder={ui("default")}
              value={v.Output || ""}
              onChange={(e) => update({ Output: Number(e.target.value) })}
            />
          </label>
        </div>
      </form>
    </TranslationSheet>
  );
}
