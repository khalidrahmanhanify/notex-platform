import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import icon from "astro-icon";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { remarkCallouts } from "@notex/content-schema/callouts";

const elements = (node, tagName) =>
  (node.children ?? []).filter(
    (child) => child.type === "element" && child.tagName === tagName,
  );

const textOf = (node) =>
  node.type === "text" ? node.value : (node.children ?? []).map(textOf).join("");

/**
 * A note's page already shows its title, as the heading the title in a list
 * grows into. A note that opens with a heading of its own would say it
 * twice, so that first heading is left out of the page (it stays in the file).
 */
function rehypeDropLeadingTitle() {
  return (tree) => {
    const first = tree.children.findIndex((node) => node.type === "element");

    if (first >= 0 && tree.children[first].tagName === "h1") {
      tree.children.splice(first, 1);
    }
  };
}

/**
 * Prepares tables for small screens, at build time: every body cell gets its
 * column's heading as `data-label` (the stacked phone layout prints it beside
 * the cell), and the table is wrapped so a wide one scrolls on its own.
 */
function rehypeResponsiveTables() {
  const label = (table) => {
    const headRow = elements(table, "thead").flatMap((head) => elements(head, "tr"))[0];
    if (!headRow) return;

    const headings = elements(headRow, "th").map((cell) => textOf(cell).trim());

    for (const body of elements(table, "tbody")) {
      for (const row of elements(body, "tr")) {
        elements(row, "td").forEach((cell, index) => {
          if (headings[index]) {
            cell.properties = { ...cell.properties, dataLabel: headings[index] };
          }
        });
      }
    }
  };

  const walk = (node) => {
    if (!node.children) return;

    node.children = node.children.map((child) => {
      if (child.type !== "element") return child;

      if (child.tagName === "table") {
        label(child);
        return {
          type: "element",
          tagName: "div",
          properties: { className: ["table-wrap"] },
          children: [child],
        };
      }

      walk(child);
      return child;
    });
  };

  return walk;
}

export default defineConfig({
  site: "https://the-notex.netlify.app",
  integrations: [icon()],
  vite: {
    plugins: [tailwindcss()],
  },
  /*
   * Built for slow connections. Every picture (in notes too) is made in
   * several widths, and each screen downloads the smallest one that is sharp
   * on it: a phone gets a 480px picture, not the 5000px original.
   */
  image: {
    layout: "constrained",
    responsiveStyles: true,
    breakpoints: [480, 768, 1080, 1600],
  },
  /* A page is fetched while the pointer rests on its link (or a finger
     touches it), so it is usually there by the time it is opened. */
  prefetch: {
    prefetchAll: true,
    defaultStrategy: "hover",
  },
  markdown: {
    remarkPlugins: [remarkMath, remarkCallouts],
    rehypePlugins: [rehypeDropLeadingTitle, rehypeResponsiveTables, rehypeKatex],
    shikiConfig: {
      themes: {
        light: "github-light-default",
        dark: "github-dark-default",
      },
    },
  },
});
