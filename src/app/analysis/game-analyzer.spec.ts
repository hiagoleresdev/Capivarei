import { describe, expect, it } from 'vitest';
import { EngineEval, ImportedGame } from '../models/chess.model';
import { analyzeGameForBlunders, evaluateReviewAttempt } from './game-analyzer';
import { parsePgnTimeline } from './pgn-timeline';

const SAMPLE_GAME: ImportedGame = {
  id: 'chesscom-test-1',
  url: 'https://www.chess.com/game/live/1',
  pgn: `[Event "Test"]
[White "Hero"]
[Black "Villain"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O Nf6 5. Nxe5 Nxe5 0-1`,
  endTime: 1730000000,
  timeClass: 'rapid',
  rated: true,
  userColor: 'white',
  userRating: 1200,
  opponentUsername: 'Villain',
  opponentRating: 1200,
  outcome: 'loss',
  resultDetail: 'Abandono',
};

describe('game-analyzer', () => {
  it('detecta blunder quando avaliação cai mais que o limite', async () => {
    const steps = parsePgnTimeline(SAMPLE_GAME.pgn);
    const fenBeforeBlunder = steps[8]!.fen; // antes de 5. Nxe5
    const fenAfterBlunder = steps[9]!.fen;  // depois de 5. Nxe5

    const mockEvaluate = async (fen: string): Promise<EngineEval> => {
      if (fen === fenBeforeBlunder) {
        return {
          cpFromWhite: 20,
          mateFromWhite: null,
          bestMoveUci: 'd2d3',
          pvUci: ['d2d3'],
          depth: 10,
        };
      }
      if (fen === fenAfterBlunder) {
        return {
          cpFromWhite: -280,
          mateFromWhite: null,
          bestMoveUci: 'c6e5',
          pvUci: ['c6e5'],
          depth: 10,
        };
      }
      return {
        cpFromWhite: 15,
        mateFromWhite: null,
        bestMoveUci: 'e2e4',
        pvUci: ['e2e4'],
        depth: 10,
      };
    };

    const puzzles = await analyzeGameForBlunders(SAMPLE_GAME, mockEvaluate, { minPly: 6 });

    expect(puzzles).toHaveLength(1);
    expect(puzzles[0]?.playedMoveSan).toBe('Nxe5');
    expect(puzzles[0]?.bestMoveSan).toBe('d3');
    expect(puzzles[0]?.cpLoss).toBe(300);
    expect(puzzles[0]?.status).toBe('pending');
  });

  it('valida tentativa correta e tentativa ruim no modo review', async () => {
    const steps = parsePgnTimeline(SAMPLE_GAME.pgn);
    const fenBeforeBlunder = steps[8]!.fen;

    const puzzle = {
      id: 'p1',
      gameId: SAMPLE_GAME.id,
      ply: 9,
      moveNumber: 5,
      fenBefore: fenBeforeBlunder,
      userColor: 'white' as const,
      playedMoveSan: 'Nxe5',
      playedMoveUci: 'f3e5',
      bestMoveSan: 'd3',
      bestMoveUci: 'd2d3',
      cpLoss: 300,
      evalBefore: {
        cpFromWhite: 20,
        mateFromWhite: null,
        bestMoveUci: 'd2d3',
        pvUci: ['d2d3'],
        depth: 10,
      },
      evalAfterPlayed: {
        cpFromWhite: -280,
        mateFromWhite: null,
        bestMoveUci: 'c6e5',
        pvUci: ['c6e5'],
        depth: 10,
      },
      status: 'pending' as const,
      attempts: 0,
    };

    const bestResult = await evaluateReviewAttempt(puzzle, 'd2', 'd3', async () => {
      throw new Error('Não deveria chamar engine quando acerta o bestMove exato');
    });
    expect(bestResult.accepted).toBe(true);
    expect(bestResult.quality).toBe('best');

    const badResult = await evaluateReviewAttempt(puzzle, 'f3', 'e5', async () => ({
      cpFromWhite: -280,
      mateFromWhite: null,
      bestMoveUci: 'c6e5',
      pvUci: ['c6e5'],
      depth: 12,
    }));
    expect(badResult.accepted).toBe(false);
    expect(badResult.quality).toBe('blunder');
  });
});
