import { describe, expect, it } from "vitest";

import { describeAgent } from "./user-agent";

describe("describeAgent", () => {
  it("names common browsers and systems", () => {
    expect(describeAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")).toEqual({ label: "Chrome on Mac", bot: false });
    expect(describeAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1").label).toBe("Safari on iPhone");
    expect(describeAgent("Mozilla/5.0 (Windows NT 10.0; rv:128.0) Gecko/20100101 Firefox/128.0").label).toBe("Firefox on Windows");
    expect(describeAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0").label).toBe("Edge on Windows");
  });

  it("calls out link previews and scripts", () => {
    expect(describeAgent("Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)")).toEqual({ label: "Slack link preview", bot: true });
    expect(describeAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0").label).toBe("iMessage or Facebook link preview");
    expect(describeAgent("WhatsApp/2.23.20.0").bot).toBe(true);
    expect(describeAgent("curl/8.4.0").label).toBe("Script or command-line tool");
  });

  it("says unknown for nothing", () => {
    expect(describeAgent(null).label).toBe("Unknown browser");
    expect(describeAgent("").label).toBe("Unknown browser");
  });
});
