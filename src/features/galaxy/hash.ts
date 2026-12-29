import type { Goal, Sphere } from '../../domain';

export interface GalaxyTarget {
  sphere: string | null;
  goal: string | null;
}

/** Reads `#/galaxy?sphere=<id>&goal=<id>` without validating ids. */
export function parseGalaxyHash(hash: string): GalaxyTarget {
  const queryIndex = hash.indexOf('?');
  if (queryIndex < 0) return { sphere: null, goal: null };
  const params = new URLSearchParams(hash.slice(queryIndex + 1));
  const sphere = params.get('sphere');
  const goal = params.get('goal');
  return {
    sphere: sphere && sphere.trim() !== '' ? sphere : null,
    goal: goal && goal.trim() !== '' ? goal : null,
  };
}

export function buildGalaxyHash(sphereId: string | null, goalId: string | null): string {
  const params = new URLSearchParams();
  const sphere = sphereId && sphereId.trim() !== '' ? sphereId : null;
  const goal = goalId && goalId.trim() !== '' ? goalId : null;
  if (sphere) {
    params.set('sphere', sphere);
    if (goal) params.set('goal', goal);
  }
  const query = params.toString();
  return query ? `#/galaxy?${query}` : '#/galaxy';
}

/**
 * Resolves raw hash ids against current data: unknown sphere -> map, unknown goal -> sphere only,
 * a goal without a sphere param resolves its own sphere.
 */
export function resolveGalaxyTarget(
  raw: GalaxyTarget,
  spheres: Sphere[],
  goals: Goal[],
): GalaxyTarget {
  const sphereIds = new Set(spheres.map((sphere) => sphere.id));
  let sphere: string | null = raw.sphere && sphereIds.has(raw.sphere) ? raw.sphere : null;
  let goal: string | null = null;
  if (raw.goal) {
    const foundGoal = goals.find((item) => item.id === raw.goal);
    if (foundGoal && sphereIds.has(foundGoal.sphereId)) {
      if (sphere === null || foundGoal.sphereId === sphere) {
        sphere = foundGoal.sphereId;
        goal = foundGoal.id;
      }
    }
  }
  return { sphere, goal };
}
