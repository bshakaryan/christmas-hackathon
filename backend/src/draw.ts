export interface ExclusionRule {
  userAId: string;
  userBId: string;
  /** Default true: neither A->B nor B->A is allowed. */
  bidirectional?: boolean;
}

export interface DrawAssignment {
  giverId: string;
  receiverId: string;
}

export type DrawErrorCode =
  | 'TOO_FEW_PARTICIPANTS'
  | 'IMPOSSIBLE_DRAW';

export type DrawResult =
  | { ok: true; assignments: DrawAssignment[] }
  | { ok: false; code: DrawErrorCode; error: string };

function shuffle<T>(items: T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Computes a valid Secret Santa derangement respecting all exclusion rules.
 * Guarantees each participant gives to exactly one other participant and
 * receives from exactly one other participant, with no self-gifts and no mutual
 * 2-cycles (A -> B and B -> A).
 */
export function runSecretSantaDraw(
  participantIds: string[],
  exclusions: ExclusionRule[] = [],
  rng: () => number = Math.random,
): DrawResult {
  const uniqueIds = Array.from(new Set(participantIds));

  if (uniqueIds.length < 3) {
    return {
      ok: false,
      code: 'TOO_FEW_PARTICIPANTS',
      error: 'Для проведения жеребьёвки нужно минимум 3 участника.',
    };
  }

  const participantSet = new Set(uniqueIds);
  const forbidden = new Map<string, Set<string>>();
  for (const id of uniqueIds) {
    forbidden.set(id, new Set([id]));
  }

  for (const rule of exclusions) {
    if (!participantSet.has(rule.userAId) || !participantSet.has(rule.userBId)) {
      continue;
    }
    forbidden.get(rule.userAId)!.add(rule.userBId);
    if (rule.bidirectional !== false) {
      forbidden.get(rule.userBId)!.add(rule.userAId);
    }
  }

  // Build randomized allowed receiver lists for each participant.
  const allowedByGiver = new Map<string, string[]>();
  const canReceiveFrom = new Map<string, number>();
  for (const id of uniqueIds) {
    canReceiveFrom.set(id, 0);
  }

  for (const giver of uniqueIds) {
    const blocked = forbidden.get(giver)!;
    const candidates = uniqueIds.filter((candidate) => !blocked.has(candidate));
    if (candidates.length === 0) {
      return {
        ok: false,
        code: 'IMPOSSIBLE_DRAW',
        error:
          'Жеребьёвка невозможна с текущими исключениями: у одного из участников не осталось доступных получателей.',
      };
    }
    for (const candidate of candidates) {
      canReceiveFrom.set(candidate, (canReceiveFrom.get(candidate) ?? 0) + 1);
    }
    allowedByGiver.set(giver, shuffle(candidates, rng));
  }

  for (const receiver of uniqueIds) {
    if ((canReceiveFrom.get(receiver) ?? 0) === 0) {
      return {
        ok: false,
        code: 'IMPOSSIBLE_DRAW',
        error:
          'Жеребьёвка невозможна с текущими исключениями: одному из участников никто не может подарить подарок.',
      };
    }
  }

  const assigned = new Map<string, string>();
  const takenReceivers = new Set<string>();
  const remainingGivers = new Set(uniqueIds);

  function forwardCheckOk(): boolean {
    for (const giver of remainingGivers) {
      const options = allowedByGiver.get(giver)!;
      let count = 0;
      for (const candidate of options) {
        if (!takenReceivers.has(candidate) && assigned.get(candidate) !== giver) {
          count++;
          break;
        }
      }
      if (count === 0) {
        return false;
      }
    }

    // Also verify every unassigned receiver still has at least one unassigned giver.
    for (const receiver of uniqueIds) {
      if (takenReceivers.has(receiver)) continue;
      let possible = false;
      for (const giver of remainingGivers) {
        if (!forbidden.get(giver)!.has(receiver) && assigned.get(receiver) !== giver) {
          possible = true;
          break;
        }
      }
      if (!possible) {
        return false;
      }
    }
    return true;
  }

  function pickNextGiverMRV(): string | null {
    let bestGiver: string | null = null;
    let bestCount = Infinity;

    for (const giver of remainingGivers) {
      const options = allowedByGiver.get(giver)!;
      let availableCount = 0;
      for (const candidate of options) {
        if (!takenReceivers.has(candidate) && assigned.get(candidate) !== giver) {
          availableCount++;
        }
      }
      if (availableCount === 0) {
        return giver;
      }
      if (availableCount < bestCount) {
        bestCount = availableCount;
        bestGiver = giver;
      }
    }
    return bestGiver;
  }

  function backtrack(): boolean {
    if (remainingGivers.size === 0) {
      return true;
    }

    const giver = pickNextGiverMRV();
    if (!giver) return false;

    const candidates = allowedByGiver.get(giver)!;
    remainingGivers.delete(giver);

    for (const receiver of candidates) {
      if (takenReceivers.has(receiver) || assigned.get(receiver) === giver) continue;

      assigned.set(giver, receiver);
      takenReceivers.add(receiver);

      if (forwardCheckOk() && backtrack()) {
        return true;
      }

      assigned.delete(giver);
      takenReceivers.delete(receiver);
    }

    remainingGivers.add(giver);
    return false;
  }

  if (!backtrack()) {
    return {
      ok: false,
      code: 'IMPOSSIBLE_DRAW',
      error:
        'Жеребьёвка невозможна при выбранных исключениях: невозможно подобрать пары без конфликтов. Попробуйте убрать часть ограничений.',
    };
  }

  const assignments: DrawAssignment[] = uniqueIds.map((giverId) => ({
    giverId,
    receiverId: assigned.get(giverId)!,
  }));

  return { ok: true, assignments };
}
