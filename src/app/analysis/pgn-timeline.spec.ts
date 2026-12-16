import { describe, expect, it } from 'vitest';
import { buildMoveRows, getLegalDests, parsePgnTimeline } from './pgn-timeline';

const SAMPLE_PGN = `[Event "Live Chess"]
[White "PlayerA"]
[Black "PlayerB"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0`;

describe('pgn-timeline', () => {
  it('converte um PGN em passos com posição inicial no ply 0', () => {
    const steps = parsePgnTimeline(SAMPLE_PGN);

    expect(steps).toHaveLength(7);
    expect(steps[0]?.ply).toBe(0);
    expect(steps[0]?.turnColor).toBe('white');
    expect(steps[1]?.san).toBe('e4');
    expect(steps[1]?.from).toBe('e2');
    expect(steps[1]?.to).toBe('e4');
    expect(steps[1]?.turnColor).toBe('black');
    expect(steps[6]?.san).toBe('a6');
    expect(steps[6]?.moveNumber).toBe(3);
  });

  it('agrupa lances em pares brancas/pretas para exibição', () => {
    const steps = parsePgnTimeline(SAMPLE_PGN);
    const rows = buildMoveRows(steps);

    expect(rows).toHaveLength(3);
    expect(rows[0]?.moveNumber).toBe(1);
    expect(rows[0]?.white?.san).toBe('e4');
    expect(rows[0]?.black?.san).toBe('e5');
    expect(rows[2]?.black?.san).toBe('a6');
  });

  it('calcula destinos legais da posição inicial', () => {
    const steps = parsePgnTimeline(SAMPLE_PGN);
    const dests = getLegalDests(steps[0]!.fen);

    expect(dests.get('e2')).toEqual(['e3', 'e4']);
    expect(dests.get('g1')).toEqual(['f3', 'h3']);
    expect(dests.has('e7')).toBe(false);
  });
});
