"use client";

import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Doc, Id } from "@/convex/_generated/dataModel";
import { useAction } from "./useAction";

export const CATEGORIES = ["power tools", "hand tools", "garden", "kitchen", "camping", "other"] as const;
const CONDITIONS = ["new", "good", "fair", "worn"] as const;

type Props = {
  tool?: { _id: Id<"tools">; name: string; category: Doc<"tools">["category"]; condition: Doc<"tools">["condition"]; description: string };
  onDone?: () => void;
};

export function ToolForm({ tool, onDone }: Props) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const { run, busy, error } = useAction();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const values = {
      name: String(data.get("name")),
      category: String(data.get("category")) as Doc<"tools">["category"],
      condition: String(data.get("condition")) as Doc<"tools">["condition"],
      description: String(data.get("description")),
    };
    const ok = await run(() => (tool ? update({ toolId: tool._id, ...values }) : create(values)));
    if (ok) {
      if (!tool) form.reset();
      onDone?.();
    }
  }

  return (
    <form onSubmit={submit} className="card">
      <strong>{tool ? "Edit listing" : "List a tool"}</strong>
      <label>
        Name
        <input name="name" required maxLength={80} defaultValue={tool?.name} />
      </label>
      <label>
        Category
        <select name="category" defaultValue={tool?.category}>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Condition
        <select name="condition" defaultValue={tool?.condition ?? "good"}>
          {CONDITIONS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Short description
        <textarea name="description" maxLength={500} defaultValue={tool?.description} />
      </label>
      <button disabled={busy}>{tool ? "Save" : "Add listing"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
