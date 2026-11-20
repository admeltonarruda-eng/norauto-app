import { describe, it, expect } from "vitest";
import { urlSegura } from "./url-segura";
describe("urlSegura", () => {
  it("bloqueia javascript: e data html", () => {
    expect(urlSegura("javascript:alert(1)")).toBeUndefined();
    expect(urlSegura(" JavaScript:alert(1)")).toBeUndefined();
    expect(urlSegura("data:text/html,<script>")).toBeUndefined();
    expect(urlSegura("//evil.com")).toBeUndefined();
  });
  it("mantém links normais", () => {
    expect(urlSegura("https://x.com/a.pdf")).toBe("https://x.com/a.pdf");
    expect(urlSegura("/qr/abc")).toBe("/qr/abc");
    expect(urlSegura("data:image/png;base64,AAA")).toBe("data:image/png;base64,AAA");
  });
});
