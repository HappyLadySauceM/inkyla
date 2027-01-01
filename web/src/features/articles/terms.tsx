"use client";
import { ContentTranslation } from "@/components/language-settings";
import { useAdminText } from "@/lib/i18n/controls";

import { DeskText } from "@/components/desk-heading";
import { useState } from "react";
import { SafeLink as Link } from "@/components/providers";
import { api, message } from "@/lib/api/client";
import type { Article, Term } from "@/lib/api/types";
import { ReferenceCard } from "@/components/reference-card";
import { Badge } from "@/components/ui/badge";
import { StateBadge } from "@/components/overview";
import { useData, useTerms, useStats } from "@/lib/api/desk";
import { ask, ListFeedback, useAction, useListPage } from "@/components/desk-data";
import { colorFor } from "@/lib/headings";
import { Hash, Folder, ArrowUpRight } from "lucide-react";

import { ConfigSheet } from "./config-sheet";
export function Terms({ kind }: { kind: Term["kind"] }) {
  const ui = useAdminText();

  const data = useTerms(),
    stats = useStats(),
    { run, busy } = useAction();
  const [item, edit] = useState<Term>(),
    [open, toggle] = useState(false),
    [query, search] = useState(""),
    [sort, order] = useState("count"),
    [color, paint] = useState("");
  const linked = useData<{ rows: Article[]; total: number }>(
    "/admin/articles?page=1&compact=1&limit=100&" +
      (kind === "tags" ? "tag" : "category") +
      "=" +
      item?.slug,
    !!item && open,
  );
  function configure(t?: Term) {
    edit(t);
    paint(colorFor(t?.slug || kind, t?.color));
    toggle(true);
  }
  const title = kind === "categories" ? ui("categories") : ui("tags"),
    path = "/admin/terms/" + kind + "/";
  const fields = (t?: Term) => (
    <form
      id="config-form"
      className="fields"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget,
          d = Object.fromEntries(new FormData(form));
        run(async () => {
          await api(path + (t?.slug || d.slug), {
            method: t ? "PATCH" : "POST",
            body: {
              name: d.name,
              color: d.color || "",
              icon: d.icon || "",
              priority: Number(d.priority || 0),
            },
          });
          form.reset();
          edit(undefined);
          toggle(false);
        });
      }}
    >
      <input
        name="name"
        placeholder={title + ui("name")}
        defaultValue={t?.name}
        required
        maxLength={40}
      />
      {!t && (
        <input
          placeholder={ui("slugForExampleDesign")}
          required
          name="slug"
          pattern="[a-z0-9][a-z0-9\-]{0,39}"
        />
      )}
      <label>
        <DeskText>{ui("cardColor")}</DeskText>
        <input
          aria-label={ui("cardColor")}
          type="color"
          name="color"
          value={color}
          onChange={(e) => paint(e.target.value)}
        />
      </label>
      {t && (
        <small>
          <DeskText>
            {ui("permalink")}
            {kind}/{t.slug}
          </DeskText>
        </small>
      )}
      {kind === "categories" && (
        <>
          <select
            aria-label={ui("categoryIcon")}
            name="icon"
            defaultValue={t?.icon}
          >
            {["", "Code", "Server", "Coffee", "Terminal", "Layers"].map(
              (v, i) => (
                <option key={v} value={v}>
                  {
                    [
                      ui("folder"),
                      ui("code"),
                      ui("server"),
                      ui("coffee"),
                      ui("terminal"),
                      ui("layers"),
                    ][i]
                  }
                </option>
              ),
            )}
          </select>
          <select
            aria-label={ui("featuredOnHomepage")}
            name="priority"
            defaultValue={t?.priority}
          >
            {[
              ui("notFeatured"),
              ui("firstOnHomepage"),
              ui("secondOnHomepage"),
              ui("thirdOnHomepage"),
            ].map((v, i) => (
              <option key={v} value={i}>
                {v}
              </option>
            ))}
          </select>
        </>
      )}
    </form>
  );
  const count = (t: Term) => stats.data?.[kind]?.[t.slug] || 0;
  const rows = data.data
    ?.filter(
      (t) =>
        t.kind === kind &&
        (t.name + " " + t.slug).toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "count"
        ? count(b) - count(a)
        : a.name.localeCompare(b.name, "zh"),
    );
  const { visible, pager } = useListPage(
    rows ?? [],
    JSON.stringify([kind, query, sort]),
    12,
  );
  return (
    <>
      <div className="row">
        <h1>
          {title}
          {ui("management")}
        </h1>
        <button className="solid" onClick={() => configure()}>
          <DeskText>
            {ui("create3")}
            {title}
          </DeskText>
        </button>
      </div>
      <div className="bar">
        <input
          placeholder={ui("search") + title + ui("orSlug")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label={ui("sort")}
          value={sort}
          onChange={(e) => order(e.target.value)}
        >
          <option value="count">{ui("postCount2")}</option>
          <option value="name">{ui("sortByName")}</option>
        </select>
        <small>
          {rows?.length || 0} {ui("keys")}
          {title}
        </small>
      </div>
      <div className="term-cards">
        {visible.map((t) => (
          <button
            className="term-tile"
            key={t.slug}
            onClick={() => configure(t)}
            style={{ color: colorFor(t.slug, t.color) }}
          >
            <span>
              {kind === "tags" ? <Hash /> : <Folder />}
              <ArrowUpRight size={16} />
            </span>
            <strong>
              <DeskText>{t.name}</DeskText>
            </strong>
            <span>
              <DeskText>/{t.slug}</DeskText>
              <b>
                <DeskText>
                  {stats.data
                    ? count(t) + (" " + ui("posts2"))
                    : stats.error
                      ? ui("statisticsUnavailable")
                      : ui("counting")}{" "}
                  {!!t.priority && " " + ui("featured") + " " + t.priority}
                </DeskText>
              </b>
            </span>
          </button>
        ))}
      </div>
      {pager}
      {!rows?.length && (
        <div className="empty">
          <ListFeedback
            error={data.error ? message(data.error, ui) : undefined}
            loading={data.isLoading ? ui("loading") : undefined}
            empty={ui("noMatches") + title}
          />
        </div>
      )}
      <ConfigSheet
        open={open}
        close={() => toggle(false)}
        compact={kind === "tags"}
        title={(item ? ui("edit2") : ui("create3")) + title}
        description={ui("changeTheNameAndColorWithoutAffectingExisting")}
        busy={busy}
        submit={item ? ui("saveChanges") : ui("confirmCreation")}
      >
        {fields(item)}
        {item && <ContentTranslation kind={kind} id={item.slug} />}
        {item && (
          <>
            <section className="references">
              <h3>
                <span>
                  <DeskText>{ui("linkedPosts")}</DeskText>
                </span>
                <small>
                  {linked.data?.total ?? count(item)} {ui("posts2")}
                </small>
              </h3>
              {linked.error ? (
                <p role="alert">
                  {message(linked.error, ui)}{" "}
                  <button
                    className="action-link"
                    onClick={() => void linked.refetch()}
                  >
                    {ui("retry")}
                  </button>
                </p>
              ) : linked.isPending ? (
                <p role="status">{ui("loading3")}</p>
              ) : linked.data.rows.length ? (
                <>
                  <ul>
                    {linked.data.rows.map((a) => (
                      <li data-desk-item key={a.id}>
                        <ReferenceCard articleId={a.id} title={a.title}>
                          <StateBadge a={a} />
                          <Badge variant="outline">
                            <DeskText>
                              {ui("revision2")} {a.revision}
                            </DeskText>
                          </Badge>
                        </ReferenceCard>
                      </li>
                    ))}
                  </ul>
                  {linked.data.total > linked.data.rows.length && (
                    <Link
                      className="action-link mt-3 inline-block"
                      href={
                        "/admin/posts?" +
                        new URLSearchParams({
                          [kind === "tags" ? "tag" : "category"]: item.slug,
                        })
                      }
                    >
                      <DeskText>{ui("viewAllLinkedPosts")}</DeskText>
                    </Link>
                  )}
                </>
              ) : (
                <p>{ui("noLinkedPosts")}</p>
              )}
            </section>
            <button
              className="text-destructive mt-auto"
              disabled={busy}
              onClick={async () => {
                if (await ask(ui("delete2") + item.name + "」？"))
                  run(async () => {
                    await api(path + item.slug, { method: "DELETE" });
                    toggle(false);
                  });
              }}
            >
              <DeskText>
                {ui("delete")}
                {title}
              </DeskText>
            </button>
          </>
        )}
      </ConfigSheet>
    </>
  );
}
