import { describe, expect, it } from 'vitest';
import { ChessComGameRaw } from '../models/chess.model';
import { classifyOutcome, normalizeChessComGame } from './chess-com-normalizer';

const BASE_RAW_GAME: ChessComGameRaw = {
  url: 'https://www.chess.com/game/live/123456789',
  pgn: '[Event "Live Chess"]\n1. e4 e5 2. Nf3 Nc6',
  time_control: '600',
  end_time: 1730000000,
  rated: true,
  time_class: 'rapid',
  rules: 'chess',
  white: { username: 'CapivaraMaster', rating: 1250, result: 'win' },
  black: { username: 'Opponent99', rating: 1240, result: 'resigned' },
};

describe('chess-com-normalizer', () => {
  it('normaliza partida padrão com username case-insensitive', () => {
    const result = normalizeChessComGame(BASE_RAW_GAME, 'capivaramaster');

    expect(result).not.toBeNull();
    expect(result?.id).toBe('chesscom-123456789');
    expect(result?.userColor).toBe('white');
    expect(result?.opponentUsername).toBe('Opponent99');
    expect(result?.outcome).toBe('win');
    expect(result?.resultDetail).toBe('Vitória');
  });

  it('ignora variantes que não são xadrez padrão ou partidas sem PGN', () => {
    const variantGame: ChessComGameRaw = { ...BASE_RAW_GAME, rules: 'chess960' };
    const noPgnGame: ChessComGameRaw = { ...BASE_RAW_GAME, pgn: undefined };

    expect(normalizeChessComGame(variantGame, 'CapivaraMaster')).toBeNull();
    expect(normalizeChessComGame(noPgnGame, 'CapivaraMaster')).toBeNull();
  });

  it('classifica derrota e empate corretamente', () => {
    expect(classifyOutcome('checkmated')).toBe('loss');
    expect(classifyOutcome('timeout')).toBe('loss');
    expect(classifyOutcome('repetition')).toBe('draw');
    expect(classifyOutcome('win')).toBe('win');
  });
});
