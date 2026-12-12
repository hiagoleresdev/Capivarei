export type GameOutcome = 'win' | 'loss' | 'draw';
export type PieceColor = 'white' | 'black';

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
