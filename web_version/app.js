'use strict';

// 카테고리 값 → 화면 라벨
const CATEGORY_LABELS = {
  work: '업무',
  personal: '개인',
  study: '공부',
};

// 중요도 값 → 화면 라벨, 정렬 순위 (작을수록 위)
const IMPORTANCE_LABELS = { high: '상', medium: '중', low: '하' };
const IMPORTANCE_RANK = { high: 0, medium: 1, low: 2 };
const DEFAULT_IMPORTANCE = 'medium';

// 필터 탭 값 → 화면 라벨 (순서대로 표시)
const FILTER_LABELS = { all: '전체', ...CATEGORY_LABELS };

// 자동 분류용 키워드 (내용에 포함되면 해당 카테고리 점수 +1)
const CATEGORY_KEYWORDS = {
  work: [
    '회의', '미팅', '보고서', '보고', '메일', '이메일', '업무', '출근', '퇴근', '야근',
    '프로젝트', '기획', '발표', '결재', '거래처', '고객', '클라이언트', '팀장', '회사',
    '계약', '견적', 'ppt', '엑셀', '출장', '마감',
  ],
  personal: [
    '장보기', '마트', '운동', '헬스', '산책', '병원', '치과', '약국', '청소', '빨래',
    '설거지', '요리', '약속', '생일', '가족', '친구', '부모님', '쇼핑', '은행', '택배',
    '공과금', '여행', '영화', '예약', '미용실',
  ],
  study: [
    '공부', '강의', '인강', '수업', '과제', '숙제', '시험', '복습', '예습', '독서',
    '책 읽기', '단어', '영어', '토익', '자격증', '문제집', '코딩', '알고리즘', '논문',
    '스터디', '레포트', '리포트', '중간고사', '기말고사',
  ],
};

const MAX_LENGTH = 100;
const STORAGE_KEY = 'todo-app:v1:todos';
const FILTER_KEY = 'todo-app:v1:filter';
const VIEW_KEY = 'todo-app:v1:view';
const ROUTINES_KEY = 'todo-app:v1:routines';
// 직접 고른 화면 ('mobile' | 'web', 없으면 화면 크기로 자동), index.html의 자동 전환 스크립트와 같은 키
const LAYOUT_KEY = 'todo-app:v1:layout';
const WIDE_SCREEN_QUERY = '(min-width: 1024px)';
const ROUTINE_NAME_MAX = 30;
const ROUTINE_ITEM_MAX = 30;
const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];
const CALENDAR_CHIP_LIMIT = 3;

// 앱 상태: 할 일 목록
let todos = [];
// 화면 상태: 편집 중인 항목 id (저장하지 않음)
let editingId = null;
// 화면 상태: 선택된 필터 (localStorage에 따로 저장)
let currentFilter = 'all';
// 화면 상태: 사용자가 카테고리를 직접 골랐는지 (골랐으면 자동 분류 중지)
let categoryTouched = false;
// 화면 상태: 보기 방식 ('list' | 'calendar', localStorage에 따로 저장)
let viewMode = 'list';
// 화면 상태: 캘린더에서 선택한 날짜 ("YYYY-MM-DD")와 보고 있는 달 (그 달 1일)
let selectedDate = '';
let calendarMonth = null;
// 화면 상태: 여러 날짜 선택 모드 여부와 고른 날짜들 (저장하지 않음, selectedDate는 커서로 씀)
let multiSelect = false;
let selectedDates = [];
// 일과 묶음 목록 (localStorage에 따로 저장): [{ id, name, items: [{ text, time, category }] }]
let routines = [];
// 화면 상태: 넣기에 쓸 묶음 id, 편집 중인 묶음 초안 ({ id(새 묶음이면 null), name, items, error } 또는 null)
let routineSelectedId = '';
let routineDraft = null;

const todayEl = document.getElementById('today');
const formEl = document.getElementById('todo-form');
const inputEl = document.getElementById('todo-input');
const categoryEl = document.getElementById('todo-category');
const dueEl = document.getElementById('todo-due');
const timeEl = document.getElementById('todo-time');
const routinesEl = document.getElementById('routines');
const layoutLinkEl = document.getElementById('layout-link');
const importanceEl = document.getElementById('todo-importance');
const listEl = document.getElementById('todo-list');
const progressEl = document.getElementById('progress');
const filtersEl = document.getElementById('filters');
const autoHintEl = document.getElementById('auto-category-hint');
const clearCompletedEl = document.getElementById('clear-completed');
const exportButtonEl = document.getElementById('export-button');
const importButtonEl = document.getElementById('import-button');
const importFileEl = document.getElementById('import-file');
const dataStatusEl = document.getElementById('data-status');
const calendarEl = document.getElementById('calendar');
const viewButtonEls = document.querySelectorAll('[data-view]');

const EXPORT_APP_NAME = 'todo-app';
const EXPORT_VERSION = 1;
const MAX_IMPORT_BYTES = 1024 * 1024;

/* ---------- 유틸 ---------- */

// 고유 id 생성
function createId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// 날짜를 "2026년 12월 15일 화요일" 형식으로 변환
function formatDate(date) {
  return date.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
}

// 마감일 값 정리: 올바른 "YYYY-MM-DD"면 그대로, 아니면 null
function normalizeDueDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const valid = date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
  return valid ? value : null;
}

// 시간 값 정리: 올바른 "HH:MM"(00:00~23:59)이면 그대로, 아니면 null
function normalizeDueTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
}

// 오늘부터 마감일까지 남은 날 수 (지났으면 음수)
function daysUntil(dueDate) {
  const [y, m, d] = dueDate.split('-').map(Number);
  const due = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due - today) / 86400000);
}

// 중요도 값 정리: 올바른 값이 아니면 'medium'
function normalizeImportance(value) {
  return IMPORTANCE_LABELS[value] ? value : DEFAULT_IMPORTANCE;
}

// 마감일 배지 정보: 문구("N일 지남"/"오늘"/"D-N"), 상태(색), 화면 낭독용 문구
function describeDueDate(dueDate, completed, dueTime) {
  const [y, m, d] = dueDate.split('-').map(Number);
  const time = normalizeDueTime(dueTime);
  const days = daysUntil(dueDate);

  let label;
  if (days < 0) label = -days + '일 지남';
  else if (days === 0) label = '오늘';
  else label = 'D-' + days;

  let state;
  if (completed) state = 'done';
  else if (days < 0) state = 'overdue';
  else if (days === 0) state = 'today';
  else state = 'upcoming';

  return {
    text: time ? label + ' ' + time : label,
    state: state,
    full: '마감일 ' + formatDate(new Date(y, m - 1, d)) + (time ? ' ' + time : '') + ', ' + label,
  };
}

// 입력 텍스트 정리: 앞뒤 공백 제거 + 최대 길이 제한
function normalizeText(text) {
  return String(text).trim().slice(0, MAX_LENGTH);
}

// 요소 만들기 (텍스트는 항상 textContent로 넣음)
function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/* ---------- 저장소 ---------- */

// localStorage 읽기 (접근이 막히면 경고 후 null)
function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    console.warn('localStorage에 접근할 수 없습니다.', error);
    return null;
  }
}

// localStorage 쓰기 (실패해도 앱은 계속 동작)
function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn('localStorage에 저장하지 못했습니다.', error);
  }
}

// localStorage 지우기 (실패해도 앱은 계속 동작)
function removeStorage(key) {
  try {
    localStorage.removeItem(key);
  } catch (error) {
    console.warn('localStorage에서 지우지 못했습니다.', error);
  }
}

// 할 일 목록 불러오기 (없거나 잘못된 값이면 빈 배열)
function loadTodos() {
  const raw = readStorage(STORAGE_KEY);
  if (raw === null) {
    console.warn('저장된 할 일이 없어 빈 목록으로 시작합니다.');
    return [];
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    console.warn('저장된 데이터를 읽을 수 없어 빈 목록으로 시작합니다.', error);
    return [];
  }

  if (!Array.isArray(parsed)) {
    console.warn('저장된 데이터가 배열이 아니어서 빈 목록으로 시작합니다.');
    return [];
  }

  // 객체가 아닌 항목은 화면 오류를 막기 위해 걸러내고,
  // 이전 버전 데이터에 없는 중요도·마감일은 기본값으로 채움 (잘못된 값도 바로잡음)
  return parsed
    .filter((item) => item !== null && typeof item === 'object')
    .map((item) => {
      const dueDate = normalizeDueDate(item.dueDate);
      return {
        ...item,
        importance: normalizeImportance(item.importance),
        dueDate: dueDate,
        // 이전 버전 데이터에는 시간이 없음, 마감일이 없으면 시간도 없음
        dueTime: dueDate ? normalizeDueTime(item.dueTime) : null,
      };
    });
}

// todos 배열 전체 저장
function saveTodos() {
  writeStorage(STORAGE_KEY, JSON.stringify(todos));
}

// 저장된 필터 불러오기 (없거나 잘못된 값이면 'all')
function loadFilter() {
  const saved = readStorage(FILTER_KEY);
  return FILTER_LABELS[saved] ? saved : 'all';
}

// 선택된 필터 저장
function saveFilter() {
  writeStorage(FILTER_KEY, currentFilter);
}

// 저장된 보기 방식 불러오기 (없거나 잘못된 값이면 'list')
function loadView() {
  return readStorage(VIEW_KEY) === 'calendar' ? 'calendar' : 'list';
}

// 보기 방식 저장
function saveView() {
  writeStorage(VIEW_KEY, viewMode);
}

// 일과 묶음 항목 하나 정리 (내용이 비면 null)
function sanitizeRoutineItem(item) {
  if (item === null || typeof item !== 'object' || typeof item.text !== 'string') return null;
  const text = normalizeText(item.text);
  if (text === '') return null;
  return {
    text: text,
    time: normalizeDueTime(item.time),
    category: CATEGORY_LABELS[item.category] ? item.category : 'personal',
  };
}

// 묶음 항목 정렬: 시간 있는 항목이 먼저, 이른 시간 순 (원래 순서 유지)
function sortRoutineItems(items) {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      if (a.item.time && !b.item.time) return -1;
      if (!a.item.time && b.item.time) return 1;
      if (a.item.time !== b.item.time) return a.item.time < b.item.time ? -1 : 1;
      return a.index - b.index;
    })
    .map((entry) => entry.item);
}

// 일과 묶음 불러오기 (없거나 잘못되면 빈 배열, 잘못된 묶음·항목은 버림)
function loadRoutines() {
  const raw = readStorage(ROUTINES_KEY);
  if (raw === null) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    console.warn('저장된 일과 묶음을 읽을 수 없어 비웁니다.', error);
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const usedIds = new Set();
  return parsed
    .map((routine) => {
      if (routine === null || typeof routine !== 'object' || typeof routine.name !== 'string') return null;
      const name = routine.name.trim().slice(0, ROUTINE_NAME_MAX);
      const items = Array.isArray(routine.items)
        ? sortRoutineItems(routine.items.map(sanitizeRoutineItem).filter(Boolean)).slice(0, ROUTINE_ITEM_MAX)
        : [];
      if (name === '' || items.length === 0) return null;
      let id = typeof routine.id === 'string' ? routine.id : '';
      if (id === '' || usedIds.has(id)) id = createId();
      usedIds.add(id);
      return { id, name, items };
    })
    .filter(Boolean);
}

// 일과 묶음 전체 저장
function saveRoutines() {
  writeStorage(ROUTINES_KEY, JSON.stringify(routines));
}

// 상태 변경 후 공통 처리: 저장 → 다시 그리기
function commit() {
  saveTodos();
  render();
}

/* ---------- 상태 변경 ---------- */

// 새 할 일 객체 만들기 (내용은 이미 다듬어진 값)
function createTodo(text, category, importance, dueDate, dueTime) {
  const due = normalizeDueDate(dueDate);
  return {
    id: createId(),
    text,
    category: CATEGORY_LABELS[category] ? category : 'work',
    completed: false,
    createdAt: new Date().toISOString(),
    completedAt: null,
    importance: normalizeImportance(importance),
    dueDate: due,
    dueTime: due ? normalizeDueTime(dueTime) : null,
  };
}

// 할 일 추가 (빈 내용이면 무시, 중요도 기본 '중', 마감일·시간은 선택)
function addTodo(text, category, importance, dueDate, dueTime) {
  const trimmed = normalizeText(text);
  if (trimmed === '') return false;

  todos.push(createTodo(trimmed, category, importance, dueDate, dueTime));
  commit();
  return true;
}

// 여러 날짜에 같은 할 일 추가 (날짜마다 하나씩, 저장·그리기는 한 번), 추가한 개수 반환
function addTodoForDates(text, category, importance, dates, dueTime) {
  const trimmed = normalizeText(text);
  const valid = dates.filter((date) => normalizeDueDate(date));
  if (trimmed === '' || valid.length === 0) return 0;

  valid.forEach((date) => {
    todos.push(createTodo(trimmed, category, importance, date, dueTime));
  });
  commit();
  return valid.length;
}

// 완료 상태 뒤집기 (완료 시각 기록/해제)
function toggleTodo(id) {
  const todo = findTodo(id);
  if (!todo) return;

  todo.completed = !todo.completed;
  todo.completedAt = todo.completed ? new Date().toISOString() : null;
  commit();
}

// 내용·카테고리·중요도·마감일·시간 수정 (빈 내용이면 저장하지 않음)
function updateTodo(id, changes) {
  const todo = findTodo(id);
  if (!todo) return false;

  if ('text' in changes) {
    const trimmed = normalizeText(changes.text);
    if (trimmed === '') return false;
    todo.text = trimmed;
  }
  if ('category' in changes && CATEGORY_LABELS[changes.category]) {
    todo.category = changes.category;
  }
  if ('importance' in changes) {
    todo.importance = normalizeImportance(changes.importance);
  }
  if ('dueDate' in changes) {
    todo.dueDate = normalizeDueDate(changes.dueDate);
  }
  if ('dueTime' in changes) {
    todo.dueTime = normalizeDueTime(changes.dueTime);
  }
  // 마감일이 없으면 시간도 지움
  if (!todo.dueDate) todo.dueTime = null;
  commit();
  return true;
}

// 할 일 삭제
function deleteTodo(id) {
  todos = todos.filter((todo) => String(todo.id) !== id);
  commit();
}

// 완료 항목 전체 삭제
function clearCompleted() {
  todos = todos.filter((todo) => !todo.completed);
  commit();
}

// 필터 변경: 상태 변경 → 저장 → 다시 그리기
function setFilter(filter) {
  if (!FILTER_LABELS[filter]) return;
  currentFilter = filter;
  editingId = null;
  saveFilter();
  applyAutoCategory();
  render();
}

// 가져온 목록으로 전체 교체
function replaceTodos(nextTodos) {
  todos = nextTodos;
  commit();
}

/* ---------- 내보내기·가져오기 ---------- */

// 날짜를 로컬 기준 "2026-12-15" 형식으로 변환
function toYmd(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
}

// 내보내기·가져오기 결과 안내
function showDataStatus(message, isError) {
  dataStatusEl.textContent = message;
  dataStatusEl.classList.toggle('error', Boolean(isError));
}

// 현재 목록을 JSON 파일로 내려받기
function exportTodos() {
  const data = {
    app: EXPORT_APP_NAME,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    todos: todos,
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const link = createEl('a');
  link.href = url;
  link.download = 'todos-' + toYmd(new Date()) + '.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 다운로드가 시작된 뒤 임시 URL 해제
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  showDataStatus('할 일 ' + todos.length + '개를 내보냈습니다.');
}

// 날짜 문자열이 올바르면 ISO 형식으로, 아니면 null
function toIsoOrNull(value) {
  const time = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

// 가져온 항목 하나를 데이터 모델에 맞게 정리 (쓸 수 없으면 null)
function sanitizeTodo(item, usedIds) {
  if (item === null || typeof item !== 'object' || typeof item.text !== 'string') return null;
  const text = normalizeText(item.text);
  if (text === '') return null;

  // id가 없거나 겹치면 새로 만듦
  let id = typeof item.id === 'string' || typeof item.id === 'number' ? String(item.id) : '';
  if (id === '' || usedIds.has(id)) id = createId();
  usedIds.add(id);

  const completed = item.completed === true;
  const now = new Date().toISOString();
  const dueDate = normalizeDueDate(item.dueDate);
  return {
    id: id,
    text: text,
    category: CATEGORY_LABELS[item.category] ? item.category : 'work',
    completed: completed,
    createdAt: toIsoOrNull(item.createdAt) || now,
    completedAt: completed ? toIsoOrNull(item.completedAt) || now : null,
    importance: normalizeImportance(item.importance),
    dueDate: dueDate,
    dueTime: dueDate ? normalizeDueTime(item.dueTime) : null,
  };
}

// 파일 내용(JSON 문자열)을 할 일 배열로 변환 (형식이 틀리면 오류)
function parseImport(json) {
  let data;
  try {
    data = JSON.parse(json);
  } catch (error) {
    throw new Error('JSON 형식이 아닙니다.');
  }

  // 내보낸 파일 형식 또는 할 일 배열 그대로 둘 다 허용
  const list = Array.isArray(data) ? data : data && Array.isArray(data.todos) ? data.todos : null;
  if (!list) throw new Error('할 일 목록을 찾을 수 없습니다.');

  const usedIds = new Set();
  const imported = list.map((item) => sanitizeTodo(item, usedIds)).filter(Boolean);
  if (list.length > 0 && imported.length === 0) {
    throw new Error('사용할 수 있는 할 일이 없습니다.');
  }
  return { todos: imported, skipped: list.length - imported.length };
}

// 선택한 파일을 읽어 목록 교체 (확인 후)
function importFile(file) {
  if (file.size > MAX_IMPORT_BYTES) {
    showDataStatus('파일이 너무 큽니다. (최대 1MB)', true);
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    let result;
    try {
      result = parseImport(String(reader.result));
    } catch (error) {
      showDataStatus('가져오기 실패: ' + error.message, true);
      return;
    }

    const message =
      '가져온 할 일 ' + result.todos.length + '개로 현재 목록 ' + todos.length +
      '개를 바꿉니다. 현재 목록은 지워집니다. 계속할까요?';
    if (todos.length > 0 && !confirm(message)) {
      showDataStatus('가져오기를 취소했습니다.');
      return;
    }

    editingId = null;
    replaceTodos(result.todos);
    showDataStatus(
      '할 일 ' + result.todos.length + '개를 가져왔습니다.' +
        (result.skipped > 0 ? ' (잘못된 항목 ' + result.skipped + '개 제외)' : '')
    );
  };
  reader.onerror = () => {
    showDataStatus('가져오기 실패: 파일을 읽을 수 없습니다.', true);
  };
  reader.readAsText(file);
}

/* ---------- 조회 ---------- */

// id로 할 일 찾기
function findTodo(id) {
  return todos.find((todo) => String(todo.id) === id);
}

// 할 일이 필터에 해당하는지
function matchesFilter(todo, filter) {
  return filter === 'all' || todo.category === filter;
}

// 진행률 계산 (category가 없으면 전체 기준)
function getProgress(category) {
  const list = category ? todos.filter((todo) => todo.category === category) : todos;
  const total = list.length;
  const done = list.filter((todo) => todo.completed).length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return { done: done, total: total, percent: percent };
}

// 탭에 표시할 남은(미완료) 개수
function countRemaining(filter) {
  return todos.filter((todo) => !todo.completed && matchesFilter(todo, filter)).length;
}

// 날짜 문자열(ISO)을 정렬용 숫자로 변환 (없거나 잘못되면 0)
function timeOf(value) {
  return Date.parse(value) || 0;
}

// 마감 임박 순 정렬 (원본은 그대로 두고 복사본을 돌려줌)
// 미완료: 마감일 있는 항목(빠른 날짜 → 시간 → 중요도 → 생성 순) → 마감일 없는 항목(중요도 → 생성 순)
// 완료: completedAt 최근 순
function sortTodos(list) {
  return list.slice().sort((a, b) => {
    if (Boolean(a.completed) !== Boolean(b.completed)) return a.completed ? 1 : -1;

    if (a.completed) {
      return timeOf(b.completedAt) - timeOf(a.completedAt) || timeOf(a.createdAt) - timeOf(b.createdAt);
    }

    const dueA = normalizeDueDate(a.dueDate);
    const dueB = normalizeDueDate(b.dueDate);
    if (dueA && !dueB) return -1;
    if (!dueA && dueB) return 1;
    // "YYYY-MM-DD"는 글자 순서가 곧 날짜 순서
    if (dueA !== dueB) return dueA < dueB ? -1 : 1;

    // 같은 날이면 시간 있는 항목이 먼저, 이른 시간 순 ("HH:MM"도 글자 순서가 곧 시간 순서)
    const timeA = dueA ? normalizeDueTime(a.dueTime) : null;
    const timeB = dueB ? normalizeDueTime(b.dueTime) : null;
    if (timeA && !timeB) return -1;
    if (!timeA && timeB) return 1;
    if (timeA !== timeB) return timeA < timeB ? -1 : 1;

    const rankDiff =
      IMPORTANCE_RANK[normalizeImportance(a.importance)] -
      IMPORTANCE_RANK[normalizeImportance(b.importance)];
    if (rankDiff !== 0) return rankDiff;

    return timeOf(a.createdAt) - timeOf(b.createdAt);
  });
}

// 현재 필터(와 캘린더 날짜)에 맞는 항목을 정렬해서 반환
// 캘린더 보기에서는 선택한 날짜(여러 날짜 선택 모드면 고른 날짜들 중 하나)가 마감일인 항목만
function visibleTodos() {
  return sortTodos(
    todos.filter(
      (todo) =>
        matchesFilter(todo, currentFilter) &&
        (viewMode !== 'calendar' || isDateSelected(normalizeDueDate(todo.dueDate)))
    )
  );
}

/* ---------- 그리기 ---------- */

// 항목 버튼 만들기
function createButton(action, label, ariaLabel) {
  const button = createEl('button', 'item-button item-button-' + action, label);
  button.type = 'button';
  button.dataset.action = action;
  button.setAttribute('aria-label', ariaLabel);
  return button;
}

// 일반 모드 항목 그리기
function renderViewItem(li, todo) {
  const checkbox = createEl('input', 'todo-check');
  checkbox.type = 'checkbox';
  checkbox.dataset.action = 'toggle';
  checkbox.checked = Boolean(todo.completed);
  checkbox.setAttribute('aria-label', todo.text + ' 완료');

  // 내용 아래 줄: 카테고리 · 중요도 · 마감일 배지
  const importance = normalizeImportance(todo.importance);
  const importanceBadge = createEl(
    'span',
    'badge importance importance-' + importance,
    IMPORTANCE_LABELS[importance]
  );
  importanceBadge.title = '중요도 ' + IMPORTANCE_LABELS[importance];
  importanceBadge.setAttribute('aria-label', '중요도 ' + IMPORTANCE_LABELS[importance]);

  const meta = createEl('div', 'todo-meta');
  meta.append(
    createEl('span', 'category category-' + todo.category, CATEGORY_LABELS[todo.category] || ''),
    importanceBadge
  );

  const dueDate = normalizeDueDate(todo.dueDate);
  if (dueDate) {
    const due = describeDueDate(dueDate, todo.completed, todo.dueTime);
    const dueBadge = createEl('span', 'badge due-badge due-' + due.state, due.text);
    dueBadge.title = due.full;
    dueBadge.setAttribute('aria-label', due.full);
    meta.appendChild(dueBadge);
  }

  const main = createEl('div', 'todo-main');
  main.append(createEl('span', 'todo-text', todo.text), meta);

  li.append(
    checkbox,
    main,
    createButton('edit', '수정', todo.text + ' 수정'),
    createButton('delete', '삭제', todo.text + ' 삭제')
  );
}

// 편집 모드 항목 그리기
function renderEditItem(li, todo) {
  li.classList.add('editing');

  const input = createEl('input', 'edit-text');
  input.type = 'text';
  input.maxLength = MAX_LENGTH;
  input.value = todo.text;
  input.setAttribute('aria-label', '할 일 내용 수정');

  const select = categoryEl.cloneNode(true);
  select.removeAttribute('id');
  select.className = 'edit-category';
  select.value = CATEGORY_LABELS[todo.category] ? todo.category : 'work';
  select.setAttribute('aria-label', '카테고리 수정');

  const importance = importanceEl.cloneNode(true);
  importance.removeAttribute('id');
  importance.className = 'edit-importance';
  importance.value = normalizeImportance(todo.importance);
  importance.setAttribute('aria-label', '중요도 수정');

  const due = createEl('input', 'edit-due');
  due.type = 'date';
  due.value = normalizeDueDate(todo.dueDate) || '';
  due.setAttribute('aria-label', '마감일 수정');

  const time = createEl('input', 'edit-time');
  time.type = 'time';
  time.value = normalizeDueTime(todo.dueTime) || '';
  time.setAttribute('aria-label', '시간 수정 (마감일이 있을 때만 저장)');

  li.append(
    input,
    select,
    importance,
    due,
    time,
    createButton('save', '저장', '수정 내용 저장'),
    createButton('cancel', '취소', '수정 취소')
  );
}

// 프로그레스 바 만들기
function createProgressBar(percent, label, extraClass) {
  const bar = createEl('div', 'progress-bar' + (extraClass ? ' ' + extraClass : ''));
  bar.setAttribute('role', 'progressbar');
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', '100');
  bar.setAttribute('aria-valuenow', String(percent));
  bar.setAttribute('aria-label', label);

  const fill = createEl('div', 'progress-fill');
  fill.style.width = percent + '%';
  bar.appendChild(fill);
  return bar;
}

// 진행률 영역 그리기 (필터와 관계없이 전체 데이터 기준)
function renderProgress() {
  const overall = getProgress();
  const children = [
    createEl(
      'p',
      'progress-summary',
      overall.done + ' / ' + overall.total + ' 완료 (' + overall.percent + '%)'
    ),
    createProgressBar(overall.percent, '전체 진행률'),
  ];

  if (overall.total === 0) {
    children.push(createEl('p', 'progress-hint', '할 일을 추가해 보세요'));
  } else if (overall.percent === 100) {
    children.push(createEl('p', 'progress-celebrate', '🎉 모두 완료했어요! 수고했어요.'));
  }

  const categories = createEl('div', 'progress-categories');
  Object.keys(CATEGORY_LABELS).forEach((category) => {
    const progress = getProgress(category);
    const label = createEl('div', 'progress-category-label');
    label.append(
      createEl('span', '', CATEGORY_LABELS[category]),
      createEl('span', '', progress.done + ' / ' + progress.total)
    );

    const item = createEl('div', 'progress-category progress-' + category);
    item.append(
      label,
      createProgressBar(progress.percent, CATEGORY_LABELS[category] + ' 진행률', 'progress-bar-small')
    );
    categories.appendChild(item);
  });
  children.push(categories);

  progressEl.replaceChildren(...children);
}

// 필터 탭 그리기 (남은 개수 포함)
function renderFilters() {
  const tabs = Object.keys(FILTER_LABELS).map((filter) => {
    const remaining = countRemaining(filter);
    const tab = createEl('button', 'filter-tab cat-' + filter);
    tab.type = 'button';
    tab.dataset.filter = filter;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(filter === currentFilter));
    tab.setAttribute('aria-label', FILTER_LABELS[filter] + ', 남은 할 일 ' + remaining + '개');
    tab.append(FILTER_LABELS[filter], createEl('span', 'filter-count', String(remaining)));
    return tab;
  });
  filtersEl.replaceChildren(...tabs);
}

// 할 일 목록 그리기 (현재 필터 적용)
function renderList() {
  const visible = visibleTodos();

  // 결과가 비었을 때 안내 (목록 보기의 전체 탭은 진행률 영역에서 안내)
  if (visible.length === 0 && viewMode === 'calendar') {
    let message = '이 날짜에 마감인 할 일이 없어요';
    if (multiSelect) {
      message = selectedDates.length === 0
        ? '캘린더에서 날짜를 눌러 골라 주세요'
        : '고른 날짜에 마감인 할 일이 없어요';
    }
    listEl.replaceChildren(createEl('li', 'empty-message', message));
    return;
  }
  if (visible.length === 0 && currentFilter !== 'all') {
    listEl.replaceChildren(createEl('li', 'empty-message', '이 카테고리에 할 일이 없어요'));
    return;
  }

  const items = visible.map((todo) => {
    const li = createEl(
      'li',
      'todo-item cat-' + todo.category + (todo.completed ? ' completed' : '')
    );
    li.dataset.id = todo.id;
    if (String(todo.id) === editingId) {
      renderEditItem(li, todo);
    } else {
      renderViewItem(li, todo);
    }
    return li;
  });
  listEl.replaceChildren(...items);
}

// 화면 전체 다시 그리기: 진행률 → 필터 탭 → 보기 전환 → 캘린더 → 목록 → 하단 버튼
function render() {
  renderProgress();
  renderFilters();
  renderViewSwitch();
  renderCalendar();
  renderRoutines();
  renderList();
  syncTimeInput();
  clearCompletedEl.disabled = !todos.some((todo) => todo.completed);
  exportButtonEl.disabled = todos.length === 0;
}

/* ---------- 공휴일 ---------- */

// 음력 공휴일의 양력 날짜 (연도: [설날, 부처님오신날, 추석], "MM-DD")
// 이 표에 있는 연도(2020~2032)만 공휴일을 표시함
const LUNAR_HOLIDAYS = {
  2020: ['01-25', '04-30', '10-01'],
  2021: ['02-12', '05-19', '09-21'],
  2022: ['02-01', '05-08', '09-10'],
  2023: ['01-22', '05-27', '09-29'],
  2024: ['02-10', '05-15', '09-17'],
  2025: ['01-29', '05-05', '10-06'],
  2026: ['02-17', '05-24', '09-25'],
  2027: ['02-07', '05-13', '09-15'],
  2028: ['01-27', '05-02', '10-03'],
  2029: ['02-13', '05-20', '09-22'],
  2030: ['02-03', '05-09', '09-12'],
  2031: ['01-23', '05-28', '10-01'],
  2032: ['02-11', '05-16', '09-19'],
};

// 선거일·임시공휴일 (정부 지정, 새로 지정되면 여기에 추가)
const SPECIAL_HOLIDAYS = {
  '2020-04-15': '국회의원 선거일',
  '2020-08-17': '임시공휴일',
  '2022-03-09': '대통령 선거일',
  '2022-06-01': '지방선거일',
  '2023-10-02': '임시공휴일',
  '2024-04-10': '국회의원 선거일',
  '2024-10-01': '임시공휴일',
  '2025-01-27': '임시공휴일',
  '2025-06-03': '대통령 선거일',
  '2026-06-03': '지방선거일',
  '2028-04-12': '국회의원 선거일',
};

// 연도별 공휴일 계산 결과 캐시 (연도 → { "YYYY-MM-DD": [이름, ...] })
const holidayCache = {};

// 대체공휴일 대상인지와 토요일도 대체하는지 (이름, 날짜 기준으로 시행일 반영)
function substituteRule(name, ymd) {
  if (name === '어린이날') return { saturday: true };
  if (['삼일절', '광복절', '개천절', '한글날'].includes(name) && ymd >= '2021-08-04') return { saturday: true };
  if (['부처님오신날', '성탄절'].includes(name) && ymd >= '2023-05-04') return { saturday: true };
  if (['노동절', '제헌절'].includes(name)) return { saturday: true };
  return null;
}

// 한 해의 공휴일 계산 (고정 공휴일 + 음력 공휴일 + 선거일·임시공휴일 + 대체공휴일)
function getHolidays(year) {
  if (holidayCache[year]) return holidayCache[year];
  const lunar = LUNAR_HOLIDAYS[year];
  const result = {};
  if (!lunar) return (holidayCache[year] = result);

  const add = (ymd, name) => {
    (result[ymd] = result[ymd] || []).push(name);
  };

  const fixed = {
    '01-01': '신정', '03-01': '삼일절', '05-05': '어린이날', '06-06': '현충일',
    '08-15': '광복절', '10-03': '개천절', '10-09': '한글날', '12-25': '성탄절',
  };
  // 2026년부터 노동절·제헌절이 관공서 공휴일
  if (year >= 2026) {
    fixed['05-01'] = '노동절';
    fixed['07-17'] = '제헌절';
  }
  Object.keys(fixed).forEach((md) => add(year + '-' + md, fixed[md]));

  // 설날·추석은 전날·당일·다음 날 사흘 연휴
  const seollal = year + '-' + lunar[0];
  const chuseok = year + '-' + lunar[2];
  const groups = [
    { name: '설날', days: [addDays(seollal, -1), seollal, addDays(seollal, 1)] },
    { name: '추석', days: [addDays(chuseok, -1), chuseok, addDays(chuseok, 1)] },
  ];
  groups.forEach((group) => {
    group.days.forEach((ymd, index) => add(ymd, index === 1 ? group.name : group.name + ' 연휴'));
  });
  add(year + '-' + lunar[1], '부처님오신날');

  Object.keys(SPECIAL_HOLIDAYS).forEach((ymd) => {
    if (ymd.startsWith(year + '-')) add(ymd, SPECIAL_HOLIDAYS[ymd]);
  });

  // 대체공휴일이 필요한 기준 날짜 모으기
  // 설날·추석 연휴: 일요일이나 다른 공휴일과 겹치면 연휴 끝 다음 날부터 (연휴 하나에 한 번)
  // 그 밖의 대상 공휴일: 토·일요일이나 다른 공휴일과 겹치면 다음 날부터 (같은 날 겹침은 한 번)
  const weekday = (ymd) => parseYmd(ymd).getDay();
  const triggers = [];
  const inGroup = {};
  groups.forEach((group) => {
    group.days.forEach((ymd) => { inGroup[ymd] = true; });
    if (group.days.some((ymd) => weekday(ymd) === 0 || result[ymd].length > 1)) {
      triggers.push(group.days[2]);
    }
  });
  Object.keys(result).forEach((ymd) => {
    if (inGroup[ymd]) return;
    const rules = result[ymd].map((name) => substituteRule(name, ymd)).filter(Boolean);
    if (rules.length === 0) return;
    const day = weekday(ymd);
    const overlap = result[ymd].length > 1;
    if (day === 0 || (day === 6 && rules.some((rule) => rule.saturday)) || overlap) triggers.push(ymd);
  });

  // 기준 날짜 순서대로, 주말·공휴일·이미 정한 대체공휴일이 아닌 첫 날을 대체공휴일로
  triggers.sort().forEach((ymd) => {
    let next = addDays(ymd, 1);
    while (weekday(next) === 0 || weekday(next) === 6 || result[next]) next = addDays(next, 1);
    add(next, '대체공휴일');
  });

  return (holidayCache[year] = result);
}

// 날짜의 공휴일 이름 목록 (없으면 빈 배열)
function holidayNamesOf(ymd) {
  return getHolidays(Number(ymd.slice(0, 4)))[ymd] || [];
}

/* ---------- 캘린더 ---------- */

// "YYYY-MM-DD"를 로컬 자정 Date로 변환
function parseYmd(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// 날짜에 일 수 더하기 ("YYYY-MM-DD" → "YYYY-MM-DD")
function addDays(ymd, days) {
  const date = parseYmd(ymd);
  date.setDate(date.getDate() + days);
  return toYmd(date);
}

// 날짜가 속한 달의 1일
function monthStart(ymd) {
  const date = parseYmd(ymd);
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

// 보기 전환 버튼 상태 갱신
function renderViewSwitch() {
  viewButtonEls.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.view === viewMode));
  });
}

// 마감일별로 할 일 묶기 (현재 카테고리 필터 적용, 날짜마다 정렬)
function groupByDueDate() {
  const groups = {};
  todos.forEach((todo) => {
    const due = normalizeDueDate(todo.dueDate);
    if (!due || !matchesFilter(todo, currentFilter)) return;
    (groups[due] = groups[due] || []).push(todo);
  });
  Object.keys(groups).forEach((due) => {
    groups[due] = sortTodos(groups[due]);
  });
  return groups;
}

// 캘린더 머리: 이전 달 / "2026년 12월" / 다음 달 / 오늘
function createCalendarHeader() {
  const header = createEl('div', 'calendar-header');
  const title = createEl(
    'h2',
    'calendar-title',
    calendarMonth.getFullYear() + '년 ' + (calendarMonth.getMonth() + 1) + '월'
  );
  title.setAttribute('aria-live', 'polite');

  header.append(
    createCalendarButton('prev', '‹', '이전 달'),
    title,
    createCalendarButton('next', '›', '다음 달'),
    createCalendarButton('today', '오늘', '오늘로 이동')
  );
  return header;
}

// 날짜 칸 하나 만들기 (마감 할 일 일부를 칩으로 표시)
function createDayCell(ymd, dayTodos, today) {
  const date = parseYmd(ymd);
  const inMonth = date.getMonth() === calendarMonth.getMonth();
  const remaining = dayTodos.filter((todo) => !todo.completed).length;
  const overdue = ymd < today && remaining > 0;

  const cell = createEl('button', 'calendar-day');
  cell.type = 'button';
  cell.dataset.date = ymd;
  const selected = isDateSelected(ymd);
  cell.tabIndex = ymd === selectedDate ? 0 : -1;
  cell.setAttribute('aria-pressed', String(selected));
  if (!inMonth) cell.classList.add('outside');
  if (ymd === today) cell.classList.add('today');
  if (selected) cell.classList.add('selected');
  if (overdue) cell.classList.add('overdue');
  if (date.getDay() === 0) cell.classList.add('sunday');
  if (date.getDay() === 6) cell.classList.add('saturday');
  const holidays = holidayNamesOf(ymd);
  if (holidays.length > 0) cell.classList.add('holiday');

  let label = formatDate(date);
  if (ymd === today) label += ', 오늘';
  if (holidays.length > 0) label += ', 공휴일 ' + holidays.join('·');
  label += dayTodos.length > 0
    ? ', 마감 할 일 ' + dayTodos.length + '개 (남은 할 일 ' + remaining + '개)'
    : ', 마감 할 일 없음';
  if (overdue) label += ', 마감 지남';
  cell.setAttribute('aria-label', label);

  const items = createEl('span', 'calendar-items');
  dayTodos.slice(0, CALENDAR_CHIP_LIMIT).forEach((todo) => {
    const time = normalizeDueTime(todo.dueTime);
    items.appendChild(
      createEl(
        'span',
        'calendar-chip cat-' + todo.category + (todo.completed ? ' completed' : ''),
        time ? time + ' ' + todo.text : todo.text
      )
    );
  });
  if (dayTodos.length > CALENDAR_CHIP_LIMIT) {
    items.appendChild(createEl('span', 'calendar-more', '+' + (dayTodos.length - CALENDAR_CHIP_LIMIT)));
  }

  cell.append(createEl('span', 'calendar-date', String(date.getDate())));
  if (holidays.length > 0) {
    const holidayEl = createEl('span', 'calendar-holiday', holidays.join('·'));
    holidayEl.setAttribute('aria-hidden', 'true');
    cell.append(holidayEl);
  }
  cell.append(items);
  return cell;
}

// 캘린더 그리기 (캘린더 보기에서만)
function renderCalendar() {
  calendarEl.hidden = viewMode !== 'calendar';
  if (viewMode !== 'calendar') {
    calendarEl.replaceChildren();
    return;
  }

  const today = toYmd(new Date());
  const groups = groupByDueDate();

  // 요일 머리
  const grid = createEl('div', 'calendar-grid');
  WEEKDAY_LABELS.forEach((label, index) => {
    const head = createEl('span', 'calendar-weekday', label);
    head.setAttribute('aria-hidden', 'true');
    if (index === 0) head.classList.add('sunday');
    if (index === 6) head.classList.add('saturday');
    grid.appendChild(head);
  });

  // 그 달 1일이 있는 주의 일요일부터 마지막 날이 있는 주의 토요일까지
  const first = toYmd(calendarMonth);
  const lastDate = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0);
  const start = addDays(first, -calendarMonth.getDay());
  const end = addDays(toYmd(lastDate), 6 - lastDate.getDay());
  for (let ymd = start; ymd <= end; ymd = addDays(ymd, 1)) {
    grid.appendChild(createDayCell(ymd, groups[ymd] || [], today));
  }

  // 선택한 날짜 안내 + 마감일 없는 할 일 개수 + 여러 날짜 선택 버튼
  const undated = todos.filter(
    (todo) => !normalizeDueDate(todo.dueDate) && !todo.completed && matchesFilter(todo, currentFilter)
  ).length;
  const summary = createEl('div', 'calendar-summary');
  if (!multiSelect) {
    summary.append(createEl('strong', '', formatDate(parseYmd(selectedDate)) + ' 마감'));
    const holidays = holidayNamesOf(selectedDate);
    if (holidays.length > 0) summary.append(createEl('span', 'calendar-holiday-note', holidays.join('·')));
  } else if (selectedDates.length === 0) {
    summary.append(createEl('strong', '', '날짜를 눌러 여러 날짜를 고르세요'));
  } else {
    summary.append(
      createEl('strong', '', '선택한 날짜 ' + selectedDates.length + '개'),
      createEl('span', 'calendar-picked', selectedDates.map(formatShortDate).join(', ')),
      createCalendarButton('clear', '선택 해제', '고른 날짜 모두 선택 해제')
    );
  }
  if (undated > 0) {
    summary.append(createEl('span', 'calendar-undated', '마감일 없는 할 일 ' + undated + '개는 목록 보기에서 볼 수 있어요'));
  }
  const multiButton = createCalendarButton('multi', '여러 날짜 선택', '여러 날짜 선택 (고른 날짜마다 같은 할 일 추가)');
  multiButton.classList.add('calendar-multi');
  multiButton.setAttribute('aria-pressed', String(multiSelect));
  summary.append(multiButton);

  calendarEl.replaceChildren(createCalendarHeader(), grid, summary);
}

// 캘린더에서 날짜 선택 (다른 달이면 그 달로 이동, 새 할 일 마감일로도 채움)
// 여러 날짜 선택 모드에서는 커서만 옮기고 고른 날짜는 그대로 둠
function selectDate(ymd) {
  selectedDate = ymd;
  calendarMonth = monthStart(ymd);
  editingId = null;
  if (viewMode === 'calendar' && !multiSelect) dueEl.value = ymd;
  render();
}

// 날짜가 선택되어 있는지 (여러 날짜 선택 모드면 고른 날짜들 기준)
function isDateSelected(ymd) {
  if (!ymd) return false;
  return multiSelect ? selectedDates.includes(ymd) : ymd === selectedDate;
}

// 짧은 날짜 표시 ("12/28(월)")
function formatShortDate(ymd) {
  const date = parseYmd(ymd);
  return (date.getMonth() + 1) + '/' + date.getDate() + '(' + WEEKDAY_LABELS[date.getDay()] + ')';
}

// 캘린더 조작 버튼 만들기 (data-cal-action으로 구분)
function createCalendarButton(action, label, ariaLabel) {
  const el = createEl('button', 'calendar-nav', label);
  el.type = 'button';
  el.dataset.calAction = action;
  el.setAttribute('aria-label', ariaLabel);
  return el;
}

// 여러 날짜 선택 모드 켜기/끄기 (켤 때 시작 날짜들, 끄면 마감일 입력을 커서 날짜로 되돌림)
function setMultiSelect(on, startDates) {
  multiSelect = on;
  selectedDates = on ? Array.from(new Set(startDates || [])).sort() : [];
  editingId = null;
  dueEl.disabled = on;
  dueEl.title = on ? '캘린더에서 고른 날짜마다 추가돼요' : '마감일 (비워 두면 마감일 없음)';
  dueEl.value = on ? '' : viewMode === 'calendar' ? selectedDate : '';
  render();
}

// 여러 날짜 선택 모드에서 날짜 하나 고르기/풀기 (커서도 그 날짜로)
function toggleDate(ymd) {
  selectedDate = ymd;
  calendarMonth = monthStart(ymd);
  editingId = null;
  selectedDates = selectedDates.includes(ymd)
    ? selectedDates.filter((date) => date !== ymd)
    : selectedDates.concat(ymd).sort();
  render();
}

// 캘린더 달 이동 (선택 날짜는 그 달의 같은 날, 없으면 말일)
function moveMonth(offset) {
  const current = parseYmd(selectedDate);
  const target = new Date(current.getFullYear(), current.getMonth() + offset, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(current.getDate(), lastDay));
  selectDate(toYmd(target));
}

// 보기 방식 변경: 상태 변경 → 저장 → 다시 그리기
function setView(view) {
  if (view !== 'list' && view !== 'calendar') return;
  viewMode = view;
  editingId = null;
  if (view === 'list' && multiSelect) setMultiSelect(false);
  // 캘린더에서는 선택 날짜를 새 할 일 마감일로 채우고, 목록으로 돌아오면 비움
  if (view === 'calendar') dueEl.value = selectedDate;
  else if (dueEl.value === selectedDate) dueEl.value = '';
  saveView();
  render();
}

// 캘린더의 선택된 날짜 칸으로 포커스
function focusSelectedDay() {
  const cell = calendarEl.querySelector('[data-date="' + selectedDate + '"]');
  if (cell) cell.focus();
}

/* ---------- 일과 묶음 ---------- */

// 시간 입력 켜기/끄기 (마감일이 있거나 여러 날짜 선택 중일 때만, 꺼지면 값 비움)
function syncTimeInput() {
  const enabled = (viewMode === 'calendar' && multiSelect) || dueEl.value !== '';
  timeEl.disabled = !enabled;
  if (!enabled) timeEl.value = '';
}

// 묶음을 넣을 날짜들 (여러 날짜 선택 중이면 고른 날짜들, 아니면 선택한 날짜)
function routineTargetDates() {
  return multiSelect ? selectedDates.slice() : [selectedDate];
}

// 편집 중인 묶음 초안에 화면 입력값 반영 (다시 그리기 전에 입력 내용 보존)
function syncDraftFromDom() {
  if (!routineDraft) return;
  const nameEl = routinesEl.querySelector('.routine-name');
  if (nameEl) routineDraft.name = nameEl.value;
  const rows = routinesEl.querySelectorAll('.routine-row');
  if (rows.length > 0 || routineDraft.items.length === 0) {
    routineDraft.items = Array.from(rows).map((row) => ({
      time: row.querySelector('.routine-time').value,
      text: row.querySelector('.routine-text').value,
      category: row.querySelector('.routine-category').value,
    }));
  }
}

// 묶음 조작 버튼 만들기 (data-routine-action으로 구분)
function createRoutineButton(action, label, ariaLabel, extraClass) {
  const el = createEl('button', 'routine-button' + (extraClass ? ' ' + extraClass : ''), label);
  el.type = 'button';
  el.dataset.routineAction = action;
  if (ariaLabel) el.setAttribute('aria-label', ariaLabel);
  return el;
}

// 묶음 편집 영역 그리기 (이름 + 시간·내용·카테고리 줄들 + 저장/취소)
function createRoutineEditor() {
  const editor = createEl('div', 'routine-editor');

  const name = createEl('input', 'routine-name');
  name.type = 'text';
  name.maxLength = ROUTINE_NAME_MAX;
  name.placeholder = '묶음 이름 (예: 아침 루틴)';
  name.value = routineDraft.name;
  name.setAttribute('aria-label', '일과 묶음 이름');

  const list = createEl('ul', 'routine-rows');
  routineDraft.items.forEach((item, index) => {
    const row = createEl('li', 'routine-row');

    const time = createEl('input', 'routine-time');
    time.type = 'time';
    time.value = normalizeDueTime(item.time) || '';
    time.setAttribute('aria-label', (index + 1) + '번째 일정 시간 (선택)');

    const text = createEl('input', 'routine-text');
    text.type = 'text';
    text.maxLength = MAX_LENGTH;
    text.placeholder = '일정 내용';
    text.value = item.text;
    text.setAttribute('aria-label', (index + 1) + '번째 일정 내용');

    const category = categoryEl.cloneNode(true);
    category.removeAttribute('id');
    category.className = 'routine-category';
    category.value = CATEGORY_LABELS[item.category] ? item.category : 'personal';
    category.setAttribute('aria-label', (index + 1) + '번째 일정 카테고리');

    const remove = createRoutineButton('remove-item', '×', (index + 1) + '번째 일정 빼기', 'routine-remove');
    remove.dataset.index = String(index);

    row.append(time, text, category, remove);
    list.appendChild(row);
  });

  const actions = createEl('div', 'routine-actions');
  const addRow = createRoutineButton('add-item', '+ 일정 추가', '', 'routine-add');
  addRow.disabled = routineDraft.items.length >= ROUTINE_ITEM_MAX;
  actions.append(
    addRow,
    createRoutineButton('save', '묶음 저장', '', 'primary'),
    createRoutineButton('cancel', '취소')
  );

  editor.append(name, list, actions);
  if (routineDraft.error) editor.appendChild(createEl('p', 'routine-error', routineDraft.error));
  return editor;
}

// 일과 묶음 영역 그리기 (캘린더 보기에서만)
function renderRoutines() {
  routinesEl.hidden = viewMode !== 'calendar';
  if (viewMode !== 'calendar') return;
  syncDraftFromDom();

  if (!routines.some((routine) => routine.id === routineSelectedId)) {
    routineSelectedId = routines.length > 0 ? routines[0].id : '';
  }

  const header = createEl('div', 'routines-header');
  header.append(createEl('h2', 'routines-title', '일과 묶음'));
  if (!routineDraft) header.append(createRoutineButton('new', '+ 새 묶음', '새 일과 묶음 만들기'));
  const parts = [header];

  if (routines.length === 0 && !routineDraft) {
    parts.push(createEl('p', 'routines-empty', '07:00 기상, 07:30 운동처럼 시간별 일상 일정을 묶음으로 저장해 두고, 고른 날짜에 한 번에 넣을 수 있어요.'));
  }

  if (routines.length > 0) {
    const select = createEl('select', 'routine-select');
    select.setAttribute('aria-label', '넣을 일과 묶음');
    routines.forEach((routine) => {
      const option = createEl('option', '', routine.name + ' (' + routine.items.length + '개)');
      option.value = routine.id;
      select.appendChild(option);
    });
    select.value = routineSelectedId;

    const dates = routineTargetDates();
    const applyLabel = multiSelect
      ? '고른 날짜 ' + dates.length + '개에 넣기'
      : formatShortDate(selectedDate) + '에 넣기';
    const apply = createRoutineButton('apply', applyLabel, '', 'primary');
    apply.disabled = dates.length === 0;

    const bar = createEl('div', 'routine-apply');
    bar.append(
      select,
      apply,
      createRoutineButton('edit', '고치기', '고른 일과 묶음 고치기'),
      createRoutineButton('delete', '삭제', '고른 일과 묶음 삭제')
    );
    parts.push(bar);

    // 고른 묶음의 일정 미리 보기
    const current = routines.find((routine) => routine.id === routineSelectedId);
    if (current) {
      const preview = createEl('ul', 'routine-preview');
      current.items.forEach((item) => {
        const li = createEl('li', 'routine-preview-item cat-' + item.category);
        li.append(createEl('span', 'routine-preview-time', item.time || '--:--'), createEl('span', '', item.text));
        preview.appendChild(li);
      });
      parts.push(preview);
    }
  }

  if (routineDraft) parts.push(createRoutineEditor());
  routinesEl.replaceChildren(...parts);
}

// 묶음 편집 시작 (id가 없으면 새 묶음, 빈 줄 3개로 시작)
function startRoutineEdit(id) {
  const routine = routines.find((item) => item.id === id);
  routineDraft = routine
    ? { id: routine.id, name: routine.name, items: routine.items.map((item) => ({ ...item })), error: '' }
    : { id: null, name: '', items: [{ time: '07:00', text: '', category: 'personal' }, { time: '', text: '', category: 'personal' }, { time: '', text: '', category: 'personal' }], error: '' };
  routinesEl.replaceChildren();
  render();
  const nameEl = routinesEl.querySelector('.routine-name');
  if (nameEl) nameEl.focus();
}

// 묶음 초안 저장: 검사 → 변경 → 저장 → 다시 그리기 (빈 내용 줄은 버림)
function saveRoutineDraft() {
  syncDraftFromDom();
  const name = routineDraft.name.trim().slice(0, ROUTINE_NAME_MAX);
  const items = sortRoutineItems(routineDraft.items.map(sanitizeRoutineItem).filter(Boolean)).slice(0, ROUTINE_ITEM_MAX);
  if (name === '') routineDraft.error = '묶음 이름을 입력하세요.';
  else if (items.length === 0) routineDraft.error = '일정 내용을 하나 이상 입력하세요.';
  else routineDraft.error = '';
  if (routineDraft.error) {
    render();
    return;
  }

  if (routineDraft.id) {
    const routine = routines.find((item) => item.id === routineDraft.id);
    if (routine) {
      routine.name = name;
      routine.items = items;
    }
  } else {
    const routine = { id: createId(), name, items };
    routines.push(routine);
    routineSelectedId = routine.id;
  }
  routineDraft = null;
  saveRoutines();
  routinesEl.replaceChildren();
  render();
  showDataStatus("'" + name + "' 묶음을 저장했어요", false);
}

// 묶음 삭제 (확인 후, 이미 넣은 할 일은 그대로 남음)
function deleteRoutine(id) {
  const routine = routines.find((item) => item.id === id);
  if (!routine) return;
  if (!window.confirm("'" + routine.name + "' 묶음을 삭제할까요? 이미 넣은 일정은 그대로 남아요.")) return;
  routines = routines.filter((item) => item.id !== id);
  if (routineDraft && routineDraft.id === id) routineDraft = null;
  saveRoutines();
  render();
}

// 묶음의 일정들을 날짜마다 할 일로 넣기 (저장·그리기는 한 번), 넣은 개수 반환
function applyRoutine(id, dates) {
  const routine = routines.find((item) => item.id === id);
  const valid = dates.filter((date) => normalizeDueDate(date));
  if (!routine || valid.length === 0) return 0;

  valid.forEach((date) => {
    routine.items.forEach((item) => {
      todos.push(createTodo(item.text, item.category, DEFAULT_IMPORTANCE, date, item.time));
    });
  });
  commit();
  return valid.length * routine.items.length;
}

/* ---------- 편집 모드 ---------- */

// id로 화면의 항목 <li> 찾기
function getItemEl(id) {
  return listEl.querySelector('li[data-id="' + CSS.escape(id) + '"]');
}

// 다시 그린 뒤 해당 항목의 요소로 포커스 이동
function focusItem(id, selector) {
  const li = getItemEl(id);
  const el = li && li.querySelector(selector);
  if (el) el.focus();
}

// 편집 모드 시작 (한 번에 한 항목만)
function startEdit(id) {
  editingId = id;
  render();
  focusItem(id, '.edit-text');
}

// 편집 내용 저장 (빈 내용이면 원래 내용 유지)
function saveEdit(id) {
  const li = getItemEl(id);
  const changes = {
    text: li.querySelector('.edit-text').value,
    category: li.querySelector('.edit-category').value,
    importance: li.querySelector('.edit-importance').value,
    dueDate: li.querySelector('.edit-due').value,
    dueTime: li.querySelector('.edit-time').value,
  };

  editingId = null;
  if (!updateTodo(id, changes)) render();
  focusItem(id, '[data-action="edit"]');
}

// 편집 취소 (원래 내용으로 복원)
function cancelEdit(id) {
  editingId = null;
  render();
  focusItem(id, '[data-action="edit"]');
}

/* ---------- 자동 카테고리 분류 ---------- */

// 내용에서 키워드를 찾아 카테고리 추측 (못 찾거나 동점이면 null)
function classifyText(text) {
  const lower = String(text).toLowerCase();
  let best = null;
  let bestScore = 0;
  let tie = false;

  Object.keys(CATEGORY_KEYWORDS).forEach((category) => {
    const matched = CATEGORY_KEYWORDS[category].filter((keyword) => lower.includes(keyword));
    if (matched.length > bestScore) {
      best = { category: category, keyword: matched[0] };
      bestScore = matched.length;
      tie = false;
    } else if (matched.length > 0 && matched.length === bestScore) {
      tie = true;
    }
  });
  return tie ? null : best;
}

// 자동 분류가 없을 때의 기본 카테고리 (선택된 카테고리 탭, 없으면 업무)
function defaultCategory() {
  return currentFilter !== 'all' ? currentFilter : 'work';
}

// 입력 내용에 맞춰 카테고리 선택 상자 갱신 (직접 고른 경우는 그대로 둠)
function applyAutoCategory() {
  if (categoryTouched) return;

  const guess = classifyText(inputEl.value);
  categoryEl.value = guess ? guess.category : defaultCategory();
  autoHintEl.textContent = guess
    ? '자동 분류: ' + CATEGORY_LABELS[guess.category] + " ('" + guess.keyword + "')"
    : '';
}

// 할 일 추가 후 자동 분류 상태 초기화
function resetAutoCategory() {
  categoryTouched = false;
  applyAutoCategory();
}

/* ---------- 이벤트 ---------- */

// 폼 제출(Enter 또는 추가 버튼) 처리
formEl.addEventListener('submit', (event) => {
  event.preventDefault();
  editingId = null;

  // 여러 날짜 선택 모드: 고른 날짜마다 하나씩 추가 (고른 날짜는 유지)
  if (viewMode === 'calendar' && multiSelect) {
    if (normalizeText(inputEl.value) === '') {
      inputEl.focus();
      return;
    }
    if (selectedDates.length === 0) {
      showDataStatus('캘린더에서 날짜를 하나 이상 고르세요', true);
      inputEl.focus();
      return;
    }
    const count = addTodoForDates(inputEl.value, categoryEl.value, importanceEl.value, selectedDates, timeEl.value);
    if (count > 0) {
      inputEl.value = '';
      timeEl.value = '';
      importanceEl.value = DEFAULT_IMPORTANCE;
      resetAutoCategory();
      showDataStatus(count + '개 날짜에 할 일을 추가했어요', false);
    }
    inputEl.focus();
    return;
  }

  if (addTodo(inputEl.value, categoryEl.value, importanceEl.value, dueEl.value, timeEl.value)) {
    inputEl.value = '';
    timeEl.value = '';
    importanceEl.value = DEFAULT_IMPORTANCE;
    // 캘린더 보기에서는 선택한 날짜를 계속 마감일로 씀
    dueEl.value = viewMode === 'calendar' ? selectedDate : '';
    resetAutoCategory();
  }
  inputEl.focus();
});

// 입력할 때마다 자동 분류
inputEl.addEventListener('input', applyAutoCategory);

// 카테고리를 직접 고르면 자동 분류 중지 (다음 할 일부터 다시 자동)
categoryEl.addEventListener('change', () => {
  categoryTouched = true;
  autoHintEl.textContent = '';
});

// 목록 클릭 처리 (이벤트 위임)
listEl.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const id = target.closest('li[data-id]').dataset.id;

  switch (target.dataset.action) {
    case 'toggle':
      editingId = null;
      toggleTodo(id);
      focusItem(id, '[data-action="toggle"]');
      break;
    case 'edit':
      startEdit(id);
      break;
    case 'delete':
      editingId = null;
      deleteTodo(id);
      inputEl.focus();
      break;
    case 'save':
      saveEdit(id);
      break;
    case 'cancel':
      cancelEdit(id);
      break;
  }
});

// 내용 더블클릭 시 편집 모드
listEl.addEventListener('dblclick', (event) => {
  const text = event.target.closest('.todo-text');
  if (!text) return;
  startEdit(text.closest('li[data-id]').dataset.id);
});

// 편집 중 Enter는 저장, Esc는 취소
listEl.addEventListener('keydown', (event) => {
  const li = event.target.closest('li.editing');
  if (!li) return;

  if (event.key === 'Enter' && event.target.matches('.edit-text, .edit-due, .edit-time')) {
    event.preventDefault();
    saveEdit(li.dataset.id);
  } else if (event.key === 'Escape') {
    event.preventDefault();
    cancelEdit(li.dataset.id);
  }
});

// 마감일을 바꾸면 시간 입력 켜기/끄기
dueEl.addEventListener('input', syncTimeInput);
dueEl.addEventListener('change', syncTimeInput);

// 일과 묶음 고르기 (미리 보기를 다시 그림)
routinesEl.addEventListener('change', (event) => {
  if (!event.target.matches('.routine-select')) return;
  routineSelectedId = event.target.value;
  render();
  const select = routinesEl.querySelector('.routine-select');
  if (select) select.focus();
});

// 일과 묶음 버튼 처리 (이벤트 위임)
routinesEl.addEventListener('click', (event) => {
  const button = event.target.closest('[data-routine-action]');
  if (!button) return;
  const action = button.dataset.routineAction;

  if (action === 'new') {
    startRoutineEdit(null);
  } else if (action === 'edit') {
    startRoutineEdit(routineSelectedId);
  } else if (action === 'delete') {
    deleteRoutine(routineSelectedId);
  } else if (action === 'cancel') {
    routineDraft = null;
    routinesEl.replaceChildren();
    render();
  } else if (action === 'save') {
    saveRoutineDraft();
    const target = routinesEl.querySelector(routineDraft ? '.routine-name' : '.routine-select');
    if (target) target.focus();
  } else if (action === 'add-item') {
    syncDraftFromDom();
    if (routineDraft.items.length >= ROUTINE_ITEM_MAX) return;
    routineDraft.items.push({ time: '', text: '', category: 'personal' });
    // 이전 입력 줄로 초안을 다시 덮어쓰지 않도록 비우고 그림
    routinesEl.replaceChildren();
    render();
    const rows = routinesEl.querySelectorAll('.routine-time');
    if (rows.length > 0) rows[rows.length - 1].focus();
  } else if (action === 'remove-item') {
    syncDraftFromDom();
    routineDraft.items.splice(Number(button.dataset.index), 1);
    routinesEl.replaceChildren();
    render();
    const addButton = routinesEl.querySelector('[data-routine-action="add-item"]');
    if (addButton) addButton.focus();
  } else if (action === 'apply') {
    const routine = routines.find((item) => item.id === routineSelectedId);
    const dates = routineTargetDates();
    const count = applyRoutine(routineSelectedId, dates);
    if (count > 0) {
      showDataStatus("'" + routine.name + "' 일정 " + count + '개를 ' + dates.length + '개 날짜에 넣었어요', false);
    } else {
      showDataStatus('캘린더에서 날짜를 하나 이상 고르세요', true);
    }
    const again = routinesEl.querySelector('[data-routine-action="apply"]');
    if (again) again.focus();
  }
});

// 보기 전환 버튼 (목록 / 캘린더)
viewButtonEls.forEach((button) => {
  button.addEventListener('click', () => setView(button.dataset.view));
});

// 캘린더 클릭: 달 이동 버튼, 날짜 칸
calendarEl.addEventListener('click', (event) => {
  const nav = event.target.closest('[data-cal-action]');
  if (nav) {
    const action = nav.dataset.calAction;
    if (action === 'prev') moveMonth(-1);
    else if (action === 'next') moveMonth(1);
    else if (action === 'today') selectDate(toYmd(new Date()));
    else if (action === 'multi') setMultiSelect(!multiSelect, [selectedDate]);
    else if (action === 'clear') setMultiSelect(true, []);
    const again = calendarEl.querySelector('[data-cal-action="' + action + '"]');
    if (again) again.focus();
    else focusSelectedDay();
    return;
  }

  const cell = event.target.closest('[data-date]');
  if (!cell) return;
  const ymd = cell.dataset.date;
  if (multiSelect) {
    toggleDate(ymd);
  } else if (event.ctrlKey || event.metaKey) {
    // Ctrl(⌘)+클릭: 여러 날짜 선택 모드로 바꾸고 원래 날짜와 함께 고름
    const previous = selectedDate;
    selectedDate = ymd;
    calendarMonth = monthStart(ymd);
    setMultiSelect(true, [previous, ymd]);
  } else {
    selectDate(ymd);
  }
  focusSelectedDay();
});

// 캘린더 키보드: 방향키로 하루·한 주, PageUp/PageDown으로 한 달, Home/End로 주의 처음·끝
calendarEl.addEventListener('keydown', (event) => {
  const cell = event.target.closest('[data-date]');
  if (!cell) return;

  const ymd = cell.dataset.date;
  const weekday = parseYmd(ymd).getDay();
  const moves = {
    ArrowLeft: () => addDays(ymd, -1),
    ArrowRight: () => addDays(ymd, 1),
    ArrowUp: () => addDays(ymd, -7),
    ArrowDown: () => addDays(ymd, 7),
    Home: () => addDays(ymd, -weekday),
    End: () => addDays(ymd, 6 - weekday),
  };

  if (moves[event.key]) {
    event.preventDefault();
    selectDate(moves[event.key]());
    focusSelectedDay();
  } else if (event.key === 'PageUp' || event.key === 'PageDown') {
    event.preventDefault();
    moveMonth(event.key === 'PageUp' ? -1 : 1);
    focusSelectedDay();
  }
});

// 필터 탭 클릭 처리
filtersEl.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-filter]');
  if (!tab) return;
  const filter = tab.dataset.filter;
  setFilter(filter);
  const selectedTab = filtersEl.querySelector('[data-filter="' + filter + '"]');
  if (selectedTab) selectedTab.focus();
});

// 완료 항목 삭제 버튼 (삭제 후 버튼이 비활성화되므로 입력창으로 포커스)
clearCompletedEl.addEventListener('click', () => {
  editingId = null;
  clearCompleted();
  inputEl.focus();
});

// 내보내기 버튼
exportButtonEl.addEventListener('click', exportTodos);

// 화면 전환 링크: 고른 화면을 기억하고 이동 (화면 크기에 맞는 쪽을 고르면 기억을 지워 자동 전환으로 되돌림)
if (layoutLinkEl) {
  layoutLinkEl.addEventListener('click', () => {
    const target = layoutLinkEl.dataset.layout;
    const auto = window.matchMedia(WIDE_SCREEN_QUERY).matches ? 'web' : 'mobile';
    if (target === auto) removeStorage(LAYOUT_KEY);
    else writeStorage(LAYOUT_KEY, target);
  });
}

// 가져오기 버튼 → 숨겨진 파일 선택 창 열기
importButtonEl.addEventListener('click', () => {
  importFileEl.click();
});

// 파일을 고르면 가져오기 (같은 파일을 다시 고를 수 있게 값 초기화)
importFileEl.addEventListener('change', () => {
  const file = importFileEl.files[0];
  importFileEl.value = '';
  if (file) importFile(file);
});

/* ---------- 초기화 ---------- */

// 날짜 표시, 저장된 목록·필터 불러와 그리기, 입력창 포커스
todayEl.textContent = formatDate(new Date());
todos = loadTodos();
currentFilter = loadFilter();
viewMode = loadView();
routines = loadRoutines();
selectedDate = toYmd(new Date());
calendarMonth = monthStart(selectedDate);
if (viewMode === 'calendar') dueEl.value = selectedDate;
applyAutoCategory();
render();
inputEl.focus();
