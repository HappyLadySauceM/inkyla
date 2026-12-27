// Covers share a preload horizon even when all animations are disabled.
// 所有封面共享预加载范围，关闭动效后仍然生效。
const waiting = new Map<Element, () => void>();
let observer: IntersectionObserver | undefined;

export function observeCover(layer: Element, load: () => void) {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) waiting.get(entry.target)?.();
      }
    },
    { rootMargin: "360px 0px" },
  );
  function stop() {
    observer?.unobserve(layer);
    waiting.delete(layer);
    if (!waiting.size) {
      observer?.disconnect();
      observer = undefined;
    }
  }
  waiting.set(layer, () => {
    stop();
    load();
  });
  observer.observe(layer);
  return stop;
}
