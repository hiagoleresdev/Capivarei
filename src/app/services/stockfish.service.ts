import { Injectable, OnDestroy } from '@angular/core';
import { ParsedUciInfo, parseUciInfoLine } from '../engine/uci-parser';
import { EngineEval } from '../models/chess.model';

export type EvaluatePositionFn = (
  fen: string,
  depth?: number,
  signal?: AbortSignal,
) => Promise<EngineEval>;

interface ActiveJob {
  turnToMove: 'w' | 'b';
  latestInfo: ParsedUciInfo | null;
  aborted: boolean;
  resolve: (value: EngineEval) => void;
  reject: (reason?: unknown) => void;
  cleanupAbort?: () => void;
}

@Injectable({
  providedIn: 'root',
})
export class StockfishService implements OnDestroy {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private queue: Promise<void> = Promise.resolve();
  private activeJob: ActiveJob | null = null;
  private isUciReady = false;
  private resolveReady: (() => void) | null = null;
  private rejectReady: ((err: unknown) => void) | null = null;

  evaluatePosition(fen: string, depth = 11, signal?: AbortSignal): Promise<EngineEval> {
    if (signal?.aborted) {
      return Promise.reject(createAbortError());
    }

    const run = async (): Promise<EngineEval> => {
      if (signal?.aborted) {
        throw createAbortError();
      }
      await this.ensureReady();
      if (signal?.aborted) {
        throw createAbortError();
      }
      return this.runSearch(fen, depth, signal);
    };

    const nextTask = this.queue.then(run, run);
    this.queue = nextTask.then(
      () => undefined,
      () => undefined,
    );
    return nextTask;
  }

  ngOnDestroy(): void {
    if (this.activeJob) {
      this.activeJob.cleanupAbort?.();
      this.activeJob.reject(createAbortError());
      this.activeJob = null;
    }
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
    this.isUciReady = false;
  }

  private ensureReady(): Promise<void> {
    if (this.isUciReady && this.worker) {
      return Promise.resolve();
    }
    if (this.readyPromise) {
      return this.readyPromise;
    }

    if (typeof Worker === 'undefined') {
      return Promise.reject(new Error('Web Workers não são suportados neste navegador.'));
    }

    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;

      try {
        const worker = new Worker('/stockfish/stockfish-18-lite-single.js');
        worker.onmessage = (event: MessageEvent<unknown>) => {
          this.handleWorkerLine(String(event.data ?? ''));
        };
        worker.onerror = () => {
          const err = new Error(
            'Não foi possível carregar o motor Stockfish WASM (/stockfish/stockfish-18-lite-single.js).',
          );
          this.rejectReady?.(err);
          this.readyPromise = null;
          if (this.activeJob) {
            this.activeJob.cleanupAbort?.();
            this.activeJob.reject(err);
            this.activeJob = null;
          }
        };

        this.worker = worker;
        worker.postMessage('uci');
      } catch (error) {
        this.readyPromise = null;
        reject(error);
      }
    });

    return this.readyPromise;
  }

  private runSearch(fen: string, depth: number, signal?: AbortSignal): Promise<EngineEval> {
    return new Promise<EngineEval>((resolve, reject) => {
      const worker = this.worker;
      if (!worker) {
        reject(new Error('Worker do Stockfish indisponível.'));
        return;
      }

      const turnToMove: 'w' | 'b' = fen.split(' ')[1] === 'b' ? 'b' : 'w';

      const job: ActiveJob = {
        turnToMove,
        latestInfo: null,
        aborted: false,
        resolve,
        reject,
      };

      if (signal) {
        const onAbort = () => {
          job.aborted = true;
          worker.postMessage('stop');
        };
        signal.addEventListener('abort', onAbort, { once: true });
        job.cleanupAbort = () => signal.removeEventListener('abort', onAbort);
      }

      this.activeJob = job;
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go depth ${depth}`);
    });
  }

  private handleWorkerLine(rawLine: string): void {
    const line = rawLine.trim();
    if (!line) {
      return;
    }

    if (line === 'uciok') {
      this.worker?.postMessage('isready');
      return;
    }

    if (line === 'readyok') {
      this.isUciReady = true;
      this.resolveReady?.();
      this.resolveReady = null;
      this.rejectReady = null;
      return;
    }

    const job = this.activeJob;
    if (!job) {
      return;
    }

    if (line.startsWith('info ')) {
      const parsed = parseUciInfoLine(line, job.turnToMove);
      if (parsed) {
        job.latestInfo = parsed;
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      const bestMoveToken = line.split(/\s+/)[1] ?? '';
      this.activeJob = null;
      job.cleanupAbort?.();

      if (job.aborted) {
        job.reject(createAbortError());
        return;
      }

      const info = job.latestInfo;
      job.resolve({
        cpFromWhite: info?.cpFromWhite ?? 0,
        mateFromWhite: info?.mateFromWhite ?? null,
        bestMoveUci: bestMoveToken === '(none)' ? '' : bestMoveToken,
        pvUci: info?.pvUci ?? (bestMoveToken && bestMoveToken !== '(none)' ? [bestMoveToken] : []),
        depth: info?.depth ?? 0,
      });
    }
  }
}

function createAbortError(): Error {
  const err = new Error('Análise cancelada.');
  err.name = 'AbortError';
  return err;
}
