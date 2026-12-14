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

// --- Сенсорное управление --------------------------------------------

/** Число кнопок движения на панели (совпадает со списком в TouchController). */
const CONTROL_COUNT = 5;
/** Зазор между кнопками движения, px. */
const CONTROL_GAP = 12;
/** Пределы размера кнопки движения, px. */
const CONTROL_BUTTON_MIN = 44;
const CONTROL_BUTTON_MAX = 72;
/** Размер кнопки в правом верхнем углу (пауза/ресет), px. */
const CORNER_BUTTON_SIZE = 48;
/** Зазор между кнопками в правом верхнем углу, px. */
const CORNER_BUTTON_GAP = 12;

/** Базовые размеры шрифтов интерфейса при масштабе 1. */
export const UI_FONT_SIZE = {
  title: 34,
  score: 22,
  phase: 22,
  hint: 16,
  touchButton: 26,
  gameOverTitle: 28,
  gameOverScore: 22,
  gameOverHint: 16,
  pauseTitle: 32,
  pauseHint: 16,
  phaseDialogTitle: 32,
  phaseDialogBody: 18,
  phaseDialogHint: 16,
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

  /** true — на телефоне с сенсорным экраном показываем кнопки управления. */
  showControls: boolean;
  /** Панель кнопок движения (внизу экрана). */
  controlsCenterX: number;
  controlsCenterY: number;
  controlsButtonSize: number;
  controlsGap: number;
  /** Кнопка паузы (правый верхний угол). */
  showPauseButton: boolean;
  pauseButtonX: number;
  pauseButtonY: number;
  pauseButtonSize: number;
  /** Кнопка ресета (левее кнопки паузы). */
  showResetButton: boolean;
  resetButtonX: number;
  resetButtonY: number;
  resetButtonSize: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Считает макет под текущий размер экрана.
 *
 * На широких экранах и планшетах интерфейс уходит в левую колонку, как и раньше.
 * На телефонах и узких экранах вёрстка перестраивается вертикально: заголовок
 * и счёт сверху, поле в центре, снизу — подсказка или кнопки управления.
 *
 * Размер клетки поля вычисляется из свободного места (а не масштабированием
 * готовой картинки), поэтому на любом экране поле занимает максимум места.
 *
 * @param hasTouch есть ли на устройстве сенсорный ввод: тогда на телефоне
 * подсказку по клавиатуре заменяют экранные кнопки, а сверху появляются
 * кнопки паузы и ресета.
 */
export function computeLayout(
  width: number,
  height: number,
  hasTouch = false,
): Layout {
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

  const headerCenterX = Math.round(width / 2);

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
      showControls: false,
      controlsCenterX: headerCenterX,
      controlsCenterY: height - SCREEN_MARGIN,
      controlsButtonSize: 0,
      controlsGap: CONTROL_GAP,
      showPauseButton: false,
      pauseButtonX: 0,
      pauseButtonY: 0,
      pauseButtonSize: 0,
      showResetButton: false,
      resetButtonX: 0,
      resetButtonY: 0,
      resetButtonSize: 0,
    };
  }

  // На телефоне с сенсорным вводом вместо подсказки — кнопки движения.
  const showControls = hasTouch;
  const buttonSize = clamp(
    (width - SCREEN_MARGIN * 2 - CONTROL_GAP * (CONTROL_COUNT - 1)) /
      CONTROL_COUNT,
    CONTROL_BUTTON_MIN,
    CONTROL_BUTTON_MAX,
  );

  const footerHeight = showControls
    ? buttonSize + SCREEN_MARGIN + UI_GAP
    : hintHeight + SCREEN_MARGIN + UI_GAP;
  const headerHeight = headerBlockHeight + SCREEN_MARGIN + UI_GAP;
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

  const pauseButtonX = width - SCREEN_MARGIN - CORNER_BUTTON_SIZE / 2;
  const resetButtonX = pauseButtonX - CORNER_BUTTON_SIZE - CORNER_BUTTON_GAP;
  const cornerButtonY = SCREEN_MARGIN + CORNER_BUTTON_SIZE / 2;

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
    showControls,
    controlsCenterX: headerCenterX,
    controlsCenterY: Math.round(height - SCREEN_MARGIN - buttonSize / 2),
    controlsButtonSize: Math.round(buttonSize),
    controlsGap: CONTROL_GAP,
    showPauseButton: hasTouch,
    pauseButtonSize: CORNER_BUTTON_SIZE,
    pauseButtonX: Math.round(pauseButtonX),
    pauseButtonY: Math.round(cornerButtonY),
    showResetButton: hasTouch,
    resetButtonSize: CORNER_BUTTON_SIZE,
    resetButtonX: Math.round(resetButtonX),
    resetButtonY: Math.round(cornerButtonY),
  };
}
