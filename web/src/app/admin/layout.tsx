import type { ReactNode } from "react";
export const viewport = { interactiveWidget: "resizes-content" };
export const metadata = {
  title: "博客管理",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
