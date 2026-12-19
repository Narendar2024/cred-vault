import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MASKED_PASSWORD,
  REVEAL_MS,
  displayPassword,
  startRevealTimer,
} from "./revealState.js";

describe("password hide timer", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("hides a revealed password after 30 seconds", () => {
    vi.useFakeTimers();
    let revealed = { id: "gst", password: "HarborGst-Demo-19" };

    startRevealTimer(() => {
      revealed = null;
    });

    vi.advanceTimersByTime(REVEAL_MS - 1);
    expect(displayPassword(revealed, "gst")).toBe("HarborGst-Demo-19");

    vi.advanceTimersByTime(1);
    expect(displayPassword(revealed, "gst")).toBe(MASKED_PASSWORD);
  });
});
