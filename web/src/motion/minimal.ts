import type { DeskFactory, MotionFactory, MotionTarget } from "./basic";

const minimal: MotionFactory = ({ hero, header }) => ({
  duration: 400,
  revealAt: 160,
  stagger: 44,
  transition() {
    return (progress) => {
      hero.style.opacity = String(1 - progress);
      header.style.opacity = String(Math.abs(1 - 2 * progress));
    };
  },
  reveal(target, delay) {
    return fade(target, delay, 320);
  },
  release() {
    hero.style.removeProperty("opacity");
    header.style.removeProperty("opacity");
  },
});
export default minimal;

function fade(
  { card, stationary }: Pick<MotionTarget, "card" | "stationary">,
  delay: number,
  duration: number,
) {
  return {
    clock: card.animate(
      stationary
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, translate: "0 10px" },
            { opacity: 1, translate: "0 0" },
          ],
      { duration, delay, easing: "ease-out", fill: "backwards" },
    ),
  };
}
export const deskMinimal: DeskFactory = () => (target, delay) => () =>
  fade(target, delay, target.duration);
