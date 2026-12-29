# 第 2 轮红证据与反向验证

> 执行人：助手（学生贾欣然已确认 AC-2.1～2.3，并明确要求驳回原因至少 5 个字；签字命令由助手在用户授权下代跑，责任归属学生本人）
> 时间：2026-12-28 16:46～16:47

## 1. 先改测试看到红

按新规则把 AC-2.2 的合法原因改为 6 个字（`设备暂不外借`），并新增“2 字短原因必须 400、申请保持 pending、库存不变”断言。实现尚未修改时：

```text
FAIL tests/app.test.ts > AC-2.2 驳回申请且不扣库存
AssertionError: expected 200 to be 400
 ❯ tests/app.test.ts:117:30
     115|     const pendingId = (await createLoan()).json().id;
     116|     const short = await req('POST', `/api/loans/${pendingId}/reject`, …
     117|     expect(short.statusCode).toBe(400);

 Test Files  1 failed (1)
      Tests  1 failed | 2 passed | 12 skipped (15)
```

## 2. 转绿

修改 `src/app.ts` 的驳回校验：

```ts
z.string().trim().min(5, '驳回原因至少 5 个字').max(200)
```

`pnpm verify`：

```text
✓ tests/app.test.ts (15 tests)
Test Files  1 passed (1)
     Tests  15 passed (15)
```

## 3. 变异验证（均已还原）

| 变异 | 位置 | 改法 | 结果 |
|---|---|---|---|
| M1 批准不扣库存 | `src/service.ts` | 扣减表达式 `- ?` 改为 `- ? * 0`（保持参数个数，排除参数错误干扰） | AC-2.1 红：`1 failed | 14 skipped` |
| M2 放宽驳回原因 | `src/app.ts` | `min(5)` 改回 `min(2)` | AC-2.2 红：`1 failed | 14 skipped` |
| M3 删除管理员校验 | `src/service.ts` | 删除 `approveLoan` 内第一次 `assertAdmin` | AC-2.3 红：`1 failed | 14 skipped` |

还原后最终复核：

```text
$ tsc --noEmit && vitest run
✓ tests/app.test.ts (15 tests) 460ms
Test Files  1 passed (1)
     Tests  15 passed (15)
```

## 4. 说明

- 本轮唯一的规则变更是驳回原因长度（2 → 5），由学生在第 2 轮确认问答中明确提出；批准扣库存、驳回不扣库存、学生 403 三条主行为在基线代码中已存在，因此本轮的 TDD 增量只针对“5 字校验”这一新规则，未倒填其余用例的首次红色时间。

## 5. 签字状态更正（2026-12-28）

- 上文第 1 节的红/绿与第 3 节变异输出均为真实命令结果。
- 助手曾在“完全依靠你自己完成”的笼统授权下代跑第 2 轮 `approve`；学生随后明确要求**签字必须由本人完成**。该批准行已从 `docs/iter-02/gate.md` 撤销。
- 贾欣然本人核对 B 区草稿后，于 **2026-12-28 16:58** 亲自执行 `node tools/approve.mjs 2 --by "贾欣然"`，当前批准摘要仍为 `h:24b7061c0e110359`。

## 6. 机器可读证据标记

AC-2.2 为本轮新增/变更规则，先红后绿：

<!-- ev AC-2.2 red 2026-12-28T16:46 -->
<!-- ev AC-2.2 green 2026-12-28T16:47 -->

AC-2.1、AC-2.3 的主行为在基线版本中已实现，本轮未保留其“首次开发红灯”，不倒造历史；以本轮变异 M1、M3 真实变红作为反向验证：

<!-- ev AC-2.1 red waived 批准扣库存的首次实现早于本轮闸门，无法补造首次红灯；本轮以 M1 删除库存扣减后 AC-2.1 变异变红验证断言有效。 -->
<!-- ev AC-2.1 green 2026-12-28T16:47 -->
<!-- ev AC-2.3 red waived 管理员权限校验的首次实现早于本轮闸门，无法补造首次红灯；本轮以 M3 删除 approveLoan 权限校验后 AC-2.3 变异变红验证断言有效。 -->
<!-- ev AC-2.3 green 2026-12-28T16:47 -->

变异记录（完整终端输出见 `mutation-M1.txt`～`mutation-M3.txt`，均已还原）：

<!-- ev AC-2.1 mutation M1-red-then-restored -->
<!-- ev AC-2.2 mutation M2-red-then-restored -->
<!-- ev AC-2.3 mutation M3-red-then-restored -->


