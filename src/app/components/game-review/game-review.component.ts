import {
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { Chess } from 'chess.js';
import { analyzeGameForBlunders, evaluateReviewAttempt } from '../../analysis/game-analyzer';
import { getLegalDests } from '../../analysis/pgn-timeline';
import {
  AttemptEvaluation,
  BlunderPuzzle,
  ImportedGame,
  PieceColor,
} from '../../models/chess.model';
import { StockfishService } from '../../services/stockfish.service';
import { BoardMoveEvent, ChessBoardComponent } from '../chess-board/chess-board.component';
import { GameViewerComponent } from '../game-viewer/game-viewer.component';

type ViewMode = 'review' | 'full-game';

@Component({
  selector: 'app-game-review',
  standalone: true,
  imports: [ChessBoardComponent, GameViewerComponent],
  templateUrl: './game-review.component.html',
  styleUrl: './game-review.component.css',
})
export class GameReviewComponent implements OnDestroy {
  private readonly stockfish = inject(StockfishService);

  readonly game = input.required<ImportedGame>();

  readonly viewMode = signal<ViewMode>('review');
  readonly analyzing = signal<boolean>(false);
  readonly analysisError = signal<string | null>(null);
  readonly progressDone = signal<number>(0);
  readonly progressTotal = signal<number>(0);

  readonly puzzles = signal<BlunderPuzzle[]>([]);
  readonly activeIndex = signal<number>(0);

  readonly evaluatingAttempt = signal<boolean>(false);
  readonly attemptPreviewFen = signal<string | null>(null);
  readonly attemptPreviewMove = signal<[Key, Key] | undefined>(undefined);
  readonly attemptFeedback = signal<AttemptEvaluation | null>(null);
  readonly showHint = signal<boolean>(false);
  readonly showSolution = signal<boolean>(false);

  private readonly puzzleCache = new Map<string, BlunderPuzzle[]>();
  private analysisAbort: AbortController | null = null;
  private attemptAbort: AbortController | null = null;
  private autoAdvanceTimer: ReturnType<typeof setTimeout> | null = null;
  private resetPreviewTimer: ReturnType<typeof setTimeout> | null = null;

  readonly progressPercent = computed(() => {
    const total = this.progressTotal();
    if (total <= 0) {
      return 0;
    }
    return Math.min(100, Math.round((this.progressDone() / total) * 100));
  });

  readonly activePuzzle = computed<BlunderPuzzle | null>(() => {
    const list = this.puzzles();
    if (list.length === 0) {
      return null;
    }
    const idx = Math.min(Math.max(this.activeIndex(), 0), list.length - 1);
    return list[idx] ?? null;
  });

  readonly solvedCount = computed(
    () => this.puzzles().filter((p) => p.status === 'solved').length,
  );

  readonly allSolved = computed(() => {
    const list = this.puzzles();
    return list.length > 0 && list.every((p) => p.status === 'solved');
  });

  readonly boardFen = computed<string>(() => {
    return this.attemptPreviewFen() ?? this.activePuzzle()?.fenBefore ?? 'start';
  });

  readonly boardOrientation = computed<PieceColor>(() => {
    return this.activePuzzle()?.userColor ?? this.game().userColor;
  });

  readonly boardTurnColor = computed<PieceColor>(() => {
    const fen = this.boardFen();
    if (fen === 'start') {
      return 'white';
    }
    return fen.split(' ')[1] === 'b' ? 'black' : 'white';
  });

  readonly boardLastMove = computed<[Key, Key] | undefined>(() => {
    if (this.attemptPreviewMove()) {
      return this.attemptPreviewMove();
    }
    const last = this.activePuzzle()?.lastOpponentMove;
    return last ? [last[0] as Key, last[1] as Key] : undefined;
  });

  readonly boardMovableColor = computed<PieceColor | undefined>(() => {
    const puzzle = this.activePuzzle();
    if (!puzzle || this.analyzing() || this.evaluatingAttempt() || this.attemptPreviewFen()) {
      return undefined;
    }
    return puzzle.userColor;
  });

  readonly boardDests = computed<Map<Key, Key[]>>(() => {
    const fen = this.boardFen();
    if (fen === 'start' || !this.boardMovableColor()) {
      return new Map();
    }
    return getLegalDests(fen);
  });

  readonly boardShapes = computed<DrawShape[]>(() => {
    const puzzle = this.activePuzzle();
    if (!puzzle) {
      return [];
    }

    const shapes: DrawShape[] = [];
    const feedback = this.attemptFeedback();

    if (feedback && feedback.playedUci.length >= 4) {
      shapes.push({
        orig: feedback.playedUci.slice(0, 2) as Key,
        dest: feedback.playedUci.slice(2, 4) as Key,
        brush: feedback.accepted ? 'green' : 'red',
      });
    }

    if (this.showSolution() && puzzle.bestMoveUci.length >= 4) {
      shapes.push({
        orig: puzzle.bestMoveUci.slice(0, 2) as Key,
        dest: puzzle.bestMoveUci.slice(2, 4) as Key,
        brush: 'green',
      });
    } else if (this.showHint() && puzzle.bestMoveUci.length >= 2) {
      shapes.push({
        orig: puzzle.bestMoveUci.slice(0, 2) as Key,
        brush: 'yellow',
      });
    }

    return shapes;
  });

  constructor() {
    effect(() => {
      const selected = this.game();
      untracked(() => {
        void this.startGameAnalysis(selected);
      });
    });
  }

  ngOnDestroy(): void {
    this.cancelPendingWork();
  }

  selectPuzzle(index: number): void {
    this.clearAttemptState();
    this.activeIndex.set(index);
  }

  goToNextPending(): void {
    const list = this.puzzles();
    if (list.length === 0) {
      return;
    }
    const current = this.activeIndex();
    const afterCurrent = list.findIndex((p, idx) => idx > current && p.status !== 'solved');
    if (afterCurrent !== -1) {
      this.selectPuzzle(afterCurrent);
      return;
    }
    const fromStart = list.findIndex((p, idx) => idx !== current && p.status !== 'solved');
    if (fromStart !== -1) {
      this.selectPuzzle(fromStart);
    }
  }

  revealHint(): void {
    this.showHint.set(true);
  }

  revealSolution(): void {
    const puzzle = this.activePuzzle();
    if (!puzzle) {
      return;
    }
    this.showSolution.set(true);
    this.updatePuzzle(puzzle.id, (item) => ({
      ...item,
      status: item.status === 'solved' ? 'solved' : 'revealed',
    }));
  }

  resetCurrentPuzzle(): void {
    const puzzle = this.activePuzzle();
    if (!puzzle) {
      return;
    }
    this.clearAttemptState();
    this.updatePuzzle(puzzle.id, (item) => ({
      ...item,
      status: 'pending',
    }));
  }

  retryAnalysis(): void {
    this.puzzleCache.delete(this.game().id);
    void this.startGameAnalysis(this.game());
  }

  async onAttemptMove(event: BoardMoveEvent): Promise<void> {
    const puzzle = this.activePuzzle();
    if (!puzzle || this.evaluatingAttempt()) {
      return;
    }

    this.clearTimers();
    this.attemptAbort?.abort();
    this.attemptAbort = new AbortController();

    const chess = new Chess(puzzle.fenBefore);
    const move = chess.move({
      from: event.orig,
      to: event.dest,
      promotion: 'q',
    });

    if (!move) {
      return;
    }

    this.attemptPreviewFen.set(chess.fen());
    this.attemptPreviewMove.set([event.orig, event.dest]);
    this.evaluatingAttempt.set(true);
    this.attemptFeedback.set(null);

    try {
      const evaluation = await evaluateReviewAttempt(
        puzzle,
        event.orig,
        event.dest,
        (fen, depth, signal) => this.stockfish.evaluatePosition(fen, depth, signal),
        12,
        this.attemptAbort.signal,
      );

      this.attemptFeedback.set(evaluation);
      this.updatePuzzle(puzzle.id, (item) => ({
        ...item,
        attempts: item.attempts + 1,
        status: evaluation.accepted ? 'solved' : item.status,
      }));

      if (evaluation.accepted) {
        this.showHint.set(false);
        this.showSolution.set(false);

        const hasNextPending = this.puzzles().some(
          (p) => p.id !== puzzle.id && p.status !== 'solved',
        );
        if (hasNextPending) {
          this.autoAdvanceTimer = setTimeout(() => {
            this.goToNextPending();
          }, 1200);
        }
      } else {
        this.resetPreviewTimer = setTimeout(() => {
          this.attemptPreviewFen.set(null);
          this.attemptPreviewMove.set(undefined);
        }, 900);
      }
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') {
        this.attemptPreviewFen.set(null);
        this.attemptPreviewMove.set(undefined);
      }
    } finally {
      this.evaluatingAttempt.set(false);
    }
  }

  private async startGameAnalysis(game: ImportedGame): Promise<void> {
    this.cancelPendingWork();
    this.clearAttemptState();
    this.viewMode.set('review');
    this.analysisError.set(null);
    this.progressDone.set(0);
    this.progressTotal.set(0);

    const cached = this.puzzleCache.get(game.id);
    if (cached) {
      this.puzzles.set(cached);
      this.activeIndex.set(0);
      this.analyzing.set(false);
      return;
    }

    this.puzzles.set([]);
    this.activeIndex.set(0);
    this.analyzing.set(true);

    const controller = new AbortController();
    this.analysisAbort = controller;

    try {
      const found = await analyzeGameForBlunders(
        game,
        (fen, depth, signal) => this.stockfish.evaluatePosition(fen, depth, signal),
        {
          depth: 10,
          blunderThresholdCp: 200,
          onProgress: (done, total) => {
            if (controller.signal.aborted) {
              return;
            }
            this.progressDone.set(done);
            this.progressTotal.set(total);
          },
          signal: controller.signal,
        },
      );

      if (controller.signal.aborted) {
        return;
      }

      this.puzzleCache.set(game.id, found);
      this.puzzles.set(found);
      this.activeIndex.set(0);
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') {
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : 'Erro ao analisar a partida com o Stockfish.';
      this.analysisError.set(message);
    } finally {
      if (!controller.signal.aborted) {
        this.analyzing.set(false);
      }
    }
  }

  private updatePuzzle(id: string, updater: (item: BlunderPuzzle) => BlunderPuzzle): void {
    const updatedList = this.puzzles().map((item) => (item.id === id ? updater(item) : item));
    this.puzzles.set(updatedList);
    this.puzzleCache.set(this.game().id, updatedList);
  }

  private clearAttemptState(): void {
    this.clearTimers();
    this.attemptAbort?.abort();
    this.evaluatingAttempt.set(false);
    this.attemptPreviewFen.set(null);
    this.attemptPreviewMove.set(undefined);
    this.attemptFeedback.set(null);
    this.showHint.set(false);
    this.showSolution.set(false);
  }

  private clearTimers(): void {
    if (this.autoAdvanceTimer) {
      clearTimeout(this.autoAdvanceTimer);
      this.autoAdvanceTimer = null;
    }
    if (this.resetPreviewTimer) {
      clearTimeout(this.resetPreviewTimer);
      this.resetPreviewTimer = null;
    }
  }

  private cancelPendingWork(): void {
    this.clearTimers();
    this.analysisAbort?.abort();
    this.attemptAbort?.abort();
  }
}
