import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { createDatabase, type Database } from './db.js';
import { LoanService } from './service.js';
import { AppError } from './errors.js';
import { HOLIDAYS } from './holidays.js';
import { MAX_DAYS_AHEAD, MIN_DAYS_AHEAD } from './dates.js';

/** 页面默认归还日期：当天后第 3 个工作日 */
const DEFAULT_WORKDAYS_AHEAD = 3;

const __dirname = dirname(fileURLToPath(import.meta.url));
const createLoanSchema = z.object({
  deviceId: z.string().min(1),
  // 数量范围由服务层统一校验，保证错误码为 INVALID_QUANTITY（1～3 的整数）
  quantity: z.unknown(),
  dueDate: z.string().min(10)
});
const rejectSchema = z.object({ reason: z.string().trim().min(5, '驳回原因至少 5 个字').max(200) });

export interface BuildAppOptions {
  dbFilename?: string;
  serveStatic?: boolean;
  /** 固定"今天"（YYYY-MM-DD），用于演示和测试，避免结果随真实运行日变化 */
  today?: string;
}

type RequestWithUser = { user: ReturnType<LoanService['getUser']> };

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const db: Database = createDatabase(options.dbFilename ?? ':memory:');
  const clock = options.today ? () => new Date(`${options.today}T00:00:00`) : undefined;
  const loans = new LoanService(db, clock);
  const app = Fastify({ logger: false });
  app.decorate('db', db);

  app.addHook('preHandler', async (request) => {
    if (request.url.startsWith('/api/') && request.url !== '/api/health') {
      const userId = request.headers['x-user-id'];
      if (typeof userId !== 'string' || !userId) {
        throw new AppError(401, 'UNAUTHORIZED', '缺少演示用户标识 x-user-id');
      }
      (request as unknown as RequestWithUser).user = loans.getUser(userId);
    }
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send({ error: { code: error.code, message: error.message } });
    }
    if (error instanceof z.ZodError) {
      return reply.status(400).send({
        error: { code: 'VALIDATION_ERROR', message: error.issues.map((i) => i.message).join('；') }
      });
    }
    const statusCode = typeof (error as { statusCode?: number }).statusCode === 'number'
      ? (error as { statusCode: number }).statusCode
      : 500;
    if (statusCode >= 500) app.log.error(error);
    return reply.status(statusCode).send({
      error: {
        code: statusCode >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
        message: statusCode >= 500 ? '服务器内部错误' : error instanceof Error ? error.message : '请求错误'
      }
    });
  });

  app.get('/api/health', async () => ({ ok: true }));
  app.get('/api/users', async () => db.prepare('SELECT id, name, role FROM users ORDER BY id').all());
  app.get('/api/devices', async () => loans.listDevices());
  // 日期规则与节假日表只维护一份（src/holidays.ts、src/dates.ts），页面从这里取，避免两份清单漂移
  app.get('/api/calendar', async () => ({
    holidays: [...HOLIDAYS],
    minDaysAhead: MIN_DAYS_AHEAD,
    maxDaysAhead: MAX_DAYS_AHEAD,
    defaultWorkdaysAhead: DEFAULT_WORKDAYS_AHEAD
  }));

  app.get('/api/loans', async (request) => {
    const user = (request as unknown as RequestWithUser).user;
    return loans.listLoans(user, request.query as { status?: string; deviceId?: string });
  });

  app.get('/api/loans/:id', async (request) => {
    const user = (request as unknown as RequestWithUser).user;
    return loans.getLoan(user, Number((request.params as { id: string }).id));
  });

  app.post('/api/loans', async (request, reply) => {
    const user = (request as unknown as RequestWithUser).user;
    const input = createLoanSchema.parse(request.body);
    return reply.status(201).send(loans.createLoan(user, input));
  });

  const action = (name: 'cancel' | 'approve' | 'lend' | 'return') =>
    async (request: unknown) => {
      const req = request as { user: RequestWithUser['user']; params: { id: string } };
      return loans[`${name}Loan`](req.user, Number(req.params.id));
    };

  app.post('/api/loans/:id/cancel', action('cancel'));
  app.post('/api/loans/:id/approve', action('approve'));
  app.post('/api/loans/:id/lend', action('lend'));
  app.post('/api/loans/:id/return', action('return'));

  app.post('/api/loans/:id/reject', async (request) => {
    const user = (request as unknown as RequestWithUser).user;
    const { id } = request.params as { id: string };
    const { reason } = rejectSchema.parse(request.body);
    return loans.rejectLoan(user, Number(id), reason);
  });

  if (options.serveStatic !== false) {
    await app.register(fastifyStatic, { root: join(__dirname, '..', 'public'), prefix: '/' });
  }

  app.addHook('onClose', async () => db.close());
  return app;
}
