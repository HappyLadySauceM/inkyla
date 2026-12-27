import { freeMotion } from "@/motion/builtins";

export async function deploymentMotion(id?: string) {
  return id && freeMotion(id) ? id : "minimal";
}
