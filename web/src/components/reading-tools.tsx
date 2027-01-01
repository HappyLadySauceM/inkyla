"use client";
import { navigation as navCatalog } from "@/lib/i18n/catalogs";
import { blog as blogCatalog } from "@/lib/i18n/catalogs";
import { observeCover } from "@/motion/resources";
import { useState, useEffect, useRef } from "react";
import { Search, ArrowUpRight, ListTree } from "lucide-react";
import { Modal } from "./ui/modal";
import Link, { useLinkStatus } from "next/link";
export function Opening() {
  const t = blogCatalog.useText(splitLanguage(usePathname()).locale ?? "zh-CN");
  const { pending } = useLinkStatus();
  return pending ? (
    <span
      className="absolute inset-0 grid place-items-center bg-black/40 text-white text-sm z-10"
      role="status"
    >
      {t("opening")}
    </span>
  ) : null;
}
import Image from "next/image";
import { MediaImage } from "@/components/media-image";
import type { Article } from "@/lib/api/types";
import { usePathname } from "next/navigation";
import { localPath, splitLanguage } from "@/lib/i18n/reading";
export function QuickSearch() {
  const { locale } = splitLanguage(usePathname());
  const labels = navCatalog.useText(locale ?? "zh-CN");
  const t = blogCatalog.useText(locale ?? "zh-CN");
  const [open, set] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        set(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <>
      <button aria-label={labels("searchPosts")} onClick={() => set(true)}>
        <Search size={20} />
      </button>
      <Modal
        title={labels("searchPosts")}
        description={t("hint")}
        open={open}
        onClose={() => set(false)}
      >
        <form className="lookup" action={localPath(locale, "/search")}>
          <input
            aria-label={labels("searchPosts")}
            name="q"
            maxLength={60}
            placeholder={t("keywords")}
            required
          />
          <button>{labels("search")}</button>
        </form>
      </Modal>
    </>
  );
}
export function CoverImage({
  src,
  position,
  title,
  hero,
}: {
  src: string;
  position: string;
  title: string;
  hero: boolean;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(hero);
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (near || !layer.current) return;
    return observeCover(layer.current, () => setNear(true));
  }, [near]);
  if (!src || failed) return <span className="missing-cover">{title[0]}</span>;
  const image = (
    <MediaImage
      fill
      edge={hero ? 1600 : 640}
      alt=""
      style={{ objectPosition: position || "center" }}
      src={src}
      decoding="async"
      loading={hero ? "eager" : "lazy"}
      onError={() => fail(true)}
    />
  );
  return (
    <div ref={layer} className="cover-layer">
      {near ? image : <noscript>{image}</noscript>}
    </div>
  );
}
export function Spotlight({
  posts,
}: {
  posts: Pick<Article, "title" | "cover" | "cover_position" | "slug">[];
}) {
  const { locale } = splitLanguage(usePathname());
  const t = blogCatalog.useText(locale ?? "zh-CN");
  const [idx, show] = useState(0),
    [paused, pause] = useState(false);
  useEffect(() => {
    if (
      paused ||
      posts.length < 2 ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const timer = setInterval(() => show((n) => (n + 1) % posts.length), 7500);
    return () => clearInterval(timer);
  }, [paused, posts.length]);
  const a = posts[idx] || posts[0];
  if (!a) return <div className="features blank">{t("waiting")}</div>;
  return (
    <section
      className="features"
      onMouseEnter={() => pause(true)}
      onMouseLeave={() => pause(false)}
      onFocus={() => pause(true)}
      onBlur={() => pause(false)}
    >
      <Link
        prefetch={false}
        href={localPath(locale, "/posts/" + a.slug)}
        key={a.slug}
      >
        <Opening />
        {a.cover && (
          <CoverImage
            src={"/api/v1/files/" + a.cover + "/bytes"}
            position={a.cover_position || "center"}
            title={a.title}
            hero={false}
          />
        )}
        <div>
          <span>✦ {t("featured")}</span>
          <h2>
            {a.title}
            <ArrowUpRight />
          </h2>
        </div>
      </Link>
      {posts.length > 1 && (
        <div className="dots">
          {posts.map((p, i) => (
            <button
              key={p.slug}
              aria-label={t("pick") + " · " + p.title}
              aria-pressed={idx === i}
              onClick={() => show(i)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
export function ReadingTools({
  links,
}: {
  links: { id: string; text: string; level: number }[];
}) {
  const t = blogCatalog.useText(splitLanguage(usePathname()).locale ?? "zh-CN");
  const [copied, copy] = useState<"copy" | "copied" | "failed">("copy"),
    [toc, menu] = useState(false);
  const [active, set] = useState(""),
    [src, zoom] = useState(""),
    [percent, progress] = useState(0);
  useEffect(() => {
    const headings = [
      ...document.querySelectorAll<HTMLElement>(
        ".story .reading :is(h1,h2,h3,h4,h5,h6)",
      ),
    ];
    const update = () => {
      // Markdown headings follow document order. Read live positions so late images stay accurate.
      // 正文标题按文档顺序排列。二分时读取实时位置，避免图片加载后目录定位失效。
      let low = 0;
      let high = headings.length;
      while (low < high) {
        const mid = Math.floor((low + high) / 2);
        if (headings[mid].getBoundingClientRect().top <= 120) low = mid + 1;
        else high = mid;
      }
      set(headings[Math.max(0, low - 1)]?.id ?? "");
      progress(
        Math.min(
          100,
          (100 * scrollY) /
            Math.max(1, document.documentElement.scrollHeight - innerHeight),
        ),
      );
    };
    const open = (e: MouseEvent) => {
      if (
        e.target instanceof HTMLImageElement &&
        e.target.closest(".story article") &&
        !e.target.closest("a")
      )
        zoom(e.target.dataset.original || e.target.src);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    document.addEventListener("click", open);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("click", open);
    };
  }, [links]);
  return (
    <>
      <div className="read-actions">
        {!!links.length && (
          <button aria-haspopup="dialog" aria-expanded={toc} onClick={() => menu(true)}>
            {t("toc")}
          </button>
        )}
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(location.href);
              copy("copied");
            } catch {
              copy("failed");
            }
            setTimeout(() => copy("copy"), 1800);
          }}
        >
          {t(copied)}
        </button>
        <button
          onClick={() =>
            window.scrollTo({
              top: 0,
              behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
                ? "auto"
                : "smooth",
            })
          }
        >
          ↑ {t("top")}
        </button>
      </div>
      <Modal
        open={toc}
        title={t("contents")}
        description={t("jump")}
        onClose={() => menu(false)}
      >
        {links.map((h) => (
          <a
            key={h.id}
            aria-current={h.id === active ? "location" : undefined}
            href={"#" + h.id}
            onClick={() => menu(false)}
          >
            {h.text}
          </a>
        ))}
      </Modal>
      <div className="read-meter" style={{ width: percent + "%" }} />
      {links.length > 0 && (
        <aside>
          <h3>
            <ListTree size={18} />
            {t("contents")}
          </h3>
          {links.map((h, i) => (
            <a
              key={i}
              aria-current={h.id === active ? "location" : undefined}
              href={"#" + h.id}
              style={{ paddingLeft: 10 + Math.max(0, h.level - 2) * 12 }}
            >
              {h.text}
            </a>
          ))}
        </aside>
      )}
      <Modal
        open={!!src}
        title={t("view")}
        description={t("close")}
        wide
        onClose={() => zoom("")}
      >
        {src && (
          <Image
            unoptimized
            width={1400}
            height={840}
            src={src}
            alt={t("enlarged")}
            className="max-h-[65vh] object-contain"
          />
        )}
      </Modal>
    </>
  );
}
