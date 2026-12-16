import { Chess } from 'chess.js';
import {
  classifyAttemptQuality,
  isForcedMateAgainst,
  isForcedMateFor,
  scoreToComparableCp,
} from '../engine/uci-parser';
import {
  AttemptEvaluation,
  BlunderPuzzle,
  EngineEval,
  ImportedGame,
} from '../models/chess.model';
import { EvaluatePositionFn } from '../services/stockfish.service';
import { parsePgnTimeline } from './pgn-timeline';

export interface AnalyzeGameOptions {
  depth?: number;
  blunderThresholdCp?: number;
  minPly?: number;
  onProgress?: (completed: number, total: number) => void;
  signal?: AbortSignal;
}

export async function analyzeGameForBlunders(
  game: ImportedGame,
  evaluatePosition: EvaluatePositionFn,
  options: AnalyzeGameOptions = {},
): Promise<BlunderPuzzle[]> {
  const depth = options.depth ?? 10;
  const blunderThresholdCp = options.blunderThresholdCp ?? 200;
  const minPly = options.minPly ?? 6;

  const steps = parsePgnTimeline(game.pgn);
  const userMoves = steps.filter(
    (step) => step.ply > minPly && step.playedBy === game.userColor && step.from && step.to,
  );

  const total = userMoves.length;
  if (total === 0) {
    options.onProgress?.(1, 1);
    return [];
  }

  const puzzles: BlunderPuzzle[] = [];

  for (let i = 0; i < userMoves.length; i++) {
    if (options.signal?.aborted) {
      throw createAbortError();
    }

    const moveStep = userMoves[i]!;
    const stepBefore = steps[moveStep.ply - 1]!;
    const prevOpponentStep = moveStep.ply >= 2 ? steps[moveStep.ply - 2] : undefined;

    const playedMoveUci = extractMoveUci(stepBefore.fen, moveStep.from!, moveStep.to!, moveStep.san);
    const evalBefore = await evaluatePosition(stepBefore.fen, depth, options.signal);

    if (evalBefore.bestMoveUci && playedMoveUci === evalBefore.bestMoveUci) {
      options.onProgress?.(i + 1, total);
      continue;
    }

    const scoreBefore = scoreToComparableCp(evalBefore, game.userColor);

    // Posições já totalmente perdidas (ex: > 8 peões atrás sem mate) geram ruído e não são bons puzzles
    if (scoreBefore < -800 && !isForcedMateFor(evalBefore, game.userColor)) {
      options.onProgress?.(i + 1, total);
      continue;
    }

    const evalAfterPlayed = await evaluatePosition(moveStep.fen, depth, options.signal);
    const scoreAfter = scoreToComparableCp(evalAfterPlayed, game.userColor);
    const cpLoss = Math.max(0, scoreBefore - scoreAfter);

    const allowedMateAgainst =
      !isForcedMateAgainst(evalBefore, game.userColor) &&
      isForcedMateAgainst(evalAfterPlayed, game.userColor);

    const missedForcedMate =
      isForcedMateFor(evalBefore, game.userColor) &&
      !isForcedMateFor(evalAfterPlayed, game.userColor) &&
      scoreAfter < 350;

    if (cpLoss >= blunderThresholdCp || allowedMateAgainst || missedForcedMate) {
      const bestMoveSan = uciToSan(stepBefore.fen, evalBefore.bestMoveUci) ?? evalBefore.bestMoveUci;

      puzzles.push({
        id: `${game.id}-ply-${moveStep.ply}`,
        gameId: game.id,
        ply: moveStep.ply,
        moveNumber: moveStep.moveNumber,
        fenBefore: stepBefore.fen,
        lastOpponentMove:
          prevOpponentStep?.from && prevOpponentStep?.to
            ? [prevOpponentStep.from, prevOpponentStep.to]
            : undefined,
        userColor: game.userColor,
        playedMoveSan: moveStep.san ?? playedMoveUci,
        playedMoveUci,
        bestMoveSan,
        bestMoveUci: evalBefore.bestMoveUci,
        cpLoss,
        evalBefore,
        evalAfterPlayed,
        status: 'pending',
        attempts: 0,
      });
    }

    options.onProgress?.(i + 1, total);
  }

  return puzzles;
}

export async function evaluateReviewAttempt(
  puzzle: BlunderPuzzle,
  orig: string,
  dest: string,
  evaluatePosition: EvaluatePositionFn,
  depth = 12,
  signal?: AbortSignal,
): Promise<AttemptEvaluation> {
  const chess = new Chess(puzzle.fenBefore);
  const move = chess.move({
    from: orig,
    to: dest,
    promotion: 'q',
  });

  if (!move) {
    throw new Error('Lance ilegal para esta posição.');
  }

  const playedUci = `${move.from}${move.to}${move.promotion ?? ''}`;

  if (playedUci === puzzle.bestMoveUci) {
    return {
      quality: 'best',
      accepted: true,
      playedSan: move.san,
      playedUci,
      cpLoss: 0,
      message: `Acertou em cheio! ${move.san} é o melhor lance da posição.`,
      evalAfterAttempt: null,
    };
  }

  const evalAfterAttempt = await evaluatePosition(chess.fen(), depth, signal);
  const scoreBefore = scoreToComparableCp(puzzle.evalBefore, puzzle.userColor);
  const scoreAfter = scoreToComparableCp(evalAfterAttempt, puzzle.userColor);
  const cpLoss = Math.max(0, scoreBefore - scoreAfter);

  const turnedIntoMateAgainst =
    !isForcedMateAgainst(puzzle.evalBefore, puzzle.userColor) &&
    isForcedMateAgainst(evalAfterAttempt, puzzle.userColor);

  const quality = classifyAttemptQuality(cpLoss, turnedIntoMateAgainst);
  const accepted = quality === 'best' || quality === 'good';

  return {
    quality,
    accepted,
    playedSan: move.san,
    playedUci,
    cpLoss,
    message: buildAttemptFeedback(quality, move.san, cpLoss, turnedIntoMateAgainst),
    evalAfterAttempt,
  };
}

export function uciToSan(fen: string, uci: string): string | null {
  if (!uci || uci.length < 4) {
    return null;
  }
  try {
    const chess = new Chess(fen);
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci.slice(4, 5) : undefined;
    const move = chess.move({ from, to, promotion });
    return move ? move.san : null;
  } catch {
    return null;
  }
}

function extractMoveUci(
  fenBefore: string,
  from: string,
  to: string,
  san: string | null,
): string {
  try {
    const chess = new Chess(fenBefore);
    const move = san ? chess.move(san) : chess.move({ from, to, promotion: 'q' });
    return `${move.from}${move.to}${move.promotion ?? ''}`;
  } catch {
    return `${from}${to}`;
  }
}

function buildAttemptFeedback(
  quality: AttemptEvaluation['quality'],
  playedSan: string,
  cpLoss: number,
  turnedIntoMateAgainst: boolean,
): string {
  const pawnLoss = (cpLoss / 100).toFixed(1);

  switch (quality) {
    case 'best':
      return `Excelente! ${playedSan} também é um lance vencedor na posição.`;
    case 'good':
      return `Boa! ${playedSan} evita a capivarada e mantém uma boa posição.`;
    case 'inaccuracy':
      return `${playedSan} é uma imprecisão (-${pawnLoss} peões). Ainda dá para achar algo mais forte.`;
    case 'mistake':
      return `${playedSan} ainda é um erro (-${pawnLoss} peões). Tente outra ideia!`;
    case 'blunder':
      return turnedIntoMateAgainst
        ? `${playedSan} permite xeque-mate forçado! Tente outro lance.`
        : `${playedSan} também é capivarada (-${pawnLoss} peões). Tente novamente!`;
  }
}

function createAbortError(): Error {
  const err = new Error('Análise cancelada.');
  err.name = 'AbortError';
  return err;
}
