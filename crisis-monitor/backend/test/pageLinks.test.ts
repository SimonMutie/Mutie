import { describe, expect, it } from "vitest";
import { extractArticleLinks } from "../src/lib/pageLinks";

describe("extractArticleLinks", () => {
  const html = `
    <nav><a href="/rubrique/politique">Politique</a><a href="/category/securite/">Sécurité et défense nationale</a></nav>
    <a href="https://www.adi.dj/article/139149"><h2>A l'ONU, Djibouti refuse de confier « à un algorithme » la décision de tuer</h2></a>
    <a href="/article/139149">A l'ONU, Djibouti refuse de confier « à un algorithme » la décision de tuer</a>
    <a href="/2026/12/03/le-port-de-doraleh-renforce-sa-securite-maritime/">Le port de Doraleh renforce sa sécurité maritime</a>
    <a href="https://facebook.com/share?u=/article/1">Partager sur Facebook cet article important</a>
    <a href="/images/photo-123456.jpg">Une photo du sommet de l'IGAD à Djibouti</a>
    <a href="/article/139150">Lire</a>`;
  it("keeps headline links to stories on the outlet's own site, once each, dated from the address when it can", () => {
    const got = extractArticleLinks(html, "https://www.adi.dj/");
    expect(got.map((l) => l.link)).toEqual(["https://www.adi.dj/article/139149", "https://www.adi.dj/2026/12/03/le-port-de-doraleh-renforce-sa-securite-maritime/"]);
    expect(got[0].published).toBeNull();
    expect(got[1].published).toBe("2026-12-03T12:00:00Z");
  });
});
