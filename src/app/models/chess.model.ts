export type GameOutcome = 'win' | 'loss' | 'draw';
export type PieceColor = 'white' | 'black';
export type MoveQuality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface ChessComArchivesResponse {
  archives: string[];
}

export interface ChessComPlayerRaw {
  username: string;
  rating: number;
  result: string;
}

export interface ChessComGameRaw {
  url: string;
  pgn?: string;
  time_control: string;
  end_time: number;
  rated: boolean;
  time_class: string;
  rules: string;
  white: ChessComPlayerRaw;
  black: ChessComPlayerRaw;
}

export interface ChessComMonthlyGamesResponse {
  games: ChessComGameRaw[];
}

export interface ImportedGame {
  id: string;
  url: string;
  pgn: string;
  endTime: number;
  timeClass: string;
  rated: boolean;
  userColor: PieceColor;
  userRating: number;
  opponentUsername: string;
  opponentRating: number;
  outcome: GameOutcome;
  resultDetail: string;
}

export interface EngineEval {
  cpFromWhite: number | null;
  mateFromWhite: number | null;
  bestMoveUci: string;
  pvUci: string[];
  depth: number;
}

export interface BlunderPuzzle {
  id: string;
  gameId: string;
  ply: number;
  moveNumber: number;
  fenBefore: string;
  lastOpponentMove?: [string, string];
  userColor: PieceColor;
  playedMoveSan: string;
  playedMoveUci: string;
  bestMoveSan: string;
  bestMoveUci: string;
  cpLoss: number;
  evalBefore: EngineEval;
  evalAfterPlayed: EngineEval;
  status: 'pending' | 'solved' | 'revealed';
  attempts: number;
}

export interface AttemptEvaluation {
  quality: MoveQuality;
  accepted: boolean;
  playedSan: string;
  playedUci: string;
  cpLoss: number;
  message: string;
  evalAfterAttempt: EngineEval | null;
}
