import Phaser from "phaser";
import { Board } from "./Board";
import { ActivePiece } from "./tetrominoes";
import { COLS, ROWS } from "./constants";
import { Layout } from "./layout";

// --- Цвета оформления доски ------------------------------------------

const BOARD_BACKGROUND_COLOR = 0x1e293b;
const BOARD_FRAME_COLOR = 0x334155;
const EMPTY_CELL_COLOR = 0x0f172a;

// --- Сетка поля -------------------------------------------------------

const GRID_LINE_COLOR = 0x334155;
const GRID_LINE_ALPHA = 0.6;
const GRID_LINE_WIDTH = 1;

/** Толщина рамки вокруг поля, px. */
const FRAME_THICKNESS = 4;
/** Зазор между соседними клетками, px. */
const CELL_GAP = 2;

/**
 * Отрисовка доски: фон, рамка и клетки.
 * Клетки создаются один раз, дальше только переключается цвет и видимость.
 * При изменении размера окна поле пересобирается под новый макет.
 */
export class BoardRenderer {
  private cellRects: Phaser.GameObjects.Rectangle[][] = [];
  private objects: Phaser.GameObjects.GameObject[] = [];

  constructor(private readonly scene: Phaser.Scene) {}

  /** Полностью пересобирает поле под новый макет. */
  rebuild(layout: Layout): void {
    this.clear();
    this.buildBoard(layout);
  }

  private clear(): void {
    for (const obj of this.objects) {
      obj.destroy();
    }
    this.objects = [];
    this.cellRects = [];
  }

  private track<T extends Phaser.GameObjects.GameObject>(obj: T): T {
    this.objects.push(obj);
    return obj;
  }

  private buildBoard(layout: Layout): void {
    const {
      boardX,
      boardY,
      boardWidth: width,
      boardHeight: height,
      cellSize,
    } = layout;

    // Фон доски.
    this.track(
      this.scene.add.rectangle(
        boardX + width / 2,
        boardY + height / 2,
        width,
        height,
        BOARD_BACKGROUND_COLOR,
      ),
    );

    // Рамка доски из четырёх полос.
    this.track(
      this.scene.add.rectangle(
        boardX + width / 2,
        boardY - FRAME_THICKNESS / 2,
        width + FRAME_THICKNESS,
        FRAME_THICKNESS,
        BOARD_FRAME_COLOR,
      ),
    );
    this.track(
      this.scene.add.rectangle(
        boardX + width / 2,
        boardY + height + FRAME_THICKNESS / 2,
        width + FRAME_THICKNESS,
        FRAME_THICKNESS,
        BOARD_FRAME_COLOR,
      ),
    );
    this.track(
      this.scene.add.rectangle(
        boardX - FRAME_THICKNESS / 2,
        boardY + height / 2,
        FRAME_THICKNESS,
        height + FRAME_THICKNESS,
        BOARD_FRAME_COLOR,
      ),
    );
    this.track(
      this.scene.add.rectangle(
        boardX + width + FRAME_THICKNESS / 2,
        boardY + height / 2,
        FRAME_THICKNESS,
        height + FRAME_THICKNESS,
        BOARD_FRAME_COLOR,
      ),
    );

    // Сетка: тонкие линии между клетками. Рисуется поверх фона,
    // но под клетками — заполненные клетки её перекрывают.
    this.drawGrid(layout);

    // Клетки: создаём один раз, дальше только переключаем цвет и видимость.
    const cellDrawSize = Math.max(1, cellSize - CELL_GAP);
    for (let row = 0; row < ROWS; row++) {
      const rectRow: Phaser.GameObjects.Rectangle[] = [];
      for (let col = 0; col < COLS; col++) {
        const rect = this.scene.add.rectangle(
          boardX + col * cellSize + cellSize / 2,
          boardY + row * cellSize + cellSize / 2,
          cellDrawSize,
          cellDrawSize,
          EMPTY_CELL_COLOR,
        );
        rect.setVisible(false);
        this.track(rect);
        rectRow.push(rect);
      }
      this.cellRects.push(rectRow);
    }
  }

  /** Рисует линии сетки по границам клеток игрового поля. */
  private drawGrid(layout: Layout): void {
    const {
      boardX,
      boardY,
      boardWidth: width,
      boardHeight: height,
      cellSize,
    } = layout;
    const grid = this.scene.add.graphics();
    grid.lineStyle(GRID_LINE_WIDTH, GRID_LINE_COLOR, GRID_LINE_ALPHA);

    for (let col = 1; col < COLS; col++) {
      const x = boardX + col * cellSize;
      grid.lineBetween(x, boardY, x, boardY + height);
    }

    for (let row = 1; row < ROWS; row++) {
      const y = boardY + row * cellSize;
      grid.lineBetween(boardX, y, boardX + width, y);
    }

    this.track(grid);
  }

  /** Синхронизирует клетки с состоянием доски и падающей фигуры. */
  draw(board: Board, piece: ActivePiece | null): void {
    // Уже зафиксированные на доске фигуры.
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < COLS; col++) {
        const rect = this.cellRects[row][col];
        const color = board.getCell(row, col);
        if (color !== 0) {
          rect.setFillStyle(color, 1);
          rect.setVisible(true);
        } else {
          rect.setVisible(false);
        }
      }
    }

    // Падающая фигура поверх сетки.
    if (piece) {
      const { shape, x, y, color } = piece;
      for (let r = 0; r < shape.length; r++) {
        for (let c = 0; c < shape[r].length; c++) {
          if (shape[r][c] === 0) continue;
          const row = y + r;
          const col = x + c;
          if (row < 0 || row >= ROWS || col < 0 || col >= COLS) continue;
          this.cellRects[row][col].setFillStyle(color, 1);
          this.cellRects[row][col].setVisible(true);
        }
      }
    }
  }
}
