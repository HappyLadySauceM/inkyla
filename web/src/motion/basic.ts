// Built-ins only animate existing elements with the browser's native clock.
// 基础动效仅使用浏览器原生动画处理现有元素。
export type MotionTarget = { card: HTMLElement; stationary: boolean };
type Entry = { clock: Animation };
export type MotionLibrary = {
  duration: number;
  revealAt: number;
  stagger: number;
  transition(
    entering: boolean,
    targets: MotionTarget[],
  ): (progress: number, now: number) => void;
  reveal(target: MotionTarget, delay: number): Entry;
  release(): void;
};
export type MotionFactory = (host: {
  stage: HTMLElement;
  hero: HTMLElement;
  header: HTMLElement;
}) => MotionLibrary;
export type DeskFactory = () => (
  target: MotionTarget & { duration: number },
  delay: number,
) => () => Entry;
