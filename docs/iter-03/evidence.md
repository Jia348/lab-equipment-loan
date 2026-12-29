# 第 3 轮证据：借出、归还、库存与重复申请

> 执行人：助手执行变异与验证命令；闸门于 2026-12-29 由张政本人通过弹窗签字，验收员为贾欣然。
> 诚信说明：本轮到 gate 签字时，借出/归还/库存/重复申请的实现与测试已在基线版本中存在，**无法补造“先写测试第一次变红”的历史**。下列内容只记录本轮真实执行的变异反向验证和当前全量绿结果；首次红灯按脚本要求显式豁免并说明原因。

## 1. 当前绿结果

```text
$ pnpm verify
Test Files  1 passed (1)
     Tests  15 passed (15)
```

## 2. 变异/反向验证（2026-12-28 17:02，均已还原）

| 变异 | 位置 | 改法 | 对应 AC | 真实结果 | 完整日志 |
|---|---|---|---|---|---|
| M1 | `src/service.ts` 归还库存恢复 | `available_quantity + ?` 改为 `+ ? * 0`（保持占位符数量） | AC-3.2 | `1 failed | 14 skipped` | `mutation-M1.txt` |
| M2 | `returnLoan` 状态前置判断 | `if (loan.status !== 'lent')` 临时改为 `if (false)` | AC-3.3 | `1 failed | 14 skipped` | `mutation-M2.txt` |
| M3 | `approveLoan` 库存不足判断 | `if (loan.quantity > device.available_quantity)` 临时改为 `if (false)` | AC-3.4 | `1 failed | 14 skipped` | `mutation-M3.txt` |
| M4 | 重复申请查询状态集合 | `IN ('pending','approved','lent')` 临时删掉 `pending` | AC-3.5 | `1 failed | 14 skipped` | `mutation-M4.txt` |

变异结束后脚本统一还原 `src/service.ts`，再次 `pnpm verify` 为 15/15。

## 3. 机器可读证据标记

AC-3.1～3.5 的首次实现均早于本轮闸门，未保留首次 TDD 红灯，不伪造时间线；以本轮变异（M1～M4）和现有断言作为反向验证：

<!-- ev AC-3.1 red waived 借出状态流转的实现与测试在本轮 gate 前已存在，无法补造首次红灯；当前 AC-3.1 测试通过，后续如修改该规则会严格先红后绿。 -->
<!-- ev AC-3.1 green 2026-12-28T17:02 -->

<!-- ev AC-3.2 red waived 归还恢复库存的首次红灯无法追溯；本轮 M1 关闭库存恢复后 AC-3.2 真实失败，证明断言有效。 -->
<!-- ev AC-3.2 green 2026-12-28T17:02 -->
<!-- ev AC-3.2 mutation M1-red-then-restored -->

<!-- ev AC-3.3 red waived 重复归还拦截的首次红灯无法追溯；本轮 M2 删除前置状态判断后 AC-3.3 真实失败。 -->
<!-- ev AC-3.3 green 2026-12-28T17:02 -->
<!-- ev AC-3.3 mutation M2-red-then-restored -->

<!-- ev AC-3.4 red waived 库存不足拦截的首次红灯无法追溯；本轮 M3 删除库存判断后 AC-3.4 真实失败。 -->
<!-- ev AC-3.4 green 2026-12-28T17:02 -->
<!-- ev AC-3.4 mutation M3-red-then-restored -->

<!-- ev AC-3.5 red waived 重复申请限制的首次红灯无法追溯；本轮 M4 漏掉 pending 状态后 AC-3.5 真实失败。 -->
<!-- ev AC-3.5 green 2026-12-28T17:02 -->
<!-- ev AC-3.5 mutation M4-red-then-restored -->

## 4. 未覆盖的简化

- 当前使用 SQLite 事务和“先查库存再更新”，没有做高并发行锁/排队压测；课程单机演示范围内可解释为事务 + 前置校验，不声称解决超卖并发问题。
- 按本组安排采用组内互验：验收员为第 08 组成员贾欣然（2026-12-29）；闸门签字人为张政；互验记录见 `docs/iter-03/peer-review.md`。
