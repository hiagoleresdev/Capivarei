import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Config } from '@lichess-org/chessground/config';
import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import { PieceColor } from '../../models/chess.model';

export interface BoardMoveEvent {
  orig: Key;
  dest: Key;
}

@Component({
  selector: 'app-chess-board',
  standalone: true,
  templateUrl: './chess-board.component.html',
  styleUrl: './chess-board.component.css',
})
export class ChessBoardComponent implements AfterViewInit, OnDestroy {
  private readonly boardHost = viewChild.required<ElementRef<HTMLElement>>('boardHost');

  readonly fen = input.required<string>();
  readonly orientation = input<PieceColor>('white');
  readonly turnColor = input<PieceColor>('white');
  readonly lastMove = input<[Key, Key] | undefined>(undefined);
  readonly movableColor = input<PieceColor | 'both' | undefined>(undefined);
  readonly dests = input<Map<Key, Key[]> | undefined>(undefined);
  readonly autoShapes = input<DrawShape[]>([]);

  readonly movePlayed = output<BoardMoveEvent>();

  private ground: Api | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor() {
    effect(() => {
      const config = this.buildConfig();
      if (!this.ground) {
        return;
      }
      this.ground.set(config);
    });
  }

  ngAfterViewInit(): void {
    const element = this.boardHost().nativeElement;
    this.ground = Chessground(element, this.buildConfig());

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.ground?.redrawAll();
      });
      this.resizeObserver.observe(element);
    }
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.ground?.destroy();
    this.ground = null;
  }

  private buildConfig(): Config {
    const movableColor = this.movableColor();
    const dests = this.dests();

    return {
      fen: this.fen(),
      orientation: this.orientation(),
      turnColor: this.turnColor(),
      lastMove: this.lastMove(),
      coordinates: true,
      animation: {
        enabled: true,
        duration: 180,
      },
      movable: {
        free: false,
        color: movableColor,
        dests,
        showDests: true,
        events: {
          after: (orig: Key, dest: Key) => {
            this.movePlayed.emit({ orig, dest });
          },
        },
      },
      drawable: {
        enabled: true,
        autoShapes: this.autoShapes(),
      },
    };
  }
}
