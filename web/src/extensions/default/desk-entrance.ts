import { basicDesk } from "@/motion/basic-desk";
import { rows, items } from "@/motion/desk-items";
import type { MotionConfig } from "@/motion/settings";

const controls = 'a,button,label,input,select,textarea,[role="button"]';

// The host disposes this instance when motion is disabled or reduced motion is requested.
// 宿主关闭动效或用户切换为减少动态效果时，会销毁当前实例。
export function enter(root: HTMLElement, options: MotionConfig): () => void {
  const reveal = basicDesk(options.library);
  const body = root.querySelector<HTMLElement>(".desk-body") ?? root;
  const visited = new WeakSet<HTMLElement>();
  const pending = new Set<HTMLElement>();
  const active = new Map<HTMLElement, Animation | number>();

  function stop(card: HTMLElement) {
    const task = active.get(card);
    if (typeof task === "number") window.clearTimeout(task);
    else task?.cancel();
    active.delete(card);
    if (pending.delete(card)) viewport.unobserve(card);
    delete card.dataset.deskWaiting;
  }

  function play(card: HTMLElement, delay: number) {
    const text = card.classList.contains("desk-text");
    // Stopping a reveal on pointerdown must not move a control before pointerup.
    // 按下时停止入场动画，控件在松开前不能改变位置。
    const stationary =
      text ||
      card.matches("tr") ||
      !!card.closest(controls) ||
      !!card.querySelector(controls);
    const start = () => {
      active.delete(card);
      delete card.dataset.deskWaiting;
      if (!body.contains(card) || card.closest("[hidden]")) return;
      try {
        const { clock } = reveal(
          { card, stationary, duration: text ? 240 : 300 },
          text ? 0 : delay,
        )();
        active.set(card, clock);
        clock.onfinish = clock.oncancel = () => {
          if (active.get(card) === clock) active.delete(card);
        };
      } catch {
        // Leave the original content visible if the browser rejects an effect.
        // 浏览器不支持某个效果时保持内容可见。
      }
    };
    if (text && delay) active.set(card, window.setTimeout(start, delay));
    else start();
  }

  const viewport = new IntersectionObserver(
    (entries) => {
      // Give labels and actions on the same row a common start time.
      // 同一行内的文字与操作同时入场。
      const groups = new Map<Element, HTMLElement[]>();
      entries.sort(
        ({ boundingClientRect: a }, { boundingClientRect: b }) =>
          a.top - b.top || a.left - b.left,
      );
      for (const { target, intersectionRatio } of entries) {
        if (
          !intersectionRatio ||
          !(target instanceof HTMLElement) ||
          !pending.delete(target)
        )
          continue;
        viewport.unobserve(target);
        const group = target.closest("label," + rows) ?? target;
        const cards = groups.get(group);
        if (cards) cards.push(target);
        else groups.set(group, [target]);
      }
      const step = Math.min(42, 450 / Math.max(1, groups.size));
      let delay = 0;
      for (const group of groups.values()) {
        for (const card of group) play(card, delay);
        delay += step;
      }
    },
    { threshold: [0, 0.01] },
  );

  function collect(node: HTMLElement, replay = false) {
    if (node.closest("[contenteditable], .cm-editor, .bn-editor")) return;
    const cards = Array.from(node.querySelectorAll<HTMLElement>(items));
    if (node.matches(items)) cards.unshift(node);
    for (const card of cards) {
      if (replay) {
        stop(card);
        visited.delete(card);
      }
      if (visited.has(card) || card.closest("[hidden]")) continue;
      visited.add(card);
      pending.add(card);
      card.dataset.deskWaiting = "";
      viewport.observe(card);
    }
  }

  const changes = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof HTMLElement)
        collect(record.target, record.attributeName === "data-desk-tab");
      for (const node of record.addedNodes)
        if (node instanceof HTMLElement && body.contains(node)) collect(node);
    }
    if (records.some((record) => record.removedNodes.length)) {
      for (const card of pending) if (!body.contains(card)) stop(card);
      for (const card of active.keys()) if (!body.contains(card)) stop(card);
    }
  });

  function interact({ target }: Event) {
    if (!(target instanceof Element)) return;
    const control = target.closest(controls + "," + rows) ?? target;
    control.querySelectorAll<HTMLElement>(".desk-text").forEach(stop);
    for (let el: Element | null = target; el; el = el.parentElement) {
      if (el instanceof HTMLElement && el.matches(items)) stop(el);
      if (el === body) break;
    }
  }
  function finish() {
    for (const card of active.keys()) stop(card);
  }

  collect(body);
  changes.observe(body, {
    childList: true,
    subtree: true,
    attributeFilter: ["hidden", "data-desk-tab"],
  });
  body.addEventListener("pointerdown", interact, true);
  body.addEventListener("focusin", interact);
  window.addEventListener("resize", finish);
  return () => {
    changes.disconnect();
    viewport.disconnect();
    body.removeEventListener("pointerdown", interact, true);
    body.removeEventListener("focusin", interact);
    window.removeEventListener("resize", finish);
    pending.forEach(stop);
    finish();
  };
}
