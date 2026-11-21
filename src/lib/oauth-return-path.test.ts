import { describe, expect, it } from "vitest";
import { oauthReturnPath } from "./oauth-return-path";

describe("OAuth return path", () => {
  it("keeps the authorization ID and fragment", () => expect(oauthReturnPath("/.lovable/oauth/consent?authorization_id=abc#review")).toBe("/.lovable/oauth/consent?authorization_id=abc#review"));
  it.each(["https://outside.invalid", "//outside.invalid", "/\\outside.invalid", "/ok\nwrong", null, 4])("rejects unsafe return %s", value => expect(oauthReturnPath(value)).toBe("/"));
  it("preserves existing local QR returns", () => expect(oauthReturnPath("/qr/manutencao/ABC1234")).toBe("/qr/manutencao/ABC1234"));
});