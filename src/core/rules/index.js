/**
 * Pluggable Rule Module Registry.
 * Allows GameSimulation to swap game modes cleanly without polluting core physics.
 */

import { ArcadeRuleModule } from "./arcade-mode.js";
import { RhythmRuleModule } from "./rhythm-mode.js";
import { RogueliteRuleModule } from "./roguelite-mode.js";
import { HallucinationRuleModule } from "./hallucination-mode.js";

export const RULE_MODULES = Object.freeze({
  arcade: ArcadeRuleModule,
  rhythm: RhythmRuleModule,
  roguelite: RogueliteRuleModule,
  hallucination: HallucinationRuleModule,
});

export function getRuleModule(modeId) {
  return RULE_MODULES[modeId] || ArcadeRuleModule;
}

export function listRuleModules() {
  return [
    ArcadeRuleModule,
    RhythmRuleModule,
    RogueliteRuleModule,
    HallucinationRuleModule,
  ];
}
