# 代码导览图

## 1. 请求链路

```text
public/index.html
  → fetch('/api/...', { headers: { 'x-user-id': ... } })
  → src/app.ts（路由、Zod 请求校验、错误码、/api/calendar）
  → src/service.ts（权限、状态机、库存事务、筛选与重复申请限制）
  → src/db.ts（SQLite 表结构、种子数据、旧库迁移）
  → data/app.db（运行时生成，不提交真实数据）
```

日期与节假日规则独立在：

```text
src/dates.ts     工作日、借期范围、默认日期、超期判断
src/holidays.ts  2026～2027 固定节假日表
```

## 2. 按 AC 找代码和测试

| 功能 | 主要实现 | 验收测试 |
|---|---|---|
| AC-1.1 设备位置与列表 | `src/db.ts`、`src/service.ts` 的设备查询、`public/index.html` | `tests/app.test.ts:36` |
| AC-1.2 合法申请 | `src/service.ts` 的 `createLoan`、`src/dates.ts` | `tests/app.test.ts:51` |
| AC-1.3 数量/日期/节假日异常 | `src/service.ts`、`src/dates.ts`、`src/holidays.ts`、`src/app.ts` | `tests/app.test.ts:63` |
| AC-2.1 批准扣库存 | `src/service.ts` 的 `approveLoan` | `tests/app.test.ts:98` |
| AC-2.2 驳回原因与不扣库存 | `src/app.ts` 的 `rejectSchema`、`src/service.ts` 的 `rejectLoan` | `tests/app.test.ts:107` |
| AC-2.3 学生无审批权 | `src/service.ts` 的 `assertAdmin` | `tests/app.test.ts` AC-2.3 |
| AC-3.1 借出状态前置 | `src/service.ts` 的 `lendLoan` | `tests/app.test.ts:131` |
| AC-3.2 归还恢复库存 | `src/service.ts` 的 `returnLoan` | `tests/app.test.ts:140` |
| AC-3.3 重复归还拦截 | `src/service.ts` 的 `returnLoan` 状态判断 | `tests/app.test.ts:150` |
| AC-3.4 库存不足与非负约束 | `approveLoan` 事务、`src/db.ts` 的库存约束 | `tests/app.test.ts:161` |
| AC-3.5 重复申请限制 | `createLoan` 中未结束记录查询 | `tests/app.test.ts:174` |
| AC-4.1 取消规则 | `cancelLoan` | `tests/app.test.ts:182` |
| AC-4.2 本人数据隔离 | `listLoans`、`getLoan` 的学生过滤 | `tests/app.test.ts:193` |
| AC-4.3 状态筛选 | `listLoans` 的 WHERE 条件与 overdue 口径 | `tests/app.test.ts:201` |
| AC-4.4 超期边界 | `src/dates.ts` 的 `isOverdue` | `tests/app.test.ts:212` |

> 行号会随代码编辑漂移；答辩前以 `// @ac AC-x.y` 标记和测试名称搜索为准。

## 3. 数据状态机

```text
pending ──批准──> approved ──借出──> lent ──归还──> returned
   │                
   ├──驳回──> rejected
   └──学生取消──> cancelled
```

- 提交申请不预占库存，批准事务内扣减。
- 归还事务内恢复库存。
- `pending`、`approved`、`lent` 属于未结束记录，会触发重复申请限制。
- `overdue` 是列表/详情的展示字段，不把 `lent` 状态改成另一个数据库状态。

## 4. 过程证据入口

- 需求与计划：`docs/需求文档.md`、`docs/整体迭代计划.md`
- 四轮闸门：`docs/iter-01~04/gate.md`
- 红绿与变异：`docs/iter-01~04/evidence.md`、`mutation-*.txt`、`red.txt`
- 验收草稿：`docs/iter-01~04/acceptance-record.md`
- 复盘：`docs/iter-01~04/retro.md`
- 轨迹：`docs/trace/iter-01~04.jsonl`
