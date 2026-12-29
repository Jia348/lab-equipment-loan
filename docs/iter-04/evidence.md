# 第 4 轮证据：取消权限、数据隔离、筛选与超期边界

> 执行人：助手执行变异、测试补强与验证命令；闸门由张政本人于 2026-12-29 通过弹窗签字，验收员为贾欣然。
> 诚信说明：本轮功能与测试在 gate 签字前的基线版本中已存在，无法补造首次 TDD 红灯；以下只记录本轮真实变异、一次无效变异及断言补强过程，不伪造历史时间线。

## 1. 当前绿结果

```text
$ pnpm verify
Test Files  1 passed (1)
     Tests  15 passed (15)
```

## 2. 变异/反向验证（2026-12-28 17:04～17:05，均已还原）

| 变异 | 改法 | 对应 AC | 结果 | 日志 |
|---|---|---|---|---|
| M1 | `cancelLoan` 中 `if (loan.status !== 'pending')` 临时改为 `if (false)` | AC-4.1 | `1 failed | 14 skipped` | `mutation-M1.txt` |
| M2 | 列表查询的学生过滤 `if (user.role === 'student')` 临时改为 `if (false)` | AC-4.2 | `1 failed | 14 skipped` | `mutation-M2.txt` |
| M3 第一次 | 状态筛选 `l.status = ?` 改为 `l.status <> ?` | AC-4.3 | **未杀死变异：1 passed** | `mutation-M3-weak.txt` |
| M4 | 超期判断 `dueDate < today` 改为 `<=`（到期当天被算超期） | AC-4.4 | `1 failed | 14 skipped` | `mutation-M4.txt` |

### M3 无效变异与断言补强

第一次 M3 未变红的原因是：测试只准备了 1 条 approved 和 1 条 pending，且只断言返回数量；筛选取反后两个接口仍各返回 1 条，数量断言对称失效。

已把 AC-4.3 补强为同时校验返回记录的 `id` 与 `status`（`tests/app.test.ts:201`）。补强后在 M3 变异下真实失败：

```text
- "id": 1,
- "status": "approved",
+ "id": 2,
+ "status": "pending",
 ❯ tests/app.test.ts:208:32
 Test Files  1 failed (1)
      Tests  1 failed | 14 skipped (15)
```

日志：`mutation-M3.txt`。还原实现后 `pnpm verify` 恢复 15/15。

## 3. 机器可读证据标记

AC-4.1～4.4 的首次实现早于本轮闸门，未保留首次红灯；以本轮变异作为反向验证。AC-4.3 额外保留“弱断言第一次漏检、补强后杀死变异”的记录。

<!-- ev AC-4.1 red waived 取消状态限制的首次实现早于本轮闸门；本轮 M1 放开 pending 限制后 AC-4.1 真实失败。 -->
<!-- ev AC-4.1 green 2026-12-28T17:05 -->
<!-- ev AC-4.1 mutation M1-red-then-restored -->

<!-- ev AC-4.2 red waived 学生数据隔离的首次实现早于本轮闸门；本轮 M2 删除列表本人过滤后 AC-4.2 真实失败。 -->
<!-- ev AC-4.2 green 2026-12-28T17:05 -->
<!-- ev AC-4.2 mutation M2-red-then-restored -->

<!-- ev AC-4.3 red waived 状态筛选的首次实现早于本轮闸门；本轮第一次变异因仅断言数量而漏检，补强 id/status 断言后 M3 真实失败。 -->
<!-- ev AC-4.3 green 2026-12-28T17:05 -->
<!-- ev AC-4.3 mutation M3-first-ineffective-log-mutation-M3-weak-txt -->
<!-- ev AC-4.3 mutation M3-strengthened-red-then-restored -->

<!-- ev AC-4.4 red waived 超期边界的首次实现早于本轮闸门；本轮 M4 把小于改为小于等于后 AC-4.4 真实失败。 -->
<!-- ev AC-4.4 green 2026-12-28T17:05 -->
<!-- ev AC-4.4 mutation M4-red-then-restored -->

## 4. 未覆盖与待真人事项

- 本轮只验证接口层验收测试；未做浏览器手工录屏，答辩演示前建议按 README 走一遍“申请→批准→借出→归还/取消”。
- 按本组安排采用组内互验：验收员为第 08 组成员贾欣然（2026-12-29）；闸门签字人为张政；互验记录见 `docs/iter-04/peer-review.md`；学生本人复盘确认需提交前完成。
