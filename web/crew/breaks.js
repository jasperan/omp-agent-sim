// Which place in the chill annex somebody takes. They keep it for as long as they rest.
import { chillSpot } from '../scene/chill.js';

// These are always there. The annex grows beyond them only once they are taken.
const regular = 16;
// The last row lies at the very edge of the picture, so it fills up after the others.
const inner = 12;
// By personality, for those without a favorite: the night owl lives on coffee, the
// minimalist prefers a quiet read and the social butterfly goes where people talk.
const comforts = { 1: 'coffee', 4: 'book', 5: 'sofa' };

// The free slots in reach of one more visitor, only those of `kind` if it is given.
export function vacancies(taken, kind) {
  const free = [],
    end = Math.max(regular, taken.size + 1);
  for (let slot = 0; slot < end; slot++) {
    if (slot >= regular && free.length) break;
    if (!taken.has(slot) && (!kind || chillSpot(slot).kind === kind)) free.push(slot);
  }
  return free;
}

// There is always one: of n + 1 slots at most n are taken.
export function choose({ hash, actor }, taken) {
  const { pastime, personality } = actor,
    wanted = !pastime || pastime === 'any' ? comforts[personality] : pastime,
    [best] = wanted ? vacancies(taken, wanted) : [];
  if (best !== undefined) return best;
  const free = vacancies(taken),
    near = free.filter((slot) => slot < inner),
    places = near.length ? near : free;
  return places[hash % places.length];
}
