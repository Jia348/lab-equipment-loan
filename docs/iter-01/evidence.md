# 第 1 轮红证据

<!-- ev AC-1.1 red 2026-12-28T16:18 -->
<!-- ev AC-1.1 green 2026-12-28T16:30 -->
<!-- ev AC-1.2 red 2026-12-28T16:18 -->
<!-- ev AC-1.2 green 2026-12-28T16:30 -->
<!-- ev AC-1.3 red 2026-12-28T16:18 -->
<!-- ev AC-1.3 green 2026-12-28T16:30 -->
<!-- ev AC-1.1 mutation 2026-12-28T16:21 -->
<!-- ev AC-1.3 mutation 2026-12-28T16:21 -->

> 记录方式：`pnpm exec vitest run` 真实输出，粘贴原文，未改写。
> 时间：2026-12-28 16:18:28　执行人：助手（由学生贾欣然签字后开工）
> 对应判据：AC-1.1、AC-1.2、AC-1.3（`docs/iter-01/gate.md`）

## 1. 先写测试、看到红（实现前）

```text
 RUN  v3.2.7 D:/文件/豆包办公结果/2

 ❯ tests/app.test.ts (15 tests | 3 failed) 513ms
   × 实验室设备借用系统验收测试 > AC-1.1 查询设备列表，空表返回空数组 465ms
     → expected { id: 'device-1', name: '数字示波器', …(4) } to match object { available_quantity: 5, …(2) }
(4 matching properties omitted from actual)
   × 实验室设备借用系统验收测试 > AC-1.2 提交合法借用申请 6ms
     → expected '' to be 'A-201 仪器柜' // Object.is equality
   × 实验室设备借用系统验收测试 > AC-1.3 非法日期、周末、节假日或数量被拒绝且不生成记录 4ms
     → expected 201 to be 400 // Object.is equality
   ✓ 实验室设备借用系统验收测试 > AC-2.1 管理员通过申请并占用库存 3ms
   ✓ 实验室设备借用系统验收测试 > AC-2.2 驳回申请且不扣库存 3ms
   ✓ 实验室设备借用系统验收测试 > AC-2.3 学生不能审批 3ms
   ✓ 实验室设备借用系统验收测试 > AC-3.1 已通过申请才能借出 2ms
   ✓ 实验室设备借用系统验收测试 > AC-3.2 归还后恢复库存 3ms
   ✓ 实验室设备借用系统验收测试 > AC-3.3 重复归还被拒绝且库存只恢复一次 4ms
   ✓ 实验室设备借用系统验收测试 > AC-3.4 最后库存被占用后第二个批准失败 3ms
   ✓ 实验室设备借用系统验收测试 > AC-3.5 同一设备未结束记录不能重复申请 3ms
   ✓ 实验室设备借用系统验收测试 > AC-4.1 只能取消待审批申请 3ms
   ✓ 实验室设备借用系统验收测试 > AC-4.2 学生只能查看本人记录 6ms
   ✓ 实验室设备借用系统验收测试 > AC-4.3 按状态筛选 3ms
   ✓ 实验室设备借用系统验收测试 > AC-4.4 超期日期边界 2ms

 Test Files  1 failed (1)
      Tests  3 failed | 12 passed (15)
```

失败原因与判据一一对应：

| 失败用例 | 断言 | 说明 |
|---|---|---|
| AC-1.1 | `location` 缺失 | 设备表还没有存放位置字段 |
| AC-1.2 | 申请响应没有位置信息 | 借用记录视图未带设备位置 |
| AC-1.3 | 当天/超 14 天/周末/节假日/数量 0、4、1.5、abc 均返回 201 | 旧的 30 天上限与“正整数”校验还没改成新规则 |

## 2. 反向验证（变异后应变红）

实现完成后逐项手工改坏、跑全量测试、确认变红，再还原。四次变异全部按预期变红，还原后复核仍为 15/15 通过。

| 变异 | 改动位置 | 改动内容 | 结果 |
|---|---|---|---|
| M1 | `src/dates.ts` | `const earliest = addDays(today, MIN_DAYS_AHEAD);` → `const earliest = today;` | 1 failed（AC-1.3） |
| M2 | `src/service.ts` | `quantity > MAX_QUANTITY` → `quantity > 99` | 1 failed（AC-1.3） |
| M3 | `src/dates.ts` | `if (!isWorkday(value)) {` → `if (false) {` | 1 failed（AC-1.3） |
| M4 | `src/service.ts` | 设备查询 `SELECT *` 改为不含 `location` 的列清单 | 1 failed（AC-1.1） |

各次运行的汇总行原文：

```text
[M1 取消"最早明天"] Failed Tests 1    Tests  1 failed | 14 passed (15)
[M2 取消数量上限 3] Failed Tests 1    Tests  1 failed | 14 passed (15)
[M3 取消归还日非工作日校验] Failed Tests 1    Tests  1 failed | 14 passed (15)
[M4 设备查询不返回 location] Failed Tests 1    Tests  1 failed | 14 passed (15)
```

## 3. 一次选错的变异（如实记录）

第一次尝试的 M4 是“把 `devices.location` 从 `TEXT NOT NULL DEFAULT ''` 改为 `VARCHAR(60) DEFAULT NULL`”。结果仍是 15/15 通过——因为该改动只改了列类型，查询仍然返回 `location` 字段，判据没有被证伪。

这说明“改一处应能变红”的前提是**改动真的删掉了被断言的行为**，不是随便改一行就算反向验证。随后改用“设备查询不返回 `location`”重新验证，才变红。

## 4. 还原后的复核

```text
$ tsc --noEmit && vitest run
 ✓ tests/app.test.ts (15 tests) 466ms
 Test Files  1 passed (1)
      Tests  15 passed (15)
```

## 5. 第 1 轮体检（2026-12-28 16:30 起）

按“声称完成 → 自己动手验一遍”的原则复检，发现 3 个真实问题，均已修正。

### 5.1 发现的问题

| 编号 | 问题 | 证据 | 影响 |
|---|---|---|---|
| P1 | 闸门里写的测试行号已漂移：写 33/44/51，实际 36/51/63 | `tests/app.test.ts` 中 `test('AC-1.1 …')` 在 36 行 | 验收和答辩现场按行号找不到用例，判据与测试对不上 |
| P2 | 旧数据库迁移只加 `location` 列、不填值 | 用无该列的旧库建库后查询，值全为空 | 之前跑过服务的机器页面显示“未登记”，等于位置需求没落地 |
| P3 | 页面自己复制了一份节假日清单，与 `src/holidays.ts` 两份来源 | `public/index.html` 里硬编码 20 个日期 | 以后改节假日表，页面仍按旧清单算默认日期，两份清单必然漂移 |

### 5.2 修正方式

- P1：把闸门 `**测试**` 改成本轮实际行号；改 A 区会导致批准失效，随后重新签字。
  - 先验证“签字真的绑 A 区”：原文摘要 `bf8eceaacdf6699b`，只把 `36` 改成 `35`，摘要变成 `1e5ec4a22c5be864`，说明改动任何一字批准都会失效。
  - 重新签字后复核：`{"ok":true,"by":"贾欣然","at":"2026-12-28 16:39"}`。
- P2：`createDatabase` 增加回填逻辑，旧库缺列时自动 `ALTER TABLE`，再按已知设备补齐位置。
  - 验证：造一个没有 `location` 列的旧库 → 打开后得到
    `[{"id":"device-1","location":"A-201 仪器柜"},{"id":"device-2","location":"A-203 器材架"}]`。
- P3：新增只读接口 `GET /api/calendar`，返回节假日清单和 1/14/3 三个日期参数；页面改为从这里取，删除硬编码清单。
  - 验证：`[calendar] holidays=20 min=1 max=14 def=3`。

### 5.3 体检用的真实启动冒烟

```text
[health] {"ok":true}
[devices] device-2/数字万用表/A-203 器材架/可借8 | device-1/数字示波器/A-201 仪器柜/可借5 | device-3/恒温电烙铁/B-101 焊接台/可借10
[calendar] holidays=20 min=1 max=14 def=3
[GET /] 200
[POST 合法申请] id=1 qty=2 due=2026-12-31 status=pending loc=A-201 仪器柜
[POST 非法申请] HTTP 400 {"error":{"code":"NON_WORKDAY", …}}
[POST 非法申请] HTTP 400 {"error":{"code":"INVALID_QUANTITY", …}}
[POST 非法申请] HTTP 400 {"error":{"code":"INVALID_DUE_DATE_RANGE", …}}
```

页面脚本另做语法检查（把 `<script>` 内容抽出交给 `node --check`），结果 `页面脚本语法 OK`，避免“后端全绿、页面白屏”这种漏检。


## 5. 自查发现并修掉的一处弱断言

AC-1.2 最初写成：

```text
expect(three.json().device_location ?? three.json().location ?? '').toBe('A-201 仪器柜');
```

`?? ''` 会让“字段根本不存在”也退化成空串再比较，等于把缺失和空值混在一起。已改为直接断言字段：

```text
expect(three.json().device_location).toBe('A-201 仪器柜');
```

改后重跑仍为 15/15 通过（16:30），上面的 green 标记用的是这一次的时间。这说明原断言没有掩盖真实缺陷，但断言本身不够精确，属于该改的问题。

## 6. 自查发现的其他问题（如实记录）

| 编号 | 问题 | 性质 | 处理 |
|---|---|---|---|
| I1 | 证据写成散文，`ac-coverage` 读不到，报 6 个硬问题 | 流程缺陷 | 已补 `<!-- ev … -->` 标记，现在 3 条 AC 红绿齐、有变异记录 |
| I2 | AC-1.2 断言的 `?? ''` 退化写法 | 断言偏弱 | 已改成直接断言 `device_location` |
| I3 | 校验顺序：日期先于数量。同一请求日期和数量都不合法时，先返回 `INVALID_DUE_DATE_RANGE` | 行为约定 | 不改逻辑，写清顺序；判据按“每次只错一项”构造，不影响 AC-1.3 |
| I4 | `QUANTITY_EXCEEDS_TOTAL` 分支在上限 3 之后已不可达（演示设备最少 5 台） | 死代码 | 保留作为库存兜底，报告里说明 |
| I5 | 页面内置了一份节假日表，与服务端 `src/holidays.ts` 重复 | 漂移风险 | 本轮不动；下一轮候选：由接口下发日历，避免两处维护 |
| I6 | gate A1 的“测试”行号写的是改测试前的 33/44/51，实际已变成 36/51/63 | 文档过期 | 已改为 36/51/63；改 A 区触发“批准失效”，已于 16:33 重新签字，机制按设计生效 |



