"use client";

import { useMutation, useQuery } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { useAction } from "./useAction";

type Loan = FunctionReturnType<typeof api.loans.incoming>[number];
type Mode = "borrower" | "owner" | "admin";

function ago(at: number) {
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const minutes = Math.round((at - Date.now()) / 60_000);
  if (Math.abs(minutes) < 60) return format.format(minutes, "minute");
  if (Math.abs(minutes) < 1440) return format.format(Math.round(minutes / 60), "hour");
  return format.format(Math.round(minutes / 1440), "day");
}

export function LoanList({ mode }: { mode: Mode }) {
  const source = mode === "borrower" ? api.loans.myRequests : mode === "owner" ? api.loans.incoming : api.loans.all;
  const loans = useQuery(source);
  if (!loans) return <p>Loading…</p>;
  if (loans.length === 0) return <p>No loans yet.</p>;
  return (
    <ul className="grid">
      {loans.map((loan) => (
        <LoanCard key={loan._id} loan={loan} mode={mode} />
      ))}
    </ul>
  );
}

function LoanCard({ loan, mode }: { loan: Loan; mode: Mode }) {
  const respond = useMutation(api.loans.respond);
  const cancel = useMutation(api.loans.cancel);
  const markReturned = useMutation(api.loans.markReturned);
  const { run, busy, error } = useAction();
  return (
    <li className="card">
      <strong>{loan.toolName}</strong>
      <span className={`badge ${loan.overdue ? "warn" : "ok"}`}>{loan.overdue ? "overdue" : loan.status}</span>
      <small>
        {loan.startDate} to {loan.endDate}
      </small>
      <small>
        {mode !== "owner" && `Lender: ${loan.ownerName} `}
        {mode !== "borrower" && `Borrower: ${loan.borrowerName}`}
      </small>
      {loan.activity.map((a, i) => (
        <small key={i} className="activity">
          {a.kind === "reminder" ? "Reminder" : "Notification"} {a.status} {ago(a.at)}
        </small>
      ))}
      <div className="row">
        {mode === "owner" && loan.status === "requested" && (
          <>
            <button disabled={busy} onClick={() => run(() => respond({ loanId: loan._id, approve: true }))}>
              Approve
            </button>
            <button className="plain" disabled={busy} onClick={() => run(() => respond({ loanId: loan._id, approve: false }))}>
              Decline
            </button>
          </>
        )}
        {mode === "owner" && loan.status === "approved" && (
          <button disabled={busy} onClick={() => run(() => markReturned({ loanId: loan._id }))}>
            Mark as returned
          </button>
        )}
        {mode === "borrower" && loan.status === "requested" && (
          <button className="plain" disabled={busy} onClick={() => run(() => cancel({ loanId: loan._id }))}>
            Cancel request
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </li>
  );
}
