import assert from "node:assert/strict";
import test from "node:test";
import {
  canDeleteTasks,
  deleteTaskWithStore,
  exclusiveStoragePaths,
  isMissingColumnError,
  TASK_DELETE_FORBIDDEN,
  taskDeleteAuditSummary,
  type DeletableTask,
  type TaskDeleteStore,
} from "./delete-task";

const sampleTask: DeletableTask = {
  id: "11111111-1111-4111-8111-111111111111",
  organization_id: "22222222-2222-4222-8222-222222222222",
  title: "Mistaken viewing",
  task_type: "viewing",
  status: "open",
  customer_property_id: "33333333-3333-4333-8333-333333333333",
  assignee_id: "44444444-4444-4444-8444-444444444444",
};

function createStore(overrides: Partial<TaskDeleteStore> = {}): TaskDeleteStore & { calls: string[] } {
  const calls: string[] = [];
  const store: TaskDeleteStore & { calls: string[] } = {
    calls,
    async loadTask() {
      calls.push("loadTask");
      return { task: sampleTask, error: null };
    },
    async listAttachmentPaths() {
      calls.push("listAttachmentPaths");
      return { paths: ["org/prop/photos/a.jpg", "org/prop/photos/shared.jpg"], error: null };
    },
    async listSharedAttachmentPaths() {
      calls.push("listSharedAttachmentPaths");
      return { paths: ["org/prop/photos/shared.jpg"], error: null };
    },
    async nullPropertyDocumentTaskIds() {
      calls.push("nullPropertyDocumentTaskIds");
      return { error: null };
    },
    async deleteChecklistItems() {
      calls.push("deleteChecklistItems");
      return { error: null };
    },
    async deleteAttachments() {
      calls.push("deleteAttachments");
      return { error: null };
    },
    async clearVisitTaskIds() {
      calls.push("clearVisitTaskIds");
      return { error: null };
    },
    async clearMaintenanceTaskIds() {
      calls.push("clearMaintenanceTaskIds");
      return { error: null };
    },
    async clearChildParentTaskIds() {
      calls.push("clearChildParentTaskIds");
      return { error: null };
    },
    async deleteTaskRow() {
      calls.push("deleteTaskRow");
      return { deleted: true, error: null };
    },
    async removeStoragePaths(paths) {
      calls.push(`removeStoragePaths:${paths.join(",")}`);
    },
    ...overrides,
  };
  return store;
}

test("only org_admin can delete tasks", () => {
  assert.equal(canDeleteTasks("org_admin"), true);
  assert.equal(canDeleteTasks("ops_manager"), false);
  assert.equal(canDeleteTasks("field_pm"), false);
  assert.equal(canDeleteTasks(null), false);
});

test("ops_manager and field_pm are refused before any cleanup", async () => {
  for (const orgRole of ["ops_manager", "field_pm"]) {
    const store = createStore();
    const result = await deleteTaskWithStore({
      orgRole,
      orgId: sampleTask.organization_id,
      taskId: sampleTask.id,
      store,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 403);
      assert.equal(result.error, TASK_DELETE_FORBIDDEN);
    }
    assert.deepEqual(store.calls, []);
  }
});

test("cleanup errors stop the delete before the task row is removed", async () => {
  const store = createStore();
  store.deleteChecklistItems = async () => {
    store.calls.push("deleteChecklistItems");
    return { error: { message: "checklist delete failed" } };
  };
  const result = await deleteTaskWithStore({
    orgRole: "org_admin",
    orgId: sampleTask.organization_id,
    taskId: sampleTask.id,
    store,
  });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 500);
    assert.equal(result.error, "checklist delete failed");
  }
  assert.equal(store.calls.includes("deleteTaskRow"), false);
});

test("missing tasks return 404", async () => {
  const store = createStore({
    async loadTask() {
      return { task: null, error: null };
    },
  });
  const result = await deleteTaskWithStore({
    orgRole: "org_admin",
    orgId: sampleTask.organization_id,
    taskId: sampleTask.id,
    store,
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 404);
});

test("org_admin delete cleans child rows, keeps shared media, and ignores storage failures", async () => {
  const store = createStore();
  store.removeStoragePaths = async (paths) => {
    store.calls.push(`removeStoragePaths:${paths.join(",")}`);
    throw new Error("object missing");
  };
  const result = await deleteTaskWithStore({
    orgRole: "org_admin",
    orgId: sampleTask.organization_id,
    taskId: sampleTask.id,
    store,
  });
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.task.title, sampleTask.title);
  assert.deepEqual(store.calls, [
    "loadTask",
    "listAttachmentPaths",
    "listSharedAttachmentPaths",
    "nullPropertyDocumentTaskIds",
    "deleteChecklistItems",
    "deleteAttachments",
    "clearVisitTaskIds",
    "clearMaintenanceTaskIds",
    "clearChildParentTaskIds",
    "deleteTaskRow",
    "removeStoragePaths:org/prop/photos/a.jpg",
  ]);
});

test("exclusive storage paths skip files still used by another task", () => {
  assert.deepEqual(
    exclusiveStoragePaths(
      ["org/prop/photos/a.jpg", "org/prop/photos/shared.jpg", "org/prop/photos/a.jpg"],
      ["org/prop/photos/shared.jpg"],
    ),
    ["org/prop/photos/a.jpg"],
  );
});

test("missing property_documents.task_id is treated as a no-op", () => {
  assert.equal(isMissingColumnError("column property_documents.task_id does not exist", "task_id"), true);
  assert.equal(isMissingColumnError("Could not find the 'task_id' column of 'property_documents' in the schema cache", "task_id"), true);
  assert.equal(isMissingColumnError("permission denied", "task_id"), false);
});

test("audit summary includes the deleted task identifiers", () => {
  const summary = taskDeleteAuditSummary(sampleTask);
  assert.match(summary, new RegExp(sampleTask.id));
  assert.match(summary, /Mistaken viewing/);
  assert.match(summary, /task_type=viewing/);
  assert.match(summary, /status=open/);
  assert.match(summary, new RegExp(sampleTask.customer_property_id ?? ""));
  assert.match(summary, new RegExp(sampleTask.assignee_id ?? ""));
});
