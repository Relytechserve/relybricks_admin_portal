import assert from "node:assert/strict";
import test from "node:test";
import { assertCanExecuteTask, remainingBlockers } from "./execution";
import { displayReuseValue, isEmptyReuseValue } from "./reuse";

const assignee = { userId: "pm-1", isOps: false };
const ops = { userId: "ops-1", isOps: true };
const otherPm = { userId: "pm-2", isOps: false };

test("assignee can execute an open assigned task", () => {
  const result = assertCanExecuteTask({
    session: assignee,
    task: { status: "open", assignee_id: "pm-1" },
  });
  assert.equal(result.ok, true);
});

test("unassigned tasks cannot be executed", () => {
  const result = assertCanExecuteTask({
    session: ops,
    task: { status: "open", assignee_id: null },
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 409);
});

test("ops is read-only on someone else's task without override", () => {
  const result = assertCanExecuteTask({
    session: ops,
    task: { status: "in_progress", assignee_id: "pm-1" },
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 403);
});

test("ops can override with a reason", () => {
  const result = assertCanExecuteTask({
    session: ops,
    task: { status: "in_progress", assignee_id: "pm-1" },
    override: true,
    overrideReason: "assignee_on_leave",
  });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.override, true);
});

test("another field PM cannot execute the task", () => {
  const result = assertCanExecuteTask({
    session: otherPm,
    task: { status: "open", assignee_id: "pm-1" },
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 403);
});

test("completed and cancelled tasks reject execution", () => {
  for (const status of ["completed", "cancelled"]) {
    const result = assertCanExecuteTask({
      session: assignee,
      task: { status, assignee_id: "pm-1" },
    });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.status, 409);
  }
});

test("empty JSON placeholders are treated as blank", () => {
  for (const value of ["{}", "[]", "null", "", "  ", null]) {
    assert.equal(isEmptyReuseValue(value), true);
    assert.equal(displayReuseValue(typeof value === "string" ? value : null), null);
  }
});

test("blocker skip with reason satisfies completion", () => {
  assert.equal(
    remainingBlockers(
      [
        { is_blocker: true, item_type: "check", outcome: "skipped_exception", exception_reason: "Locked room" },
        { is_blocker: true, item_type: "photo", outcome: "pending" },
      ],
      1,
    ),
    0,
  );
  assert.equal(
    remainingBlockers(
      [{ is_blocker: true, item_type: "check", outcome: "issue" }],
      0,
    ),
    1,
  );
});
