"use client";
import { ask } from "./desk-data";

import { useContext, useState } from "react";
import { Globe, LoaderCircle, LockKeyhole } from "lucide-react";
import { translatePosts } from "@site/post-translation";
import type { Article } from "@/lib/api/types";
import { api, message } from "@/lib/api/client";
import type { Languages as Settings } from "@/lib/i18n/reading";
import { translation } from "@/lib/i18n/catalogs";
import { localeNames } from "@/lib/i18n/locale";
import { useEditorText } from "@/lib/i18n/controls";
import { useFeature } from "@/lib/features";
import { OpenLicense } from "./feature-hint";
import { tip } from "./ui/tips";

export function PostTranslation({
  posts,
  batch = false,
  only,
  disabled,
  done,
  detail = false,
}: {
  posts: Article[];
  batch?: boolean;
  only?: Settings["enabled"];
  disabled?: boolean;
  done?: () => void;
  detail?: boolean;
}) {
  const ui = useEditorText();
  const t = translation.useText(ui.locale);
  const allowed = useFeature("ai.translate");
  const activate = useContext(OpenLicense);
  const [pending, setPending] = useState(false);
  const published = posts.filter((a) => a.published_revision);
  const label = only
    ? ui("aiTranslation") + " · " + t("waiting") + " (" + only.length + ")"
    : batch
      ? ui("translateSelected")
      : ui("aiTranslation");
  const description = only
    ? label
    : !allowed
      ? label + " · Pro"
      : !published.length
        ? ui("publishTheArticleFirst")
        : ui("translateThePublishedVersionAndPublishInAll");
  async function submit() {
    if (!allowed || !translatePosts) return activate();
    setPending(true);
    try {
      const { enabled } = await api<Settings>("/admin/languages");
      if (published.some((a) => !a.source_locale))
        throw Error(ui("refreshAndTryAgain"));
      const targets = published.flatMap((a) =>
        enabled
          .filter(
            (code) =>
              code !== a.source_locale && (!only || only.includes(code)),
          )
          .map((locale) => ({ id: a.id, locale })),
      );
      if (!targets.length) {
        tip(ui("enableMoreReadingLanguagesInSiteSettings"), "error");
        return;
      }
      if (
        batch &&
        !(await ask(
          t("review") +
            "\n" +
            [...new Set(targets.map((x) => localeNames[x.locale]))].join(
              " · ",
            ) +
            " × " +
            targets.length,
        ))
      )
        return;
      tip(await translatePosts(targets, batch, ui.locale));
      done?.();
    } catch (error) {
      tip(message(error, ui), "error");
    } finally {
      setPending(false);
    }
  }
  return (
    <button
      type="button"
      className="post-translate relative inline-flex items-center justify-center gap-2"
      title={description}
      aria-label={label}
      disabled={disabled || pending || (allowed && !published.length)}
      onClick={submit}
    >
      {pending ? (
        <LoaderCircle size={16} className="animate-spin" />
      ) : (
        <Globe size={16} />
      )}
      {!allowed && <LockKeyhole className="translation-lock" size={10} />}
      {detail && label}
    </button>
  );
}
