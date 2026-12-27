import { deskMinimal } from "./minimal";
import { deskInkWipe } from "./ink-wipe";
import { deskPageTurn } from "./page-turn";
import { deskSoftZoom } from "./soft-zoom";

export function basicDesk(id: string) {
  switch (id) {
    case "inkyla:soft-zoom":
      return deskSoftZoom();
    case "inkyla:ink-wipe":
      return deskInkWipe();
    case "inkyla:page-turn":
      return deskPageTurn();
    default:
      return deskMinimal();
  }
}
