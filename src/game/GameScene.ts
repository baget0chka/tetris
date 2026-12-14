import Phaser from "phaser";
import { Board } from "./Board";
import { BoardRenderer } from "./BoardRenderer";
import { UiRenderer } from "./UiRenderer";
import { InputController, InputCallbacks } from "./InputController";
import { TouchController } from "./TouchController";
import { computeLayout } from "./layout";
import { createPiece, resetPieceBag } from "./PieceFactory";
import { ActivePiece, rotateClockwise } from "./tetrominoes";
import {
  FALL_INTERVAL_MS,
  LINE_CLEAR_PAUSE_MS,
  PHASE_2_AUTO_DROP_ROW,
  PHASE_2_SCORE,
  PHASE_2_SPEEDUP,
  ROTATION_KICKS,
  SOFT_DROP_INTERVAL_MS,
} from "./constants";

/**
 * Тетрис: сверху падают фигуры, из заполненных рядов линии исчезают,
 * при отсутствии места для новой фигуры игра заканчивается.
 *
 * Управление: A / D — движение, W — поворот, S — ускоренное падение,
 * Пробел — мгновенный сброс вниз (и закрытие окна фазы 2),
 * R / Enter — начать заново, P / Esc — пауза и продолжение.
 *
 * Сцена-координатор: связывает модель (Board), ввод (InputController),
 * отрисовку (BoardRenderer) и интерфейс (UiRenderer).
 */
export class GameScene extends Phaser.Scene {
  private board = new Board();
  private boardRenderer!: BoardRenderer;
  private uiRenderer!: UiRenderer;
  private inputController!: InputController;
  private touchController!: TouchController;

  /** Есть ли на устройстве сенсорный ввод (телефон/планшет). */
  private hasTouch = false;

  private piece: ActivePiece | null = null;

  private isGameOver = false;
  private isPaused = false;
  private isPhase2 = false;
  /** Открыто окно-объяснение о начале второй фазы: игра замирает. */
  private isPhase2DialogOpen = false;
  private dropTimer = 0;
  /** Остаток короткой паузы после сборки линии (0 — паузы нет). */
  private lineClearPauseTimer = 0;

  constructor() {
    super("GameScene");
  }

  create(): void {
    if (!this.input.keyboard) {
      throw new Error("Keyboard input is unavailable.");
    }

    this.boardRenderer = new BoardRenderer(this);
    this.uiRenderer = new UiRenderer(this);

    // Сенсорный ввод: на телефоне показываем экранные кнопки.
    this.hasTouch = navigator.maxTouchPoints > 0;

    const callbacks: InputCallbacks = {
      onMove: (direction) => this.movePiece(direction),
      onRotate: () => this.rotatePiece(),
      onSoftDrop: () => this.softDropStep(),
      onHardDrop: () => this.hardDrop(),
      onRestart: () => this.restart(),
      onTogglePause: () => this.togglePause(),
      onClosePhase2Dialog: () => this.closePhase2Dialog(),
    };

    this.inputController = new InputController(this, callbacks);
    this.touchController = new TouchController(this, callbacks);

    // Первичная раскладка под текущий размер окна.
    this.rebuildLayout(this.scale.width, this.scale.height);

    // На телефоне тап закрывает окна (пауза/конец игры/фаза 2).
    this.input.on("pointerdown", this.handlePointerDown, this);

    // При изменении размера окна/экрана пересобираем макет.
    this.scale.on("resize", this.handleResize, this);
    this.events.once("shutdown", () => {
      this.scale.off("resize", this.handleResize, this);
      this.input.off("pointerdown", this.handlePointerDown, this);
    });

    this.spawnPiece();
  }

  /**
   * Тап по экрану на сенсорном устройстве: закрывает окно фазы 2 и
   * перезапускает игру после проигрыша. Пауза управляется кнопкой паузы.
   */
  private handlePointerDown(): void {
    if (this.isPhase2DialogOpen) {
      this.closePhase2Dialog();
    } else if (this.isGameOver) {
      this.restart();
    }
  }

  private handleResize(gameSize: Phaser.Structs.Size): void {
    this.rebuildLayout(gameSize.width, gameSize.height);
  }

  /**
   * Пересобирает доску и интерфейс под новый размер экрана и
   * восстанавливает текущее состояние (счёт, панели, фазу).
   */
  private rebuildLayout(width: number, height: number): void {
    const layout = computeLayout(width, height, this.hasTouch);
    this.boardRenderer.rebuild(layout);
    this.uiRenderer.rebuild(layout);
    this.touchController.rebuild(layout);
    this.boardRenderer.draw(this.board, this.piece);
    this.syncUi();
  }

  /** Приводит интерфейс в соответствие с текущим состоянием игры. */
  private syncUi(): void {
    this.uiRenderer.setScore(this.board.score);

    if (this.isPhase2) this.uiRenderer.showPhase2();
    else this.uiRenderer.hidePhase2();

    if (this.isGameOver) this.uiRenderer.showGameOver(this.board.score);
    else this.uiRenderer.hideGameOver();

    if (this.isPaused) this.uiRenderer.showPause();
    else this.uiRenderer.hidePause();

    if (this.isPhase2DialogOpen) this.uiRenderer.showPhase2Dialog();
    else this.uiRenderer.hidePhase2Dialog();

    this.touchController.setPaused(this.isPaused);
  }

  update(_time: number, delta: number): void {
    this.inputController.update(delta, this.isPaused, this.isPhase2DialogOpen);
    this.touchController.update(
      delta,
      !this.isPaused && !this.isGameOver && !this.isPhase2DialogOpen,
    );

    // Во время паузы, game over и открытого окна фазы 2 игровое состояние
    // не меняется: таймер падения не тикает, движения и спавн не выполняются.
    if (this.isPaused || this.isGameOver || this.isPhase2DialogOpen) return;

    // Короткая пауза после сборки линии: поле «замирает», чтобы игрок
    // успел заметить результат. Новая фигура появится по её окончании.
    if (this.lineClearPauseTimer > 0) {
      this.lineClearPauseTimer = Math.max(0, this.lineClearPauseTimer - delta);
      if (this.lineClearPauseTimer === 0) {
        this.spawnPiece();
      }
      return;
    }

    if (!this.piece) return;

    this.handleGravity(delta);

    // Вторая фаза: фигура мгновенно сбрасывается, достигнув 6-й строки сверху.
    if (this.piece && this.isPhase2 && this.piece.y >= PHASE_2_AUTO_DROP_ROW) {
      this.hardDrop();
    }
  }

  // --- Спавн и гравитация ---------------------------------------------

  private spawnPiece(): void {
    const piece = createPiece();

    if (this.board.collides(piece.shape, piece.x, piece.y)) {
      this.gameOver();
      return;
    }

    this.piece = piece;
    this.dropTimer = 0;
    this.boardRenderer.draw(this.board, this.piece);
  }

  private handleGravity(delta: number): void {
    const speedup = this.isPhase2 ? PHASE_2_SPEEDUP : 1;
    const interval =
      (this.inputController.isSoftDropDown()
        ? SOFT_DROP_INTERVAL_MS
        : FALL_INTERVAL_MS) / speedup;
    this.dropTimer += delta;
    if (this.dropTimer >= interval) {
      this.dropTimer = 0;
      this.stepDown();
    }
  }

  // --- Пауза ------------------------------------------------------------

  private togglePause(): void {
    if (this.isGameOver || this.isPhase2DialogOpen) return;

    this.isPaused = !this.isPaused;
    this.inputController.reset();
    this.touchController.setPaused(this.isPaused);

    if (this.isPaused) {
      this.uiRenderer.showPause();
    } else {
      this.uiRenderer.hidePause();
    }
  }

  // --- Окно начала второй фазы ------------------------------------------

  private openPhase2Dialog(): void {
    this.isPhase2DialogOpen = true;
    this.uiRenderer.showPhase2();
    this.uiRenderer.showPhase2Dialog();
  }

  private closePhase2Dialog(): void {
    if (!this.isPhase2DialogOpen) return;

    this.isPhase2DialogOpen = false;
    this.uiRenderer.hidePhase2Dialog();
  }

  // --- Действия с фигурой ---------------------------------------------

  private movePiece(direction: number): void {
    if (this.isGameOver || !this.piece) return;
    if (this.board.collides(this.piece.shape, this.piece.x + direction, this.piece.y))
      return;

    this.piece.x += direction;
    this.boardRenderer.draw(this.board, this.piece);
  }

  private rotatePiece(): void {
    if (this.isGameOver || !this.piece) return;

    const rotated = rotateClockwise(this.piece.shape);
    for (const kick of ROTATION_KICKS) {
      if (!this.board.collides(rotated, this.piece.x + kick, this.piece.y)) {
        this.piece.shape = rotated;
        this.piece.x += kick;
        this.boardRenderer.draw(this.board, this.piece);
        return;
      }
    }
  }

  /** Мягкое падение: сдвиг фигуры ровно на одну клетку вниз. */
  private softDropStep(): void {
    if (this.isGameOver || !this.piece) return;
    this.stepDown();
  }

  private stepDown(): void {
    if (!this.piece) return;

    if (this.board.collides(this.piece.shape, this.piece.x, this.piece.y + 1)) {
      this.lockPiece();
      return;
    }

    this.piece.y += 1;
    this.boardRenderer.draw(this.board, this.piece);
  }

  private hardDrop(): void {
    if (this.isGameOver || !this.piece) return;

    while (!this.board.collides(this.piece.shape, this.piece.x, this.piece.y + 1)) {
      this.piece.y += 1;
    }
    this.lockPiece();
  }

  private lockPiece(): void {
    if (!this.piece) return;

    const { shape, x, y, color } = this.piece;
    const cleared = this.board.lockPiece(shape, x, y, color);
    if (cleared > 0) {
      this.uiRenderer.setScore(this.board.score);

      // Переход во вторую фазу по достижении порога очков:
      // показываем окно с объяснением, игра замирает до нажатия пробела.
      if (!this.isPhase2 && this.board.score >= PHASE_2_SCORE) {
        this.isPhase2 = true;
        this.openPhase2Dialog();
      }
    }

    this.piece = null;
    this.dropTimer = 0;

    if (cleared > 0) {
      // Линия собрана: замираем на LINE_CLEAR_PAUSE_MS и только потом
      // выпускаем следующую фигуру.
      this.lineClearPauseTimer = LINE_CLEAR_PAUSE_MS;
      this.boardRenderer.draw(this.board, null);
      return;
    }

    this.spawnPiece();
  }

  // --- Конец игры и рестарт -------------------------------------------

  private gameOver(): void {
    this.isGameOver = true;
    this.piece = null;

    this.uiRenderer.showGameOver(this.board.score);
    this.boardRenderer.draw(this.board, null);
  }

  private restart(): void {
    this.board.reset();
    resetPieceBag();
    this.isGameOver = false;
    this.isPaused = false;
    this.isPhase2 = false;
    this.isPhase2DialogOpen = false;
    this.piece = null;
    this.dropTimer = 0;
    this.lineClearPauseTimer = 0;
    this.inputController.reset();
    this.touchController.reset();

    this.uiRenderer.setScore(0);
    this.uiRenderer.hideGameOver();
    this.uiRenderer.hidePause();
    this.uiRenderer.hidePhase2();
    this.uiRenderer.hidePhase2Dialog();

    this.spawnPiece();
  }
}
