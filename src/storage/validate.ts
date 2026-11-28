import { createCircle } from '../domain/circle';
import type { Circle } from '../domain/circle';
import { err, ok } from '../domain/result';
import type { StorageResult } from './errors';

function invalid(message: string): StorageResult<Circle> {
  return err('INVALID_BACKUP', message);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Checks the shape of a stored or imported circle, then rebuilds it through
 * createCircle. Only known fields are read, so extra fields are dropped.
 */
export function rebuildCircle(raw: unknown): StorageResult<Circle> {
  try {
    if (!isObject(raw)) return invalid('The circle is not an object.');
    const { id, name, contributionKobo, members, schemaVersion } = raw;
    if (typeof id !== 'string') return invalid('The circle id is not text.');
    if (typeof name !== 'string') return invalid('The circle name is not text.');
    if (typeof contributionKobo !== 'number') {
      return invalid('The contribution is not a number.');
    }
    if (schemaVersion !== 1) return invalid('The circle has an unknown schema version.');
    if (!Array.isArray(members)) return invalid('The member list is not a list.');

    const memberNames: string[] = [];
    const memberIds: string[] = [];
    for (const member of members as unknown[]) {
      if (!isObject(member) || typeof member.id !== 'string' || typeof member.name !== 'string') {
        return invalid('A member needs a text id and a text name.');
      }
      memberIds.push(member.id);
      memberNames.push(member.name);
    }

    const built = createCircle({
      id,
      name,
      contributionKobo,
      memberNames,
      memberIds,
    });
    if (!built.ok) {
      return invalid(`The circle was refused: ${built.error.code}`);
    }
    return ok(built.value);
  } catch {
    return invalid('The circle could not be read.');
  }
}
