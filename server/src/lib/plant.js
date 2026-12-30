// The study plant. It is never stored as "health 80": it is worked out from your study sessions
// since you planted it, so there is nothing to keep in sync and nothing to cheat.
//
//  - Every minute you study makes it grow.
//  - Leaving Tutok while a focus-mode timer runs hurts it (a bit per leave, a bit per minute away).
//  - A solid session (25 minutes or more) heals it a little.
//  - At 0 health it dies. You plant a new one and start again.

export const KINDS = ["flower", "bonsai", "cactus", "sunflower", "fern"];

export const DAMAGE_PER_LEAVE = 4;
export const DAMAGE_PER_AWAY_MINUTE = 1;
export const HEAL_PER_GOOD_SESSION = 8;
export const GOOD_SESSION_MS = 15 * 60 * 1000;

// Minutes of study needed to reach each stage: seed, sprout, seedling, young plant, mature plant, in bloom.
export const STAGE_MINUTES = [0, 15, 45, 135, 405, 1215];

// sessions: oldest first, each { duration_ms, leaves, away_ms, ended_at }.
export function computePlant(plant, sessions) {
  let health = 100;
  let growthMs = 0;
  let diedAt = null;

  for (const s of sessions) {
    growthMs += s.duration_ms;
    health -= s.leaves * DAMAGE_PER_LEAVE + Math.floor(s.away_ms / 60000) * DAMAGE_PER_AWAY_MINUTE;
    if (health <= 0) {
      health = 0;
      diedAt = s.ended_at ?? null;
      break; // study after it died doesn't count for this plant
    }
    if (s.duration_ms >= GOOD_SESSION_MS) health = Math.min(100, health + HEAL_PER_GOOD_SESSION);
  }

  const growthMinutes = Math.floor(growthMs / 60000);
  let stage = 0;
  STAGE_MINUTES.forEach((m, i) => {
    if (growthMinutes >= m) stage = i;
  });
  const dead = health === 0;
  const status = dead ? "dead" : health >= 70 ? "thriving" : health >= 40 ? "thirsty" : "wilting";

  return {
    id: plant.id,
    kind: plant.kind,
    name: plant.name,
    plantedAt: plant.planted_at.toISOString(),
    stage,
    stageCount: STAGE_MINUTES.length,
    growthMinutes,
    nextStageMinutes: STAGE_MINUTES[stage + 1] ?? null,
    health,
    status,
    dead,
    diedAt: diedAt ? new Date(diedAt).toISOString() : null,
  };
}