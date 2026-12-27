import type { DeskFactory, MotionFactory, MotionTarget } from "./basic";

function unfold(
  { card, stationary }: Pick<MotionTarget, "card" | "stationary">,
  delay: number,
  duration: number,
) {
  const tilt = stationary ? "none" : "perspective(850px) rotateX(-42deg)";
  return {
    clock: card.animate(
      [
        { transformOrigin: "center top", transform: tilt, opacity: 0 },
        { transformOrigin: "center top", transform: "none", opacity: 1 },
      ],
      {
        duration,
        delay,
        fill: "backwards",
        easing: "cubic-bezier(.2,.8,.16,1)",
      },
    ),
  };
}

const pageTurn: MotionFactory = ({ hero, header }) => ({
  duration: 760,
  revealAt: 235,
  stagger: 65,
  transition() {
    hero.style.transformOrigin = "left center";
    return (progress) => {
      const t = progress * progress * (3 - 2 * progress);
      hero.style.transform = `perspective(180vw) rotateY(${t * -90}deg)`;
      hero.style.opacity = String(Math.min(1, 2.5 * (1 - t)));
      header.style.opacity = String(Math.abs(1 - 2 * progress));
    };
  },
  reveal(target, delay) {
    return unfold(target, delay, 510);
  },
  release() {
    hero.style.removeProperty("transform-origin");
    hero.style.removeProperty("transform");
    hero.style.removeProperty("opacity");
    header.style.removeProperty("opacity");
  },
});

export default pageTurn;
export const deskPageTurn: DeskFactory = () => (target, delay) => () =>
  unfold(target, delay, target.duration);
