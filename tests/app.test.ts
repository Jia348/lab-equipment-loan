import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { Database } from 'better-sqlite3';
import { buildApp } from '../src/app.js';
import { addDays } from '../src/dates.js';

// 固定"今天"：2026-12-28 是周一、非法定节假日，避免测试结果随真实运行日变化
const TODAY = '2026-12-28';

describe('实验室设备借用系统验收测试', () => {
  let app: FastifyInstance;
  let db: Database;
  const today = () => TODAY;

  beforeEach(async () => {
    app = await buildApp({ dbFilename: ':memory:', serveStatic: false, today: TODAY });
    db = (app as unknown as { db?: Database }).db ?? (app as unknown as { sqlite: Database }).sqlite;
  });
  afterEach(() => app.close());

  async function req(method: 'GET' | 'POST', path: string, opts: { user?: string; body?: unknown } = {}) {
    return app.inject({
      method,
      url: path,
      headers: { ...(opts.body ? { 'content-type': 'application/json' } : {}), 'x-user-id': opts.user ?? 'student-1' },
      payload: opts.body ? JSON.stringify(opts.body) : undefined
    });
  }

  async function createLoan(over: Record<string, unknown> = {}, user = 'student-1') {
    return req('POST', '/api/loans', { user, body: { deviceId: 'device-1', quantity: 1, dueDate: addDays(today(), 3), ...over } });
  }
  const approve = (id: number, user = 'admin-1') => req('POST', `/api/loans/${id}/approve`, { user });

  // @ac AC-1.1
  test('AC-1.1 查询设备列表，空表返回空数组', async () => {
    const res = await req('GET', '/api/devices');
    expect(res.statusCode).toBe(200);
    expect(res.json().find((d: { id: string }) => d.id === 'device-1')).toMatchObject({
      available_quantity: 5,
      total_quantity: 5,
      location: 'A-201 仪器柜'
    });
    db.prepare('DELETE FROM loans').run();
    db.prepare('DELETE FROM devices').run();
    const empty = await req('GET', '/api/devices');
    expect(empty.json()).toEqual([]);
  });

  // @ac AC-1.2
  test('AC-1.2 提交合法借用申请', async () => {
    const one = await createLoan({ quantity: 1, dueDate: addDays(today(), 3) });
    expect(one.statusCode).toBe(201);
    expect(one.json()).toMatchObject({ user_id: 'student-1', quantity: 1, status: 'pending', due_date: addDays(today(), 3) });

    const three = await createLoan({ quantity: 3, dueDate: addDays(today(), 14) }, 'student-2');
    expect(three.statusCode).toBe(201);
    expect(three.json()).toMatchObject({ user_id: 'student-2', quantity: 3, status: 'pending', due_date: addDays(today(), 14) });
    expect(three.json().device_location).toBe('A-201 仪器柜');
  });

  // @ac AC-1.3
  test('AC-1.3 非法日期、周末、节假日或数量被拒绝且不生成记录', async () => {
    const cases: Array<{ body: Record<string, unknown>; code: string }> = [
      { body: { dueDate: today() }, code: 'INVALID_DUE_DATE_RANGE' },
      { body: { dueDate: addDays(today(), -1) }, code: 'INVALID_DUE_DATE_RANGE' },
      { body: { dueDate: addDays(today(), 15) }, code: 'INVALID_DUE_DATE_RANGE' },
      { body: { dueDate: '2027-01-02' }, code: 'NON_WORKDAY' },
      { body: { dueDate: '2027-01-01' }, code: 'NON_WORKDAY' },
      { body: { quantity: 0 }, code: 'INVALID_QUANTITY' },
      { body: { quantity: 4 }, code: 'INVALID_QUANTITY' },
      { body: { quantity: 1.5 }, code: 'INVALID_QUANTITY' },
      { body: { quantity: 'abc' }, code: 'INVALID_QUANTITY' }
    ];
    for (const c of cases) {
      const res = await createLoan(c.body);
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe(c.code);
    }
    expect(db.prepare('SELECT COUNT(*) c FROM loans').get()).toMatchObject({ c: 0 });

    // 申请当天本身是周末或法定节假日时，同样不能提交
    for (const day of ['2027-01-02', '2027-01-01']) {
      const closed = await buildApp({ dbFilename: ':memory:', serveStatic: false, today: day });
      const res = await closed.inject({
        method: 'POST',
        url: '/api/loans',
        headers: { 'content-type': 'application/json', 'x-user-id': 'student-1' },
        payload: JSON.stringify({ deviceId: 'device-1', quantity: 1, dueDate: addDays(day, 3) })
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe('NON_WORKDAY');
      await closed.close();
    }
  });

  // @ac AC-2.1
  test('AC-2.1 管理员通过申请并占用库存', async () => {
    const id = (await createLoan({ quantity: 2 })).json().id;
    const res = await approve(id);
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('approved');
    expect(db.prepare('SELECT available_quantity q FROM devices WHERE id=?').get('device-1')).toMatchObject({ q: 3 });
  });

  // @ac AC-2.2
  test('AC-2.2 驳回申请且不扣库存', async () => {
    const id = (await createLoan()).json().id;
    const res = await req('POST', `/api/loans/${id}/reject`, { user: 'admin-1', body: { reason: '设备暂不外借' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'rejected', reject_reason: '设备暂不外借' });
    expect(db.prepare('SELECT available_quantity q FROM devices WHERE id=?').get('device-1')).toMatchObject({ q: 5 });

    // 驳回原因少于 5 个字：拒绝且申请保持待审批、库存不变
    const pendingId = (await createLoan()).json().id;
    const short = await req('POST', `/api/loans/${pendingId}/reject`, { user: 'admin-1', body: { reason: '不行' } });
    expect(short.statusCode).toBe(400);
    expect(db.prepare('SELECT status FROM loans WHERE id=?').get(pendingId)).toMatchObject({ status: 'pending' });
    expect(db.prepare('SELECT available_quantity q FROM devices WHERE id=?').get('device-1')).toMatchObject({ q: 5 });
  });

  // @ac AC-2.3
  test('AC-2.3 学生不能审批', async () => {
    const id = (await createLoan()).json().id;
    const res = await approve(id, 'student-2');
    expect(res.statusCode).toBe(403);
    expect(db.prepare('SELECT status FROM loans WHERE id=?').get(id)).toMatchObject({ status: 'pending' });
  });

  // @ac AC-3.1
  test('AC-3.1 已通过申请才能借出', async () => {
    const id = (await createLoan()).json().id;
    await approve(id);
    const res = await req('POST', `/api/loans/${id}/lend`, { user: 'admin-1' });
    expect(res.json().status).toBe('lent');
    expect(res.json().lent_at).toBeTruthy();
  });

  // @ac AC-3.2
  test('AC-3.2 归还后恢复库存', async () => {
    const id = (await createLoan({ quantity: 2 })).json().id;
    await approve(id);
    await req('POST', `/api/loans/${id}/lend`, { user: 'admin-1' });
    const res = await req('POST', `/api/loans/${id}/return`, { user: 'admin-1' });
    expect(res.json().status).toBe('returned');
    expect(db.prepare('SELECT available_quantity q FROM devices WHERE id=?').get('device-1')).toMatchObject({ q: 5 });
  });

  // @ac AC-3.3
  test('AC-3.3 重复归还被拒绝且库存只恢复一次', async () => {
    const id = (await createLoan()).json().id;
    await approve(id);
    await req('POST', `/api/loans/${id}/lend`, { user: 'admin-1' });
    await req('POST', `/api/loans/${id}/return`, { user: 'admin-1' });
    const again = await req('POST', `/api/loans/${id}/return`, { user: 'admin-1' });
    expect(again.statusCode).toBe(409);
    expect(db.prepare('SELECT available_quantity q FROM devices WHERE id=?').get('device-1')).toMatchObject({ q: 5 });
  });

  // @ac AC-3.4
  test('AC-3.4 最后库存被占用后第二个批准失败', async () => {
    db.prepare('UPDATE devices SET available_quantity=1 WHERE id=?').run('device-1');
    const a = (await createLoan({}, 'student-1')).json();
    const b = (await createLoan({}, 'student-2')).json();
    const first = await approve(a.id);
    const second = await approve(b.id);
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('INSUFFICIENT_STOCK');
    expect(db.prepare('SELECT status FROM loans WHERE id=?').get(b.id)).toMatchObject({ status: 'pending' });
  });

  // @ac AC-3.5
  test('AC-3.5 同一设备未结束记录不能重复申请', async () => {
    await createLoan();
    const second = await createLoan();
    expect(second.statusCode).toBe(409);
    expect(second.json().error.code).toBe('DUPLICATE_ACTIVE_LOAN');
  });

  // @ac AC-4.1
  test('AC-4.1 只能取消待审批申请', async () => {
    const pending = (await createLoan()).json();
    expect((await req('POST', `/api/loans/${pending.id}/cancel`)).json().status).toBe('cancelled');
    const approved = (await createLoan()).json();
    await approve(approved.id);
    const res = await req('POST', `/api/loans/${approved.id}/cancel`);
    expect(res.statusCode).toBe(409);
    expect(db.prepare('SELECT status FROM loans WHERE id=?').get(approved.id)).toMatchObject({ status: 'approved' });
  });

  // @ac AC-4.2
  test('AC-4.2 学生只能查看本人记录', async () => {
    const id = (await createLoan()).json().id;
    expect((await req('GET', '/api/loans', { user: 'student-1' })).json()).toHaveLength(1);
    expect((await req('GET', '/api/loans', { user: 'student-2' })).json()).toEqual([]);
    expect((await req('GET', `/api/loans/${id}`, { user: 'student-2' })).statusCode).toBe(403);
  });

  // @ac AC-4.3
  test('AC-4.3 按状态筛选', async () => {
    const approvedId = (await createLoan()).json().id;
    await approve(approvedId);
    const pendingId = (await createLoan({ deviceId: 'device-2' })).json().id;
    const approved = await req('GET', '/api/loans?status=approved', { user: 'admin-1' });
    const pending = await req('GET', '/api/loans?status=pending', { user: 'admin-1' });
    expect(approved.json()).toHaveLength(1);
    expect(approved.json()[0]).toMatchObject({ id: approvedId, status: 'approved' });
    expect(pending.json()).toHaveLength(1);
    expect(pending.json()[0]).toMatchObject({ id: pendingId, status: 'pending' });
  });

  // @ac AC-4.4
  test('AC-4.4 超期日期边界', async () => {
    const id = (await createLoan()).json().id;
    await approve(id);
    await req('POST', `/api/loans/${id}/lend`, { user: 'admin-1' });
    db.prepare("UPDATE loans SET due_date='2000-01-01' WHERE id=?").run(id);
    const overdue = await req('GET', `/api/loans/${id}`, { user: 'admin-1' });
    expect(overdue.json()).toMatchObject({ overdue: true, display_status: 'overdue' });
    db.prepare('UPDATE loans SET due_date=? WHERE id=?').run(today(), id);
    const dueToday = await req('GET', `/api/loans/${id}`, { user: 'admin-1' });
    expect(dueToday.json()).toMatchObject({ overdue: false, display_status: 'lent' });
  });
});
