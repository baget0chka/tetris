import { COLS, ROWS } from "./constants";

// --- Параметры адаптивного макета ------------------------------------

/** Отступ от краёв экрана, px. */
export const SCREEN_MARGIN = 16;

/** Минимальный размер клетки, чтобы поле оставалось читаемым. */
const MIN_CELL_SIZE = 8;

/** Экран, меньшая сторона которого меньше этого значения, считается телефоном. */
const PHONE_MAX_SIZE = 600;

/** Минимальная ширина боковой колонки интерфейса, px. */
const MIN_SIDE_PANEL_WIDTH = 180;
/** Во сколько раз ширина боковой колонки превышает размер заголовка. */
const SIDE_PANEL_TEXT_FACTOR = 4;

/** Меньшая сторона экрана (px), которой соответствует масштаб интерфейса 1. */
const UI_SCALE_REFERENCE = 640;
/** Шрифты не уменьшаем (телефон перестраивает вёрстку, а не сжимает текст). */
const UI_SCALE_MIN = 1;
const UI_SCALE_MAX = 2;

/** Межстрочный интервал при оценке высоты строк заголовка. */
const LINE_HEIGHT = 1.35;
/** Вертикальные отступы подсказки (совпадают с padding в UiRenderer). */
const HINT_PADDING_Y = 10;
/** Число строк в тексте подсказки по управлению (см. HINT_TEXT в UiRenderer). */
const HINT_LINE_COUNT = 6;
/** Дополнительный зазор между полем и панелями интерфейса. */
const UI_GAP = 8;

/** Базовые размеры шрифтов интерфейса при масштабе 1. */
export const UI_FONT_SIZE = {
  title: 34,
  score: 22,
  phase: 22,
  hint: 16,
  gameOverTitle: 28,
  gameOverScore: 22,
  gameOverHint: 16,
  pauseTitle: 32,
  pauseHint: 16,
  phase2Title: 32,
  phase2Body: 18,
  phase2Hint: 16,
} as const;

/**
 * Готовый макет экрана: положение поля и всех элементов интерфейса.
 * Координаты заданы в пикселях сцены (совпадают с CSS-пикселями окна).
 */
export interface Layout {
  width: number;
  height: number;
  /** true — телефон/узкий экран: интерфейс сверху и снизу (вертикальная вёрстка). */
  compact: boolean;
  /** Масштаб шрифтов интерфейса. */
  uiScale: number;

  /** Игровое поле. */
  cellSize: number;
  boardX: number;
  boardY: number;
  boardWidth: number;
  boardHeight: number;

  /** Заголовок и счёт: центр по X, координаты строк по Y (origin сверху). */
  headerCenterX: number;
  titleY: number;
  scoreY: number;
  phaseY: number;

  /** Подсказка по управлению: центр по X, низ по Y (origin снизу). */
  hintCenterX: number;
  hintBottom: number;
  hintFontSize: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Считает макет под текущий размер экрана.
 *
 * На широких экранах и планшетах интерфейс уходит в левую колонку, как и раньше.
 * На телефонах и узких экранах вёрстка перестраивается вертикально: заголовок
 * и счёт сверху, поле в центре, подсказка по управлению снизу.
 *
 * Размер клетки поля вычисляется из свободного места (а не масштабированием
 * готовой картинки), поэтому на любом экране поле занимает максимум места.
 */
export function computeLayout(width: number, height: number): Layout {
  const uiScale = clamp(
    Math.min(width, height) / UI_SCALE_REFERENCE,
    UI_SCALE_MIN,
    UI_SCALE_MAX,
  );
  const hintFontSize = UI_FONT_SIZE.hint * uiScale;

  // Высоты строк заголовка при текущем масштабе.
  const titleLine = UI_FONT_SIZE.title * uiScale * LINE_HEIGHT;
  const scoreLine = UI_FONT_SIZE.score * uiScale * LINE_HEIGHT;
  const phaseLine = UI_FONT_SIZE.phase * uiScale * LINE_HEIGHT;
  const headerBlockHeight = titleLine + scoreLine + phaseLine;

  const hintHeight =
    HINT_LINE_COUNT * hintFontSize * LINE_HEIGHT + HINT_PADDING_Y * 2;

  // Вариант с боковой колонкой: поле занимает всю высоту, интерфейс слева.
  const sideCellSize = Math.max(1, Math.floor(height / ROWS));
  const sideBoardWidth = COLS * sideCellSize;
  const sideSpace = (width - sideBoardWidth) / 2;
  const requiredSideWidth = Math.max(
    MIN_SIDE_PANEL_WIDTH,
    UI_FONT_SIZE.title * uiScale * SIDE_PANEL_TEXT_FACTOR,
  );

  // Телефон или не хватает места под боковую колонку — вертикальная вёрстка.
  const compact =
    Math.min(width, height) < PHONE_MAX_SIZE || sideSpace < requiredSideWidth;

  if (!compact) {
    const boardWidth = sideBoardWidth;
    const boardHeight = ROWS * sideCellSize;
    const boardX = Math.round((width - boardWidth) / 2);
    const boardY = Math.round((height - boardHeight) / 2);

    return {
      width,
      height,
      compact: false,
      uiScale,
      cellSize: sideCellSize,
      boardX,
      boardY,
      boardWidth,
      boardHeight,
      headerCenterX: Math.round(boardX / 2),
      titleY: SCREEN_MARGIN,
      scoreY: SCREEN_MARGIN + titleLine,
      phaseY: SCREEN_MARGIN + titleLine + scoreLine,
      hintCenterX: Math.round(boardX / 2),
      hintBottom: height - SCREEN_MARGIN,
      hintFontSize,
    };
  }

  // Вертикальная вёрстка: заголовок сверху, подсказка снизу, поле между ними.
  const headerHeight = headerBlockHeight + SCREEN_MARGIN + UI_GAP;
  const footerHeight = hintHeight + SCREEN_MARGIN + UI_GAP;
  const availableWidth = width - SCREEN_MARGIN * 2;
  const availableHeight = height - headerHeight - footerHeight;

  const cellSize = Math.max(
    MIN_CELL_SIZE,
    Math.floor(Math.min(availableWidth / COLS, availableHeight / ROWS)),
  );
  const boardWidth = COLS * cellSize;
  const boardHeight = ROWS * cellSize;
  const boardX = Math.round((width - boardWidth) / 2);
  const boardY = Math.round(
    headerHeight + Math.max(0, availableHeight - boardHeight) / 2,
  );

  const headerCenterX = Math.round(width / 2);

  return {
    width,
    height,
    compact: true,
    uiScale,
    cellSize,
    boardX,
    boardY,
    boardWidth,
    boardHeight,
    headerCenterX,
    titleY: SCREEN_MARGIN,
    scoreY: SCREEN_MARGIN + titleLine,
    phaseY: SCREEN_MARGIN + titleLine + scoreLine,
    hintCenterX: headerCenterX,
    hintBottom: height - SCREEN_MARGIN,
    hintFontSize,
  };
}
