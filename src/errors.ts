export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFound = (resource: string) =>
  new AppError(404, 'NOT_FOUND', `${resource}不存在`);

export const forbidden = (message = '没有权限执行该操作') =>
  new AppError(403, 'FORBIDDEN', message);

export const conflict = (code: string, message: string) =>
  new AppError(409, code, message);

export const badRequest = (message: string, code = 'VALIDATION_ERROR') =>
  new AppError(400, code, message);
