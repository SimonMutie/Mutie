import { describe, expect, it } from "vitest";
import { extractSectionLinks } from "./pageLinks";

describe("news sections on a homepage", () => {
  it("finds the outlet's listing pages, not its stories, tags or other sites", () => {
    const html = `
      <a href="/news/">News</a><a href="/news/crime/">Crime</a><a href="https://www.example.co.tz/habari/">Habari</a>
      <a href="/actualites">Actualités</a><a href="/tag/police/">Police</a><a href="/about/">About</a>
      <a href="/news/2026/12/12/robbers-attack-shop-in-kariakoo">Robbers attack shop</a><a href="https://other.example/news/">Elsewhere</a>
      <a href="/politique/">Politique</a><a href="/securite/">Sécurité</a>`;
    expect(extractSectionLinks(html, "https://www.example.co.tz/", 4)).toEqual([
      "https://www.example.co.tz/news/",
      "https://www.example.co.tz/habari/",
      "https://www.example.co.tz/actualites",
      "https://www.example.co.tz/politique/",
    ]);
  });
});
