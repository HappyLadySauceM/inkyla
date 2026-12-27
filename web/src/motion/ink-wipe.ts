import type { DeskFactory, MotionFactory } from "./basic";

// An oblique edge sweeps fully beyond both ends of the viewport.
// 斜向遮罩的两端都会越过画面边缘，避免首尾残留细线。
function wipe(amount: number) {
  const edge = amount * 126 - 26;
  return `polygon(0 0, ${edge + 26}% 0, ${edge}% 100%, 0 100%)`;
}

function draw(card: HTMLElement, delay: number, duration: number) {
  return {
    clock: card.animate(
      [
        { clipPath: wipe(0), opacity: 0.25 },
        { clipPath: wipe(1), opacity: 1 },
      ],
      {
        duration,
        delay,
        fill: "backwards",
        easing: "cubic-bezier(.2,.6,.28,1)",
      },
    ),
  };
}

const inkWipe: MotionFactory = ({ hero, header }) => ({
  duration: 660,
  revealAt: 140,
  stagger: 54,
  transition() {
    return (progress) => {
      const t = progress * progress * (3 - 2 * progress);
      hero.style.clipPath = wipe(1 - t);
      header.style.opacity = String(Math.abs(1 - 2 * progress));
    };
  },
  reveal({ card }, delay) {
    return draw(card, delay, 460);
  },
  release() {
    hero.style.removeProperty("clip-path");
    header.style.removeProperty("opacity");
  },
});

export default inkWipe;
export const deskInkWipe: DeskFactory = () => (target, delay) => () =>
  draw(target.card, delay, target.duration);
