import type { MotionLibrary, MotionTarget } from "@/motion/basic";

const articles = ".issues > .issue";
const row = ".site-counts > div";
const feed = `${articles}, .rail-item > section, ${row}`;
const scene = `.announcement, .mosaic > *, .category-tabs, ${feed}`;
const rowThreshold = 0.8;

function target(card: HTMLElement): MotionTarget {
  return {
    card,
    stationary: card.matches(row) || !!card.querySelector(".site-counts"),
  };
}

function visible(card: HTMLElement) {
  const rect = card.getBoundingClientRect();
  const height = Math.min(innerHeight, rect.bottom) - Math.max(0, rect.top);
  return (
    rect.width > 0 &&
    height > 0 &&
    (!card.matches(row) || height >= rect.height * rowThreshold)
  );
}

export function createMotion(
  stage: HTMLElement,
  library: MotionLibrary,
  onFailure?: (error: unknown) => void,
) {
  let frame: number | undefined;
  const cleanup = new Map<HTMLElement, () => void>();

  function reset(card: HTMLElement) {
    cleanup.get(card)?.();
    cleanup.delete(card);
  }

  function reveal(item: MotionTarget, delay: number) {
    const { card } = item;
    reset(card);
    if (card.matches(":focus-within")) return;
    const { clock } = library.reveal(item, delay);
    card.setAttribute("data-forming", "");
    clock.onfinish = clock.oncancel = () => reset(card);
    cleanup.set(card, () => {
      clock.onfinish = clock.oncancel = null;
      clock.cancel();
      card.removeAttribute("data-forming");
    });
  }

  const observer =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver(
          (entries) => {
            let delay = 0;
            for (const entry of entries) {
              const card = entry.target as HTMLElement;
              if (
                !entry.isIntersecting ||
                !cleanup.has(card) ||
                !card.hasAttribute("data-queued") ||
                (card.matches(row) && entry.intersectionRatio < rowThreshold)
              )
                continue;
              try {
                reveal(target(card), delay);
                delay = Math.min(200, delay + library.stagger);
              } catch (error) {
                clear();
                onFailure?.(error);
                return;
              }
            }
          },
          { threshold: [0, rowThreshold] },
        );

  function enterFeed(newList = false) {
    if (!observer) return;
    // Pagination replaces articles only. Leave the sidebar and its animations intact.
    // 分页仅替换文章，不打断侧栏入场或重新隐藏已显示的统计行。
    for (const card of cleanup.keys()) if (!stage.contains(card)) reset(card);
    const cards = Array.from(
      stage.querySelectorAll<HTMLElement>(newList ? articles : feed),
    );
    const pending = cards.filter(
      (card) =>
        !cleanup.has(card) &&
        !card.matches(":focus-within") &&
        (newList || !visible(card)),
    );
    for (const card of pending) {
      const opacity = card.style.opacity;
      card.setAttribute("data-queued", "");
      card.style.opacity = "0";
      cleanup.set(card, () => {
        observer.unobserve(card);
        card.removeAttribute("data-queued");
        card.style.opacity = opacity;
      });
      observer.observe(card);
    }
  }

  function clear(keepEntrances = false) {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
    if (!keepEntrances) {
      observer?.disconnect();
      for (const card of cleanup.keys()) reset(card);
    }
    library.release();
  }

  function play(entering: boolean, finish: (keepEntrances?: boolean) => void) {
    function fail(error: unknown) {
      clear();
      if (onFailure) onFailure(error);
      else finish();
    }
    try {
      clear();
      const cards = Array.from(stage.querySelectorAll<HTMLElement>(scene))
        .filter(visible)
        .map(target);
      const paint = library.transition(entering, cards);
      if (entering && cards.length) {
        const step = Math.min(library.stagger, 450 / cards.length);
        cards.forEach((item, index) =>
          reveal(item, library.revealAt + index * step),
        );
      }
      const start = performance.now();
      function tick(now: number) {
        const elapsed = Math.min(
          1,
          Math.max(0, (now - start) / library.duration),
        );
        const progress = entering ? elapsed : 1 - elapsed;
        stage.toggleAttribute("data-docked", progress >= 0.5);
        try {
          paint(progress, now);
        } catch (error) {
          fail(error);
          return;
        }
        if (elapsed === 1) finish(entering);
        else frame = requestAnimationFrame(tick);
      }
      tick(start);
    } catch (error) {
      fail(error);
    }
  }

  return {
    get turning() {
      return frame !== undefined;
    },
    play,
    enterFeed,
    clear,
    focus(event: FocusEvent) {
      if (!(event.target instanceof Element)) return;
      for (const card of cleanup.keys())
        if (card.contains(event.target)) reset(card);
    },
    prewarm() {
      // Native effects need no preparation before a turn.
      // 原生动效不需要在翻页前预处理。
    },
    dispose: () => clear(),
  };
}
