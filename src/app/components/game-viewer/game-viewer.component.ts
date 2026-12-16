import { Component, HostListener, computed, effect, input, signal } from '@angular/core';
import type { Key } from '@lichess-org/chessground/types';
import { Chess } from 'chess.js';
import {
  TimelineStep,
  buildMoveRows,
  getLegalDests,
  parsePgnTimeline,
} from '../../analysis/pgn-timeline';
import { ImportedGame, PieceColor } from '../../models/chess.model';
import { BoardMoveEvent, ChessBoardComponent } from '../chess-board/chess-board.component';

@Component({
  selector: 'app-game-viewer',
  standalone: true,
  imports: [ChessBoardComponent],
  templateUrl: './game-viewer.component.html',
  styleUrl: './game-viewer.component.css',
})
export class GameViewerComponent {
  readonly game = input.required<ImportedGame>();

  readonly currentPly = signal<number>(0);
  readonly orientation = signal<PieceColor>('white');
  readonly exploreFen = signal<string | null>(null);
  readonly exploreLastMove = signal<[Key, Key] | undefined>(undefined);

  readonly parsedTimeline = computed<{ steps: TimelineStep[]; error: string | null }>(() => {
    try {
      return { steps: parsePgnTimeline(this.game().pgn), error: null };
    } catch {
      return { steps: [], error: 'Não foi possível interpretar o PGN desta partida.' };
    }
  });

  readonly moveRows = computed(() => buildMoveRows(this.parsedTimeline().steps));

  readonly activeStep = computed<TimelineStep | null>(() => {
    const steps = this.parsedTimeline().steps;
    if (steps.length === 0) {
      return null;
    }
    const index = Math.min(Math.max(this.currentPly(), 0), steps.length - 1);
    return steps[index] ?? null;
  });

  readonly activeFen = computed<string>(() => {
    return this.exploreFen() ?? this.activeStep()?.fen ?? 'start';
  });

  readonly activeTurnColor = computed<PieceColor>(() => {
    const fen = this.activeFen();
    if (fen === 'start') {
      return 'white';
    }
    const chess = new Chess(fen);
    return chess.turn() === 'w' ? 'white' : 'black';
  });

  readonly activeLastMove = computed<[Key, Key] | undefined>(() => {
    if (this.exploreFen()) {
      return this.exploreLastMove();
    }
    const step = this.activeStep();
    if (step?.from && step?.to) {
      return [step.from, step.to];
    }
    return undefined;
  });

  readonly legalDests = computed<Map<Key, Key[]>>(() => {
    const fen = this.activeFen();
    if (fen === 'start') {
      return new Map();
    }
    return getLegalDests(fen);
  });

  readonly isExploring = computed(() => this.exploreFen() !== null);

  constructor() {
    effect(() => {
      const selected = this.game();
      this.orientation.set(selected.userColor);
      this.currentPly.set(0);
      this.clearExploration();
    });
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const tag = target?.tagName.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      return;
    }

    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      this.goPrev();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      this.goNext();
    }
  }

  goToPly(ply: number): void {
    const maxPly = Math.max(0, this.parsedTimeline().steps.length - 1);
    this.currentPly.set(Math.min(Math.max(ply, 0), maxPly));
    this.clearExploration();
  }

  goFirst(): void {
    this.goToPly(0);
  }

  goPrev(): void {
    this.goToPly(this.currentPly() - 1);
  }

  goNext(): void {
    this.goToPly(this.currentPly() + 1);
  }

  goLast(): void {
    this.goToPly(this.parsedTimeline().steps.length - 1);
  }

  flipBoard(): void {
    this.orientation.update((current) => (current === 'white' ? 'black' : 'white'));
  }

  onBoardMove(event: BoardMoveEvent): void {
    const chess = new Chess(this.activeFen());
    const move = chess.move({
      from: event.orig,
      to: event.dest,
      promotion: 'q',
    });

    if (!move) {
      return;
    }

    this.exploreFen.set(chess.fen());
    this.exploreLastMove.set([event.orig, event.dest]);
  }

  clearExploration(): void {
    this.exploreFen.set(null);
    this.exploreLastMove.set(undefined);
  }
}
