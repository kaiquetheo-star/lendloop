"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import { AdminPanel } from "./AdminPanel";
import { LoanList } from "./LoanList";
import { ToolForm } from "./ToolForm";
import { ToolList } from "./ToolList";

export function Dashboard() {
  const store = useMutation(api.users.store);
  const me = useQuery(api.users.me);
  const [tab, setTab] = useState("All tools");

  useEffect(() => {
    void store();
  }, [store]);

  if (!me) return <p>Setting up your profile…</p>;
  const tabs = ["All tools", "My listings", "My requests", "Incoming requests", ...(me.role === "admin" ? ["Admin"] : [])];

  return (
    <>
      <nav>
        {tabs.map((name) => (
          <button key={name} className={tab === name ? "active" : "plain"} onClick={() => setTab(name)}>
            {name}
          </button>
        ))}
      </nav>
      {tab === "All tools" && <ToolList isAdmin={me.role === "admin"} />}
      {tab === "My listings" && (
        <>
          <ToolForm />
          <ToolList mineOnly isAdmin={me.role === "admin"} />
        </>
      )}
      {tab === "My requests" && <LoanList mode="borrower" />}
      {tab === "Incoming requests" && <LoanList mode="owner" />}
      {tab === "Admin" && <AdminPanel />}
    </>
  );
}
