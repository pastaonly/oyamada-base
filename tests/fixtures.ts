import type { AppUser } from "@/types/user";

export function buildUser(overrides: Partial<AppUser> = {}): AppUser {
  return {
    uid: "alice",
    email: "alice@example.com",
    displayName: "Alice",
    nickname: "アリス",
    bio: "",
    photoURL: "",
    isAdmin: false,
    memberType: null,
    contributionSummary: { cleaningCount: 0, lastCleaningAt: null, weeklyUsageCount: 0 },
    ...overrides,
  };
}
