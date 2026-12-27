import type { DeskFactory, MotionFactory, MotionTarget } from "./basic";

// Keep blur on individual cards. The full-screen hero only scales and fades.
// 仅对卡片使用柔焦，首页大屏只缩放和淡出。
function focusCard(
  { card, stationary }: Pick<MotionTarget, "card" | "stationary">,
  delay: number,
  duration: number,
) {
  const frames = stationary
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [
        { opacity: 0, scale: "0.94", filter: "blur(3px)" },
        { opacity: 0.92, scale: "0.985", filter: "blur(0px)", offset: 0.64 },
        { opacity: 1, scale: "1", filter: "none" },
      ];
  return {
    clock: card.animate(frames, {
      duration,
      delay,
      fill: "backwards",
      easing: "cubic-bezier(.22,.64,.32,1)",
    }),
  };
}

const softZoom: MotionFactory = ({ hero, header }) => ({
  duration: 580,
  revealAt: 160,
  stagger: 48,
  transition() {
    return (progress) => {
      const t = progress * progress * (3 - 2 * progress);
      hero.style.scale = String(1 + 0.09 * t);
      hero.style.opacity = String(1 - t);
      header.style.opacity = String(Math.abs(1 - 2 * progress));
    };
  },
  reveal(target, delay) {
    return focusCard(target, delay, 420);
  },
  release() {
    hero.style.removeProperty("scale");
    hero.style.removeProperty("opacity");
    header.style.removeProperty("opacity");
  },
});

export default softZoom;
export const deskSoftZoom: DeskFactory = () => (target, delay) => () =>
  focusCard(target, delay, target.duration);
