import assert from 'node:assert/strict';
import { createInitialGameState } from '../src/engine/simulation';
import { ensureDiplo, evaluateProposal, buildOfflineResult, stepDiplomacyEvents, pendingEvents, resolveDiploEvent, remember, giftRelationBoost, stepWorldWars } from '../src/engine/diplomacy';

const s = createInitialGameState('normal', 11, 'classic' as never);
assert.ok(s.kingdoms.length >= 4);
const k = s.kingdoms[0];
const d = ensureDiplo(k);
assert.ok(d.trait);

k.relation = 60; k.treaties.peace = true;
const good = evaluateProposal(s, k, 'trade');
assert.notEqual(good.decision, 'rejected');
k.relation = -80; k.treaties.peace = false; k.stance = 'hostile';
assert.equal(evaluateProposal(s, k, 'alliance').decision, 'rejected');
const r = buildOfflineResult(s, k, 'peace');
assert.ok(r.reply.length > 5 && ['accepted', 'rejected', 'counter_offer'].includes(r.treatyDecision));

// memory shifts the odds
k.relation = -10;
const before = evaluateProposal(s, k, 'peace').score;
remember(k, s.day, 'aid', 'x', 30);
assert.ok(evaluateProposal(s, k, 'peace').score > before, 'trust helps');

// events appear over time and resolve
const rng = (() => { let i = 0; return () => ((i++ * 0.37) % 1) * 0.15; })();
for (let day = 1; day <= 40; day++) { s.day = day; stepDiplomacyEvents(s, rng, () => {}); }
assert.ok((s.diploInbox ?? []).length > 0, 'events generated');
const act = pendingEvents(s).find((e) => !e.info);
if (act) {
  s.resources.gold = 5000; s.resources.food = 5000;
  const kk = s.kingdoms.find((x) => x.id === act.kingdomId)!;
  const rel = kk.relation;
  assert.equal(resolveDiploEvent(s, act.id, act.options[0].id, () => {}).ok, true);
  assert.notEqual(kk.relation, rel);
  assert.equal(resolveDiploEvent(s, act.id, act.options[0].id, () => {}).ok, false, 'cannot resolve twice');
}
assert.ok(giftRelationBoost(k, 60, 40) >= 1);
s.worldWars = []; s.day = 100;
stepWorldWars(s, () => 0.01, () => {});
assert.equal(s.worldWars.length, 1);
s.day = 130; stepWorldWars(s, () => 0.99, () => {});
assert.equal(s.worldWars.length, 0);
console.log('DIPLOMACY_TEST_PASS');
