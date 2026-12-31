"use client";
import { useCommonText } from "@/lib/i18n/common";

import { createMotion } from "@site/home-motion";
import { previewSettings, type MotionConfig } from "@/motion/settings";
import { verifiedMotion } from "@site/motion-registry";
import { splitLanguage } from "@/lib/i18n/reading";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

export function HomeHeader({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const header = ref.current!;
    function measure() {
      header.parentElement?.style.setProperty(
        "--nav-height",
        header.offsetHeight + "px",
      );
    }
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(header);
    return () => resize.disconnect();
  }, []);
  return <header ref={ref}>{children}</header>;
}

export function HomeHero({
  animations,
  library,
  settings,
  intro,
  children,
}: {
  animations: boolean;
  library: string;
  settings?: MotionConfig;
  intro: React.ReactNode;
  children: React.ReactNode;
}) {
  const ui = useCommonText();
  const { path: pathname } = splitLanguage(usePathname());
  const enabled =
    pathname === "/" ||
    pathname === "/categories" ||
    pathname.startsWith("/categories/");
  const hero = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = hero.current!;
    const container = stage.current!;
    if (!enabled) return;
    const header = container.querySelector<HTMLElement>(".with-hero > header")!;
    const content = container.querySelectorAll<HTMLElement>(
      ".with-hero > :is(main, footer)",
    );
    const down = element.querySelector<HTMLAnchorElement>(".hero-down")!;
    const restoration = history.scrollRestoration;
    const preview = previewSettings();
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let motion: ReturnType<typeof createMotion> | undefined;
    let generation = 0;
    let feed =
      container.hasAttribute("data-docked") ||
      splitLanguage(location.pathname).path !== "/" ||
      !!location.hash ||
      history.state?.kcFeed === performance.timeOrigin;
    let lastWheel = -Infinity;
    let lastDelta = 0;
    let distance = 0;
    let firstUp = false;
    let atTop = scrollY <= 0;
    let touch: Touch | undefined;

    function finish(keepEntrances = false) {
      firstUp = false;
      if (motion?.turning) window.scrollTo(0, 0);
      motion?.clear(keepEntrances);
      container.removeAttribute("data-turning");
      container.toggleAttribute("data-docked", feed);
      element.inert = feed;
      header.inert = false;
      content.forEach((item) => {
        item.inert = !feed;
      });
      history.scrollRestoration = feed ? restoration : "manual";
      if (motion && !reduced.matches) {
        if (feed) motion.enterFeed();
        else motion.prewarm();
      }
      // Restore the same view on history traversal, but show the Hero on a new document.
      // 历史导航恢复原视图，刷新产生新文档时仍显示大屏。
      if ((history.state?.kcFeed === performance.timeOrigin) !== feed)
        history.replaceState(
          { ...history.state, kcFeed: feed ? performance.timeOrigin : null },
          "",
        );
    }

    function turn() {
      if (motion?.turning) return;
      feed = !feed;
      window.scrollTo(0, 0);
      touch = undefined;
      distance = -Infinity;
      if (!motion || reduced.matches) {
        finish();
        return;
      }
      container.setAttribute("data-turning", "");
      header.inert = element.inert = true;
      if (!feed)
        content.forEach((item) => {
          item.inert = true;
        });
      motion.play(feed, finish);
    }

    function showFeed() {
      feed = true;
      finish();
    }
    function interrupt() {
      if (motion?.turning || reduced.matches) finish();
    }
    function blocked(event: Event) {
      return (
        motion?.turning ||
        event.defaultPrevented ||
        document.querySelector("dialog:modal") ||
        document.body.hasAttribute("data-scroll-locked") ||
        (event.target instanceof Element &&
          event.target.closest(
            "input, textarea, select, [contenteditable=true], dialog[open], [role=dialog], .menu-pop",
          ))
      );
    }
    function atEdge(event: Event) {
      if (blocked(event) || event.target instanceof HTMLIFrameElement)
        return false;
      if (
        feed
          ? scrollY > 0
          : element.scrollTop + element.clientHeight < element.scrollHeight - 1
      )
        return false;
      for (const item of event.composedPath()) {
        if (
          item instanceof Element &&
          item !== document.scrollingElement &&
          (feed
            ? item.scrollTop > 0
            : item.scrollTop + item.clientHeight < item.scrollHeight - 1) &&
          /auto|scroll/.test(getComputedStyle(item).overflowY)
        )
          return false;
      }
      return true;
    }
    function scrollGesture() {
      if (feed && !firstUp) {
        firstUp = true;
        return;
      }
      turn();
    }
    function wheel(event: WheelEvent) {
      if (
        event.ctrlKey ||
        event.shiftKey ||
        Math.abs(event.deltaY) <= Math.abs(event.deltaX)
      )
        return;
      // A passive wheel event may already see the destination of a scroll to the top.
      // 被动滚轮事件可能已读到到顶后的位置，结合上一帧排除这次滚动。
      const startedAtTop = atTop;
      atTop = scrollY <= 0;
      if (feed && (!startedAtTop || !atTop || event.deltaY > 0)) {
        firstUp = false;
        distance = -Infinity;
        lastWheel = -Infinity;
        return;
      }
      const delta = feed ? -event.deltaY : event.deltaY;
      const gap = event.timeStamp - lastWheel;
      // Pixel-mode mice can send distinct ticks well inside the trackpad idle interval.
      // 像素模式的鼠标也会在触控板惯性尚未超时的间隔内发出独立刻度。
      const tick =
        event.deltaMode !== 0 ||
        (gap >= 32 && delta >= 32 && delta >= lastDelta);
      if (gap > 160 || tick || delta * lastDelta < 0)
        distance = atEdge(event) ? 0 : -Infinity;
      lastWheel = event.timeStamp;
      lastDelta = delta;
      if (delta <= 0 || motion?.turning || distance === -Infinity) return;
      distance += delta * (event.deltaMode ? 32 : 1);
      if (distance >= 32 && atEdge(event)) {
        // Consume the whole gesture, including momentum after the first upward scroll.
        // 第一次上滚后，后续惯性仍属于同一个手势。
        distance = -Infinity;
        scrollGesture();
      }
    }
    function touchStart(event: TouchEvent) {
      touch =
        event.touches.length === 1 && atEdge(event)
          ? event.touches[0]
          : undefined;
    }
    function touchMove(event: TouchEvent) {
      if (!touch) return;
      const point = event.touches[0];
      const dy = (touch.clientY - point.clientY) * (feed ? -1 : 1);
      if (dy < 0 || Math.abs(touch.clientX - point.clientX) > dy) {
        touch = undefined;
        return;
      }
      if (event.cancelable) event.preventDefault();
    }
    function touchEnd(event: TouchEvent) {
      if (!touch || event.defaultPrevented) return;
      const end = event.changedTouches[0];
      const dy = (touch.clientY - end.clientY) * (feed ? -1 : 1);
      if (dy > Math.max(36, Math.abs(touch.clientX - end.clientX)))
        scrollGesture();
      touch = undefined;
    }
    function key(event: KeyboardEvent) {
      if (
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        (event.target instanceof Element &&
          event.target.closest("button, [role=button]"))
      )
        return;
      const keys = feed ? ["ArrowUp", "PageUp"] : ["ArrowDown", "PageDown"];
      const space = event.key === " " && event.shiftKey === feed;
      if ((space || keys.includes(event.key)) && atEdge(event)) {
        event.preventDefault();
        turn();
      }
    }
    function message(event: MessageEvent) {
      if (
        event.data === "kc:hero-next" &&
        !feed &&
        !blocked(event) &&
        event.source === element.querySelector("iframe")?.contentWindow
      )
        turn();
    }
    function enter(event: MouseEvent) {
      if (
        feed ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      turn();
    }
    function scroll() {
      atTop = scrollY <= 0;
      if (!atTop) firstUp = false;
    }
    function hash() {
      if (location.hash) showFeed();
    }

    let firstArticle = container.querySelector(".issues > .issue");
    const articles = new MutationObserver(() => {
      const next = container.querySelector(".issues > .issue");
      if (next === firstArticle) return;
      firstArticle = next;
      if (feed && !motion?.turning && !reduced.matches) motion?.enterFeed(true);
    });

    container.setAttribute("data-ready", "");
    if (!feed) window.scrollTo(0, 0);
    finish();
    const listeners = new AbortController();
    const { signal } = listeners;
    // Input stays live during import. A late library attaches to the current view without replaying it.
    // 按需加载期间仍可翻页。迟到的动效库按当前视图接入，不补播已结束的转场。
    function configureMotion() {
      const request = ++generation;
      container.removeAttribute("data-motion");
      delete container.dataset.motionError;
      function disable(error: unknown) {
        if (signal.aborted || request !== generation) return;
        const failed = motion;
        motion = undefined;
        articles.disconnect();
        delete container.dataset.motion;
        container.dataset.motionError =
          error instanceof Error ? error.message : "动效不可用";
        try {
          failed?.dispose();
        } finally {
          finish();
        }
      }
      if ((!animations && !preview) || reduced.matches) {
        interrupt();
        articles.disconnect();
        motion?.dispose();
        motion = undefined;
        return;
      }
      verifiedMotion(library, preview ?? settings)
        .then((create) => {
          if (signal.aborted || request !== generation) return;
          motion = createMotion(
            container,
            create({ stage: container, hero: element, header }),
            disable,
          );
          container.dataset.motion = (preview ?? settings)?.library || library;
          firstArticle = container.querySelector(".issues > .issue");
          articles.observe(container, { childList: true, subtree: true });
          if (feed) motion.enterFeed();
          else motion.prewarm();
        })
        .catch(disable);
    }
    configureMotion();
    reduced.addEventListener("change", configureMotion, { signal });
    container.addEventListener("show-feed", showFeed, { signal });
    container.addEventListener("focusin", (event) => motion?.focus(event), {
      signal,
    });
    down.addEventListener("click", enter, { signal });
    window.addEventListener("hashchange", hash, { signal });
    window.addEventListener("resize", interrupt, { signal });
    window.addEventListener("message", message, { signal });
    window.addEventListener("scroll", scroll, { signal });
    window.addEventListener("wheel", wheel, { passive: true, signal });
    window.addEventListener("touchstart", touchStart, {
      passive: true,
      signal,
    });
    window.addEventListener("touchmove", touchMove, { passive: false, signal });
    window.addEventListener("touchend", touchEnd, { signal });
    window.addEventListener("keydown", key, { signal });
    return () => {
      listeners.abort();
      history.scrollRestoration = restoration;
      articles.disconnect();
      motion?.dispose();
      header.inert = element.inert = false;
      content.forEach((item) => {
        item.inert = false;
      });
      container.removeAttribute("data-motion");
      container.removeAttribute("data-ready");
      container.removeAttribute("data-turning");
    };
  }, [enabled, animations, library, settings]);

  return (
    <div
      className="home-stage"
      ref={stage}
      data-docked={enabled ? undefined : ""}
    >
      <div className="journal home-hero" ref={hero} hidden={!enabled}>
        {intro}
        <a
          className="hero-down"
          href="#feed"
          aria-label={ui("scrollDownToArticles")}
        >
          <ChevronDown size={34} />
        </a>
      </div>
      {children}
    </div>
  );
}
