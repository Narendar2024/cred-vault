import { describe, expect, it } from "vitest";
import {
  MASKED_PASSWORD,
  displayPassword,
  shouldIgnoreReveal,
} from "./revealState.js";

describe("reveal handling", () => {
  it("drops a reveal response after the user switches clients", () => {
    expect(
      shouldIgnoreReveal({
        requestClientId: "harbor",
        activeClientId: "lotus",
        aborted: false,
      }),
    ).toBe(true);
  });

  it("keeps a reveal response for the client still on screen", () => {
    expect(
      shouldIgnoreReveal({
        requestClientId: "harbor",
        activeClientId: "harbor",
        aborted: false,
      }),
    ).toBe(false);
  });

  it("masks the password when the selected client changes", () => {
    const revealed = { id: "gst", password: "HarborGst-Demo-19" };
    expect(displayPassword(revealed, "gst")).toBe("HarborGst-Demo-19");
    expect(displayPassword(null, "gst")).toBe(MASKED_PASSWORD);
  });
});
