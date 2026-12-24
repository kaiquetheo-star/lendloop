"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { LoanList } from "./LoanList";

export function AdminPanel() {
  const users = useQuery(api.users.listForAdmin);
  const setTrusted = useMutation(api.users.setTrusted);
  return (
    <section>
      <h2>Members</h2>
      <ul className="grid">
        {users?.map((u) => (
          <li key={u._id} className="card">
            <strong>{u.name}</strong>
            <small>{u.role}</small>
            <button className="plain" onClick={() => setTrusted({ userId: u._id, trusted: !u.trustedLender })}>
              {u.trustedLender ? "Remove Trusted Lender" : "Mark as Trusted Lender"}
            </button>
          </li>
        ))}
      </ul>
      <h2>All loans</h2>
      <LoanList mode="admin" />
    </section>
  );
}
