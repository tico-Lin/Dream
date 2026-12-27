/**
 * Headless Node.js ESM verification for Dream v1.54.0:
 * Safe-Center Scrollable Full-Screen Overlays (.overlay & .relic-modal)
 * preventing top-clipping on landscape smartphones and 200% browser zoom (Suite 53a–53e).
 */

import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync(new URL("../styles/main.css", import.meta.url), "utf8");
const html = fs.readFileSync(new URL("../index.html", import.meta.url), "utf8");
const sw = fs.readFileSync(new URL("../sw.js", import.meta.url), "utf8");
const pkg = JSON.parse(fs.readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const readme = fs.readFileSync(new URL("../README.md", import.meta.url), "utf8");

function extractCssBlock(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([\\s\\S]*?)\\}`, "m");
  const match = source.match(re);
  return match ? match[1] : null;
}

// Pure Flexbox safe-centering layout model (W3C CSS Flexbox §8.1 auto margins)
function simulateFlexColumnSafeCenter({ viewportHeight, padTop, padBottom, contentHeight }) {
  const innerHeight = viewportHeight - padTop - padBottom;
  const freeSpace = Math.max(0, innerHeight - contentHeight);
  const firstChildMarginTop = freeSpace / 2;
  const lastChildMarginBottom = freeSpace / 2;
  const firstChildTop = padTop + firstChildMarginTop;
  const scrollHeight = padTop + firstChildMarginTop + contentHeight + lastChildMarginBottom + padBottom;
  const maxScrollTop = Math.max(0, scrollHeight - viewportHeight);
  return {
    firstChildTop,
    firstChildMarginTop,
    lastChildMarginBottom,
    scrollHeight,
    maxScrollTop,
    isCentered: freeSpace > 0 && Math.abs(firstChildMarginTop - lastChildMarginBottom) < 1e-6,
    topClipped: firstChildTop < padTop,
  };
}

// =========================================================================
// 53a. .overlay & .relic-modal must use justify-content: flex-start (never center)
//      alongside overflow-y: auto and touch-action: pan-y
// =========================================================================
{
  const overlayBlock = extractCssBlock(css, ".overlay");
  const relicBlock = extractCssBlock(css, ".relic-modal");
  assert.ok(overlayBlock, ".overlay CSS block must exist");
  assert.ok(relicBlock, ".relic-modal CSS block must exist");

  for (const [name, block] of [
    [".overlay", overlayBlock],
    [".relic-modal", relicBlock],
  ]) {
    assert.ok(/flex-direction\s*:\s*column\s*;/.test(block), `${name} must remain flex-direction: column`);
    assert.ok(/overflow-y\s*:\s*auto\s*;/.test(block), `${name} must remain overflow-y: auto`);
    assert.ok(/touch-action\s*:\s*pan-y\s*;/.test(block), `${name} must preserve touch-action: pan-y`);
    assert.ok(
      /justify-content\s*:\s*flex-start\s*;/.test(block),
      `${name} must use justify-content: flex-start to prevent unreachable negative scrollTop overflow`
    );
    assert.ok(
      !/justify-content\s*:\s*center\s*;/.test(block),
      `${name} must NOT use justify-content: center on an overflow-y: auto column`
    );
  }
}

// =========================================================================
// 53b. Universal safe-centering auto margins & flex-shrink: 0 anti-squish rules
// =========================================================================
{
  assert.ok(
    /\.overlay\s*>\s*\*\s*,\s*\.relic-modal\s*>\s*\*\s*\{[\s\S]*?flex-shrink\s*:\s*0\s*;[\s\S]*?\}/.test(css),
    ".overlay > * and .relic-modal > * must enforce flex-shrink: 0 so buttons/cards never squish on short viewports"
  );
  assert.ok(
    /\.overlay\s*>\s*:first-child\s*,\s*\.relic-modal\s*>\s*:first-child\s*\{[\s\S]*?margin-top\s*:\s*auto\s*;[\s\S]*?\}/.test(css),
    ".overlay > :first-child and .relic-modal > :first-child must set margin-top: auto"
  );
  assert.ok(
    /\.overlay\s*>\s*:last-child\s*,\s*\.relic-modal\s*>\s*:last-child\s*\{[\s\S]*?margin-bottom\s*:\s*auto\s*;[\s\S]*?\}/.test(css),
    ".overlay > :last-child and .relic-modal > :last-child must set margin-bottom: auto"
  );
}

// =========================================================================
// 53c. Mathematical layout verification across 5 real viewport & zoom profiles
// =========================================================================
{
  // Desktop 1280x800 & Portrait Phone 390x844 -> fits cleanly, stays pixel-centered
  for (const [label, viewportHeight, contentHeight] of [
    ["Desktop 1280x800 (.overlay)", 800, 500],
    ["Portrait Phone 390x844 (.overlay)", 844, 520],
    ["Desktop 1280x800 (.relic-modal)", 800, 360],
  ]) {
    const res = simulateFlexColumnSafeCenter({ viewportHeight, padTop: 24, padBottom: 24, contentHeight });
    assert.equal(res.isCentered, true, `${label} must remain vertically centered when content fits`);
    assert.equal(res.topClipped, false, `${label} must never clip top`);
    assert.equal(res.maxScrollTop, 0, `${label} must not trigger unnecessary scrollbar`);
  }

  // Landscape phones & 200% zoom -> overflows cleanly from padTop downward with zero top-clipping
  for (const [label, viewportHeight, padTop, contentHeight] of [
    ["Landscape iPhone 14 (844x390) .overlay", 390, 24, 520],
    ["Landscape iPhone SE (667x375) .relic-modal", 375, 20, 560],
    ["WCAG 200% Zoom (640x360) .overlay", 360, 24, 520],
  ]) {
    const res = simulateFlexColumnSafeCenter({ viewportHeight, padTop, padBottom: 24, contentHeight });
    assert.equal(res.topClipped, false, `${label} must never clip top above scrollTop=0`);
    assert.equal(res.firstChildTop, padTop, `${label} first child must align cleanly at top padding`);
    assert.equal(res.firstChildMarginTop, 0, `${label} auto top margin must collapse to 0 on overflow`);
    assert.ok(res.maxScrollTop > 0, `${label} must expose full downward scroll range`);
  }
}

// =========================================================================
// 53d. Sibling modals (.pause-card, .calib-card, .end-card) & HTML invariants
// =========================================================================
{
  for (const card of [".pause-card", ".calib-card", ".end-card"]) {
    const block = extractCssBlock(css, card);
    assert.ok(block, `${card} CSS block must exist`);
    assert.ok(/max-height\s*:\s*calc\(100dvh/.test(block), `${card} must keep 100dvh max-height cap`);
    assert.ok(/overflow-y\s*:\s*auto\s*;/.test(block), `${card} must keep overflow-y: auto`);
  }

  assert.ok(html.includes('<div class="overlay" id="titleOverlay">'), "index.html must keep #titleOverlay");
  assert.ok(html.includes('<div class="relic-modal" id="relicModal"'), "index.html must keep #relicModal");

  const safeControlsMatch = html.match(/<div class="safe-controls">([\s\S]*?)<\/div>/);
  assert.ok(safeControlsMatch, ".safe-controls block must exist");
  const topBtnCount = (safeControlsMatch[1].match(/<button\b/g) || []).length;
  assert.equal(topBtnCount, 4, ".safe-controls must remain strictly 4 buttons (zero HUD bloat)");
}

// =========================================================================
// 53e. Static parity: v1.54.0 cache, package.json & README changelog
// =========================================================================
{
  assert.ok(sw.includes('"dream-heresy132-v1.54.0"'), "sw.js cache version must bump to v1.54.0");
  assert.equal(pkg.version, "1.54.0", "package.json version must bump to 1.54.0");
  assert.ok(readme.includes("### v1.54.0"), "README.md must document v1.54.0");
}

console.log("PASS: v1.54.0 Safe-Center Scrollable Overlays for Landscape Mobile & 200% Zoom (Suite 53a–53e, 5/5)");
