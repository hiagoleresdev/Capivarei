import { describe, expect, it } from 'vitest';
import { EngineEval } from '../models/chess.model';
import {
  classifyAttemptQuality,
  isForcedMateAgainst,
  parseUciInfoLine,
  scoreToComparableCp,
} from './uci-parser';

describe('uci-parser', () => {
  it('converte score cp da perspectiva de quem joga para perspectiva das Brancas', () => {
    const line = 'info depth 12 seldepth 16 multipv 1 score cp -145 nodes 12345 pv e7e5 g1f3';

    const whiteTurn = parseUciInfoLine(line, 'w');
    const blackTurn = parseUciInfoLine(line, 'b');

    expect(whiteTurn?.cpFromWhite).toBe(-145);
    expect(blackTurn?.cpFromWhite).toBe(145);
    expect(blackTurn?.pvUci).toEqual(['e7e5', 'g1f3']);
  });

  it('converte score mate para valor comparável e detecta mate contra o jogador', () => {
    const line = 'info depth 10 score mate -2 pv d8h4 g2g3 h4e4';
    const parsed = parseUciInfoLine(line, 'w');

    const ev: EngineEval = {
      cpFromWhite: parsed?.cpFromWhite ?? null,
      mateFromWhite: parsed?.mateFromWhite ?? null,
      bestMoveUci: 'd8h4',
      pvUci: parsed?.pvUci ?? [],
      depth: parsed?.depth ?? 10,
    };

    expect(isForcedMateAgainst(ev, 'white')).toBe(true);
    expect(isForcedMateAgainst(ev, 'black')).toBe(false);
    expect(scoreToComparableCp(ev, 'white')).toBeLessThan(-9000);
    expect(scoreToComparableCp(ev, 'black')).toBeGreaterThan(9000);
  });

  it('classifica qualidade de tentativa por perda de centipawns', () => {
    expect(classifyAttemptQuality(0, false)).toBe('best');
    expect(classifyAttemptQuality(50, false)).toBe('good');
    expect(classifyAttemptQuality(95, false)).toBe('inaccuracy');
    expect(classifyAttemptQuality(160, false)).toBe('mistake');
    expect(classifyAttemptQuality(260, false)).toBe('blunder');
    expect(classifyAttemptQuality(40, true)).toBe('blunder');
  });
});
