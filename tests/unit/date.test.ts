import { describe, expect, it } from "vitest";
import { addDays, formatISODate, formatJapaneseDate, formatJapaneseMonthDay, startOfWeek } from "@/utils/date";

describe("date", () => {
  it("週の始まりは月曜になる", () => {
    expect(formatISODate(startOfWeek(new Date("2026-12-31T12:00:00+09:00")))).toBe("2026-12-28");
  });

  it("日曜は前の月曜の週に含まれる", () => {
    expect(formatISODate(startOfWeek(new Date("2027-01-03T12:00:00+09:00")))).toBe("2026-12-28");
  });

  it("年をまたいで日数を足せる", () => {
    expect(formatISODate(addDays(new Date("2026-12-31T00:00:00+09:00"), 1))).toBe("2027-01-01");
  });

  it("年月日を日本語で表示する", () => {
    expect(formatJapaneseDate("1927-07-06")).toBe("1927年7月6日");
  });

  it("UTCで前日の時刻でも日本時間の日付になる", () => {
    const date = new Date("2026-12-31T15:30:00Z");
    expect(formatISODate(date)).toBe("2027-01-01");
    expect(formatJapaneseMonthDay(date)).toBe("1月1日");
  });
});
