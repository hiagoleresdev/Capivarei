import { EngineEval, MoveQuality, PieceColor } from '../models/chess.model';

export interface ParsedUciInfo {
  depth: number;
  cpFromWhite: number | null;
  mateFromWhite: number | null;
  pvUci: string[];
}

export function parseUciInfoLine(line: string, turnToMove: 'w' | 'b'): ParsedUciInfo | null {
  if (!line.startsWith('info ') || !line.includes(' score ')) {
    return null;
  }

  // Ignora linhas auxiliares de multipv > 1 ou upperbound/lowerbound sem pv
  if (line.includes(' upperbound ') || line.includes(' lowerbound ')) {
    return null;
  }

  const depthMatch = /\bdepth\s+(\d+)/.exec(line);
  const cpMatch = /\bscore\s+cp\s+(-?\d+)/.exec(line);
  const mateMatch = /\bscore\s+mate\s+(-?\d+)/.exec(line);
  const pvMatch = /\bpv\s+(.+)$/.exec(line);

  if (!depthMatch || (!cpMatch && !mateMatch)) {
    return null;
  }

  const depth = Number(depthMatch[1]);
  const sign = turnToMove === 'w' ? 1 : -1;

  const cpFromWhite = cpMatch ? Number(cpMatch[1]) * sign : null;
  const mateFromWhite = mateMatch ? Number(mateMatch[1]) * sign : null;
  const pvUci = pvMatch?.[1] ? pvMatch[1].trim().split(/\s+/) : [];

  return {
    depth,
    cpFromWhite,
    mateFromWhite,
    pvUci,
  };
}

export function scoreToComparableCp(ev: EngineEval, perspective: PieceColor): number {
  const sign = perspective === 'white' ? 1 : -1;

  if (ev.mateFromWhite !== null) {
    const mateForPerspective = ev.mateFromWhite * sign;
    if (mateForPerspective > 0) {
      return 10000 - Math.min(mateForPerspective, 99) * 10;
    }
    return -10000 + Math.min(Math.abs(mateForPerspective), 99) * 10;
  }

  return (ev.cpFromWhite ?? 0) * sign;
}

export function isForcedMateAgainst(ev: EngineEval, perspective: PieceColor): boolean {
  if (ev.mateFromWhite === null) {
    return false;
  }
  const sign = perspective === 'white' ? 1 : -1;
  return ev.mateFromWhite * sign < 0;
}

export function isForcedMateFor(ev: EngineEval, perspective: PieceColor): boolean {
  if (ev.mateFromWhite === null) {
    return false;
  }
  const sign = perspective === 'white' ? 1 : -1;
  return ev.mateFromWhite * sign > 0;
}

export function classifyAttemptQuality(
  cpLoss: number,
  turnedIntoMateAgainstUser: boolean,
): MoveQuality {
  if (turnedIntoMateAgainstUser || cpLoss >= 220) {
    return 'blunder';
  }
  if (cpLoss >= 130) {
    return 'mistake';
  }
  if (cpLoss >= 75) {
    return 'inaccuracy';
  }
  if (cpLoss >= 30) {
    return 'good';
  }
  return 'best';
}
