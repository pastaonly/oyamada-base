import type { SpaceKey } from "@/constants/schedule";

const DEFAULT_SPACE_ORDER: SpaceKey[] = ["front", "back", "living"];

// 優先部屋を先頭にし、残りは通常の順番で並べる
export function buildSpaceOrder(preferredRoom: SpaceKey | null): SpaceKey[] {
  if (!preferredRoom) {
    return DEFAULT_SPACE_ORDER;
  }
  return [preferredRoom, ...DEFAULT_SPACE_ORDER.filter((space) => space !== preferredRoom)];
}
