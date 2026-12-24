"use client";

import { useMutation, useQuery } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, ToolForm } from "./ToolForm";
import { useAction } from "./useAction";

type Tool = FunctionReturnType<typeof api.tools.list>[number];

export function ToolList({ mineOnly, isAdmin }: { mineOnly?: boolean; isAdmin: boolean }) {
  const tools = useQuery(api.tools.list);
  const [category, setCategory] = useState("");
  if (!tools) return <p>Loading…</p>;
  const shown = tools.filter((t) => (!mineOnly || t.mine) && (!category || t.category === category));
  return (
    <section>
      <label className="filter">
        Category
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      {shown.length === 0 && <p>Nothing here yet.</p>}
      <ul className="grid">
        {shown.map((tool) => (
          <ToolCard key={tool._id} tool={tool} isAdmin={isAdmin} />
        ))}
      </ul>
    </section>
  );
}

function ToolCard({ tool, isAdmin }: { tool: Tool; isAdmin: boolean }) {
  const remove = useMutation(api.tools.remove);
  const request = useMutation(api.loans.request);
  const { run, busy, error } = useAction();
  const [editing, setEditing] = useState(false);
  const [sent, setSent] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  if (editing) {
    return (
      <li>
        <ToolForm tool={tool} onDone={() => setEditing(false)} />
        <button className="plain" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </li>
    );
  }

  async function borrow(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSent(false);
    setSent(await run(() => request({ toolId: tool._id, startDate: String(data.get("start")), endDate: String(data.get("end")) })));
  }

  return (
    <li className="card">
      <strong>{tool.name}</strong>
      <span className="tag">{tool.category}</span>
      <span className={`badge ${tool.availability === "available" ? "ok" : "warn"}`}>{tool.availability}</span>
      <p>{tool.description}</p>
      <small>
        Condition: {tool.condition} · {tool.mine ? "Your listing" : tool.ownerName}
        {tool.ownerTrusted && " · ★ Trusted Lender"}
      </small>
      {!tool.mine && (
        <form onSubmit={borrow}>
          <label>
            From
            <input type="date" name="start" min={today} required />
          </label>
          <label>
            To
            <input type="date" name="end" min={today} required />
          </label>
          <button disabled={busy}>Request to borrow</button>
          {sent && <p role="status">Request sent.</p>}
        </form>
      )}
      <div className="row">
        {tool.mine && (
          <button className="plain" onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
        {(tool.mine || isAdmin) && (
          <button className="plain" disabled={busy} onClick={() => confirm(`Remove "${tool.name}"?`) && run(() => remove({ toolId: tool._id }))}>
            Remove
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </li>
  );
}
