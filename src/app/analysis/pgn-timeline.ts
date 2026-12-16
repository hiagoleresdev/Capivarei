import type { Key } from '@lichess-org/chessground/types';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { PieceColor } from '../models/chess.model';

export interface TimelineStep {
  ply: number;
  fen: string;
  turnColor: PieceColor;
  san: string | null;
  from: Key | null;
  to: Key | null;
  playedBy: PieceColor | null;
  moveNumber: number;
}

export interface MoveRow {
  moveNumber: number;
  white?: TimelineStep;
  black?: TimelineStep;
}

export function parsePgnTimeline(pgn: string): TimelineStep[] {
  const chess = new Chess();
  chess.loadPgn(pgn);

  const history = chess.history({ verbose: true });
  const initialFen = history[0]?.before ?? (chess.fen() || DEFAULT_POSITION);

  const initialChess = new Chess(initialFen);
  const steps: TimelineStep[] = [
    {
      ply: 0,
      fen: initialFen,
      turnColor: initialChess.turn() === 'w' ? 'white' : 'black',
      san: null,
      from: null,
      to: null,
      playedBy: null,
      moveNumber: 0,
    },
  ];

  history.forEach((move, index) => {
    const ply = index + 1;
    const playedBy: PieceColor = move.color === 'w' ? 'white' : 'black';
    const nextTurn: PieceColor = playedBy === 'white' ? 'black' : 'white';

    steps.push({
      ply,
      fen: move.after,
      turnColor: nextTurn,
      san: move.san,
      from: move.from as Key,
      to: move.to as Key,
      playedBy,
      moveNumber: Math.floor(index / 2) + 1,
    });
  });

  return steps;
}

export function buildMoveRows(steps: TimelineStep[]): MoveRow[] {
  const rows: MoveRow[] = [];

  for (const step of steps) {
    if (step.ply === 0 || !step.playedBy) {
      continue;
    }

    if (step.playedBy === 'white') {
      rows.push({
        moveNumber: step.moveNumber,
        white: step,
      });
      continue;
    }

    const lastRow = rows.at(-1);
    if (lastRow && lastRow.moveNumber === step.moveNumber && !lastRow.black) {
      lastRow.black = step;
    } else {
      rows.push({
        moveNumber: step.moveNumber,
        black: step,
      });
    }
  }

  return rows;
}

export function getLegalDests(fen: string): Map<Key, Key[]> {
  const chess = new Chess(fen);
  const dests = new Map<Key, Key[]>();

  for (const move of chess.moves({ verbose: true })) {
    const from = move.from as Key;
    const to = move.to as Key;
    const existing = dests.get(from);
    if (existing) {
      existing.push(to);
    } else {
      dests.set(from, [to]);
    }
  }

  return dests;
}
