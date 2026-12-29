import { badRequest } from './errors.js';
import { isHoliday } from './holidays.js';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** 最早归还日期：明天（不能选当天） */
export const MIN_DAYS_AHEAD = 1;
/** 最长借期：当天后第 14 天 */
export const MAX_DAYS_AHEAD = 14;

export function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayString(now: Date = new Date()): string {
  return toDateString(now);
}

export function addDays(dateString: string, days: number): string {
  const date = new Date(`${dateString}T00:00:00`);
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

export function isValidDateString(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime()) && toDateString(date) === value;
}

export function isWeekend(dateString: string): boolean {
  const day = new Date(`${dateString}T00:00:00`).getDay();
  return day === 0 || day === 6;
}

/** 工作日：不是周六周日，也不在内置法定节假日表中 */
export function isWorkday(dateString: string): boolean {
  return !isWeekend(dateString) && !isHoliday(dateString);
}

/** 从某天起往后第 n 个工作日（n>=1），用于页面默认值 */
export function addWorkdays(dateString: string, n: number): string {
  let cursor = dateString;
  let counted = 0;
  while (counted < n) {
    cursor = addDays(cursor, 1);
    if (isWorkday(cursor)) counted += 1;
  }
  return cursor;
}

export function validateDueDate(value: unknown, now: Date = new Date()): string {
  if (typeof value !== 'string' || !isValidDateString(value)) {
    throw badRequest('预计归还日期必须是 YYYY-MM-DD 格式的有效日期', 'INVALID_DUE_DATE');
  }
  const today = todayString(now);
  if (!isWorkday(today)) {
    throw badRequest(`今天（${today}）是非工作日（周末或法定节假日），不能提交借用申请`, 'NON_WORKDAY');
  }
  const earliest = addDays(today, MIN_DAYS_AHEAD);
  const latest = addDays(today, MAX_DAYS_AHEAD);
  if (value < earliest) {
    throw badRequest(`预计归还日期最早为明天（${earliest}），不能选择当天或更早日期`, 'INVALID_DUE_DATE_RANGE');
  }
  if (value > latest) {
    throw badRequest(`单次借用期限最长 ${MAX_DAYS_AHEAD} 天，最晚为 ${latest}`, 'INVALID_DUE_DATE_RANGE');
  }
  if (!isWorkday(value)) {
    throw badRequest(`预计归还日期 ${value} 是周末或法定节假日，请选择工作日`, 'NON_WORKDAY');
  }
  return value;
}

export function isOverdue(status: string, dueDate: string, now: Date = new Date()): boolean {
  return status === 'lent' && dueDate < todayString(now);
}
