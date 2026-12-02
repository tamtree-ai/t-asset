/**
 * A user agent in a few words for the project log: "Chrome on Mac", "Safari on iPhone", or the
 * link-preview bot that fetched the page when the link was pasted into a chat or mail.
 */
export type AgentLabel = { label: string; bot: boolean };

const BOTS: [RegExp, string][] = [
  [/Slackbot|Slack-ImgProxy/i, "Slack link preview"],
  [/WhatsApp/i, "WhatsApp link preview"],
  [/TelegramBot/i, "Telegram link preview"],
  [/Discordbot/i, "Discord link preview"],
  [/LinkedInBot/i, "LinkedIn link preview"],
  [/Facebot|facebookexternalhit/i, "iMessage or Facebook link preview"],
  [/Twitterbot/i, "X link preview"],
  [/SkypeUriPreview|Teams/i, "Microsoft Teams or Skype link preview"],
  [/BingPreview|Microsoft Office|Outlook|SafeLinks/i, "Outlook or Microsoft link scanner"],
  [/Google-?(Read-Aloud|Safety|InspectionTool)|GoogleImageProxy|Googlebot/i, "Google crawler or Gmail scanner"],
  [/HeadlessChrome|Puppeteer|Playwright/i, "Automated browser"],
  [/curl|wget|python-requests|python-urllib|Go-http-client|node-fetch|axios|okhttp|Java\//i, "Script or command-line tool"],
  [/bot|crawler|spider|preview|scan/i, "Bot"],
];

export function describeAgent(ua: string | null | undefined): AgentLabel {
  if (!ua?.trim()) return { label: "Unknown browser", bot: false };
  for (const [re, label] of BOTS) if (re.test(ua)) return { label, bot: true };

  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X|Macintosh/.test(ua)
            ? "Mac"
            : /CrOS/.test(ua)
              ? "ChromeOS"
              : /Linux/.test(ua)
                ? "Linux"
                : null;
  const browser = /Edg(e|A|iOS)?\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser/.test(ua)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS/.test(ua)
          ? "Firefox"
          : /Chrome\/|CriOS/.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : null;
  if (!browser && !os) return { label: "Unknown browser", bot: false };
  return { label: [browser ?? "A browser", os && `on ${os}`].filter(Boolean).join(" "), bot: false };
}
