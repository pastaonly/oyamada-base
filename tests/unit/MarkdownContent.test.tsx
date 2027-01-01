import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownContent } from "@/components/common/MarkdownContent";

describe("MarkdownContent", () => {
  it("見出し・リンク・表を表示する", () => {
    render(<MarkdownContent content={"# 自己紹介\n\n[サイト](https://example.com)\n\n|a|b|\n|-|-|\n|1|2|"} />);
    expect(screen.getByRole("heading", { name: "自己紹介" })).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "サイト" });
    expect(link).toHaveAttribute("href", "https://example.com");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("埋め込みHTMLと危険なリンクを実行可能にしない", () => {
    const { container } = render(
      <MarkdownContent content={"<script>alert(1)</script>\n\n[x](javascript:alert(1))"} />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.innerHTML).not.toContain("javascript:");
  });
});
