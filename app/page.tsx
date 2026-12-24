"use client";

import { SignInButton, UserButton } from "@clerk/nextjs";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Dashboard } from "./components/Dashboard";

export default function Home() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  return (
    <main>
      <header>
        <div>
          <h1>LendLoop</h1>
          <p>Borrow what you need. Lend what you don&apos;t.</p>
        </div>
        {isAuthenticated ? (
          <UserButton />
        ) : (
          !isLoading && (
            <SignInButton mode="modal">
              <button>Sign in to lend or borrow</button>
            </SignInButton>
          )
        )}
      </header>
      {isLoading ? <p>Loading…</p> : isAuthenticated ? <Dashboard /> : <PublicList />}
    </main>
  );
}

function PublicList() {
  const tools = useQuery(api.tools.listPublic);
  if (!tools) return <p>Loading…</p>;
  return (
    <section>
      <h2>Available now</h2>
      {tools.length === 0 && <p>No tools listed yet. Sign in and be the first.</p>}
      <ul className="grid">
        {tools.map((tool, i) => (
          <li key={i} className="card">
            <strong>{tool.name}</strong>
            <span className="tag">{tool.category}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
