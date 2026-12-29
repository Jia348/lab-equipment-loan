import type { Database } from './db.js';
import type { DeviceRow, LoanRow, LoanStatus, UserRow } from './db.js';
import { isOverdue, validateDueDate } from './dates.js';
import { badRequest, conflict, forbidden, notFound } from './errors.js';

/** 单次申请可借数量范围（含端点） */
export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 3;

export interface LoanView extends LoanRow {
  device_name: string;
  device_code: string;
  device_location: string;
  user_name: string;
  overdue: boolean;
  display_status: LoanStatus | 'overdue';
}

interface LoanJoinRow extends LoanRow {
  device_name: string;
  device_code: string;
  device_location: string;
  user_name: string;
}

export class LoanService {
  constructor(
    private readonly db: Database,
    private readonly clock: () => Date = () => new Date()
  ) {}

  getUser(userId: string): UserRow {
    const user = this.db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as
      | UserRow
      | undefined;
    if (!user) throw notFound('用户');
    return user;
  }

  listDevices(): DeviceRow[] {
    return this.db.prepare('SELECT * FROM devices ORDER BY code ASC').all() as DeviceRow[];
  }

  listLoans(
    user: UserRow,
    filters: { status?: string; deviceId?: string } = {},
    now: Date = this.clock()
  ): LoanView[] {
    const where: string[] = [];
    const params: unknown[] = [];

    if (user.role === 'student') {
      where.push('l.user_id = ?');
      params.push(user.id);
    }
    if (filters.deviceId) {
      where.push('l.device_id = ?');
      params.push(filters.deviceId);
    }
    if (filters.status && filters.status !== 'overdue') {
      where.push('l.status = ?');
      params.push(filters.status);
    }

    const rows = this.db.prepare(`
      SELECT l.*, d.name AS device_name, d.code AS device_code, d.location AS device_location, u.name AS user_name
      FROM loans l
      JOIN devices d ON d.id = l.device_id
      JOIN users u ON u.id = l.user_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY l.id DESC
    `).all(...params) as LoanJoinRow[];

    let views = rows.map((row) => this.toView(row, now));
    if (filters.status === 'overdue') views = views.filter((loan) => loan.overdue);
    return views;
  }

  getLoan(user: UserRow, loanId: number, now: Date = this.clock()): LoanView {
    const loan = this.getLoanRow(loanId);
    if (user.role === 'student' && loan.user_id !== user.id) {
      throw forbidden('不能查看其他学生的借用记录');
    }
    const row = this.db.prepare(`
      SELECT l.*, d.name AS device_name, d.code AS device_code, d.location AS device_location, u.name AS user_name
      FROM loans l
      JOIN devices d ON d.id = l.device_id
      JOIN users u ON u.id = l.user_id
      WHERE l.id = ?
    `).get(loanId) as LoanJoinRow;
    return this.toView(row, now);
  }

  createLoan(user: UserRow, input: { deviceId: string; quantity?: unknown; dueDate: string }): LoanView {
    if (user.role !== 'student') forbidden('管理员账号不提交学生借用申请');

    const dueDate = validateDueDate(input.dueDate, this.clock());
    const quantity = Number(input.quantity);
    if (!Number.isInteger(quantity) || quantity < MIN_QUANTITY || quantity > MAX_QUANTITY) {
      throw badRequest(`借用数量只能是 ${MIN_QUANTITY}～${MAX_QUANTITY} 的整数`, 'INVALID_QUANTITY');
    }

    const device = this.db.prepare('SELECT * FROM devices WHERE id = ?').get(input.deviceId) as
      | DeviceRow
      | undefined;
    if (!device) throw notFound('设备');
    if (quantity > device.total_quantity) {
      throw conflict('QUANTITY_EXCEEDS_TOTAL', `单次借用数量不能超过设备总数 ${device.total_quantity}`);
    }

    const duplicate = this.db.prepare(`
      SELECT id FROM loans
      WHERE user_id = ? AND device_id = ?
        AND status IN ('pending', 'approved', 'lent')
      LIMIT 1
    `).get(user.id, device.id);
    if (duplicate) {
      throw conflict('DUPLICATE_ACTIVE_LOAN', '该设备已有未结束的借用申请，不能重复提交');
    }

    const result = this.db.prepare(`
      INSERT INTO loans (device_id, user_id, quantity, status, due_date)
      VALUES (?, ?, ?, 'pending', ?)
    `).run(device.id, user.id, quantity, dueDate);

    return this.getLoan(user, Number(result.lastInsertRowid));
  }

  cancelLoan(user: UserRow, loanId: number): LoanView {
    const loan = this.getLoanRow(loanId);
    if (loan.user_id !== user.id) throw forbidden('只能取消本人的借用申请');
    if (loan.status !== 'pending') {
      throw conflict('INVALID_STATUS_TRANSITION', '只有待审批的申请可以取消');
    }
    this.db.prepare("UPDATE loans SET status = 'cancelled' WHERE id = ? AND status = 'pending'").run(loanId);
    return this.getLoan(user, loanId);
  }

  approveLoan(admin: UserRow, loanId: number): LoanView {
    this.assertAdmin(admin);
    const tx = this.db.transaction(() => {
      const loan = this.getLoanRow(loanId);
      if (loan.status !== 'pending') {
        throw conflict('INVALID_STATUS_TRANSITION', '只有待审批的申请可以通过');
      }
      const device = this.db.prepare('SELECT * FROM devices WHERE id = ?').get(loan.device_id) as DeviceRow;
      if (loan.quantity > device.available_quantity) {
        throw conflict('INSUFFICIENT_STOCK', `可借库存不足，当前可借数量为 ${device.available_quantity}`);
      }
      this.db.prepare('UPDATE devices SET available_quantity = available_quantity - ? WHERE id = ?')
        .run(loan.quantity, device.id);
      this.db.prepare("UPDATE loans SET status = 'approved', reviewed_at = datetime('now') WHERE id = ?")
        .run(loanId);
    });
    tx();
    return this.getLoan(admin, loanId);
  }

  rejectLoan(admin: UserRow, loanId: number, reason: string): LoanView {
    this.assertAdmin(admin);
    const loan = this.getLoanRow(loanId);
    if (loan.status !== 'pending') {
      throw conflict('INVALID_STATUS_TRANSITION', '只有待审批的申请可以驳回');
    }
    this.db.prepare(`
      UPDATE loans SET status = 'rejected', reject_reason = ?, reviewed_at = datetime('now') WHERE id = ?
    `).run(reason, loanId);
    return this.getLoan(admin, loanId);
  }

  lendLoan(admin: UserRow, loanId: number): LoanView {
    this.assertAdmin(admin);
    const loan = this.getLoanRow(loanId);
    if (loan.status !== 'approved') {
      throw conflict('INVALID_STATUS_TRANSITION', '只有审批通过的记录可以登记借出');
    }
    this.db.prepare("UPDATE loans SET status = 'lent', lent_at = datetime('now') WHERE id = ?").run(loanId);
    return this.getLoan(admin, loanId);
  }

  returnLoan(admin: UserRow, loanId: number): LoanView {
    this.assertAdmin(admin);
    const tx = this.db.transaction(() => {
      const loan = this.getLoanRow(loanId);
      if (loan.status !== 'lent') {
        throw conflict('INVALID_STATUS_TRANSITION', '只有已借出的记录可以归还');
      }
      this.db.prepare("UPDATE loans SET status = 'returned', returned_at = datetime('now') WHERE id = ?")
        .run(loanId);
      this.db.prepare('UPDATE devices SET available_quantity = available_quantity + ? WHERE id = ?')
        .run(loan.quantity, loan.device_id);
    });
    tx();
    return this.getLoan(admin, loanId);
  }

  private assertAdmin(user: UserRow): void {
    if (user.role !== 'admin') throw forbidden('该操作仅实验管理员可执行');
  }

  private getLoanRow(loanId: number): LoanRow {
    const loan = this.db.prepare('SELECT * FROM loans WHERE id = ?').get(loanId) as LoanRow | undefined;
    if (!loan) throw notFound('借用记录');
    return loan;
  }

  private toView(row: LoanJoinRow, now: Date): LoanView {
    const overdue = isOverdue(row.status, row.due_date, now);
    return { ...row, overdue, display_status: overdue ? 'overdue' : row.status };
  }
}
