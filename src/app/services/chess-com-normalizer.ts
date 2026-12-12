import { ChessComGameRaw, GameOutcome, ImportedGame, PieceColor } from '../models/chess.model';

const DRAW_RESULTS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
]);

const RESULT_LABELS: Record<string, string> = {
  win: 'Vitória',
  checkmated: 'Xeque-mate',
  resigned: 'Abandono',
  timeout: 'Tempo esgotado',
  abandoned: 'Partida abandonada',
  agreed: 'Empate por acordo',
  repetition: 'Empate por repetição',
  stalemate: 'Afogamento',
  insufficient: 'Material insuficiente',
  '50move': 'Regra dos 50 lances',
  timevsinsufficient: 'Tempo x material insuficiente',
};

export function classifyOutcome(resultCode: string): GameOutcome {
  if (resultCode === 'win') {
    return 'win';
  }
  if (DRAW_RESULTS.has(resultCode)) {
    return 'draw';
  }
  return 'loss';
}

export function normalizeChessComGame(
  raw: ChessComGameRaw,
  targetUsername: string,
): ImportedGame | null {
  if (raw.rules !== 'chess' || !raw.pgn) {
    return null;
  }

  const normalizedTarget = targetUsername.trim().toLowerCase();
  const isWhite = raw.white.username.toLowerCase() === normalizedTarget;
  const isBlack = raw.black.username.toLowerCase() === normalizedTarget;

  if (!isWhite && !isBlack) {
    return null;
  }

  const userColor: PieceColor = isWhite ? 'white' : 'black';
  const userPlayer = isWhite ? raw.white : raw.black;
  const opponentPlayer = isWhite ? raw.black : raw.white;
  const outcome = classifyOutcome(userPlayer.result);

  const fallbackDetail =
    outcome === 'win' ? 'Vitória' : outcome === 'draw' ? 'Empate' : 'Derrota';

  return {
    id: extractGameId(raw.url, raw.end_time),
    url: raw.url,
    pgn: raw.pgn,
    endTime: raw.end_time,
    timeClass: raw.time_class,
    rated: raw.rated,
    userColor,
    userRating: userPlayer.rating,
    opponentUsername: opponentPlayer.username,
    opponentRating: opponentPlayer.rating,
    outcome,
    resultDetail: RESULT_LABELS[userPlayer.result] ?? fallbackDetail,
  };
}

function extractGameId(url: string, endTime: number): string {
  const segments = url.split('/').filter(Boolean);
  const lastSegment = segments.at(-1);
  return lastSegment ? `chesscom-${lastSegment}` : `chesscom-${endTime}`;
}
