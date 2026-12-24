// @vitest-environment jsdom
import { expect, it } from "vitest";
import { settingsError } from "../../src/renderer/settings/settings-page";

it("settings errors retain actionable English fallbacks", () => {
  expect(settingsError("AGENT_ARGUMENT_INVALID", "en-US")).toBe(
    "The message is empty or too long. Adjust it and try again.",
  );
  expect(settingsError("MODEL_DOCUMENT_INVALID", "en-US")).toBe(
    "The model configuration is invalid. Fix and save it first.",
  );
});
