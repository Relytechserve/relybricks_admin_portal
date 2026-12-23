"use client";

type DeleteTaskDialogProps = {
  title: string;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function DeleteTaskDialog({
  title,
  busy = false,
  error = null,
  onCancel,
  onConfirm,
}: DeleteTaskDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-task-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
      >
        <h2 id="delete-task-title" className="text-lg font-semibold text-[#0f172a]">
          Delete task
        </h2>
        <p className="mt-2 break-words text-sm font-medium text-slate-800">{title}</p>
        <p className="mt-2 text-sm text-slate-600">
          This permanently deletes the task and its checklist/activity history. Published owner reports are kept.
        </p>
        {error ? <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
          >
            Keep task
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-lg border border-red-600 bg-white px-4 py-2 text-sm font-semibold text-red-700"
          >
            {busy ? "Deleting…" : "Delete task"}
          </button>
        </div>
      </div>
    </div>
  );
}
