"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, ErrorNotice, Select, TextField } from "@/components/form";
import { useSession } from "@/features/auth/api";
import { request, send } from "@/lib/browser-api";
import { dateTime } from "@/lib/format";
import { AdminTitle, ROLE_NAMES } from "./admin-shell";
import { STAFF_ROLES, staffList, useChange, type StaffMember } from "./api";
import { DeleteButton } from "./delete-button";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";

const KEY = ["admin", "staff"];
const MIN_PASSWORD = 12;

export function StaffPage() {
  const me = useSession().data?.user;
  const query = useQuery({ queryKey: KEY, queryFn: () => request(staffList, "GET", "/admin/staff"), enabled: me?.role === "SUPER_ADMIN" });
  if (me && me.role !== "SUPER_ADMIN") return <AdminTitle title="Staff"><p>Only a super admin can see who has access.</p></AdminTitle>;
  return (
    <div className="max-w-4xl">
      <AdminTitle title="Staff">
        <p>Who may use these pages. Nobody can register by themselves.</p>
      </AdminTitle>
      <dl className="mb-10 grid gap-x-4 gap-y-2 rounded-lg bg-sand p-6 sm:grid-cols-[8rem_1fr]">
        <dt className="font-semibold">Staff</dt>
        <dd>Sees bookings, orders, payments, stock, dates, the daily menu and customers, and prints orders for the kitchen. Changes nothing, and sees no totals of revenue.</dd>
        <dt className="font-semibold">Admin</dt>
        <dd>Sees all of that and changes it: accepts orders, and looks after menus, prices, offers, dates, refunds, reports and settings.</dd>
        <dt className="font-semibold">Super admin</dt>
        <dd>All of that, and this page.</dd>
      </dl>
      <LoadState query={query} label="staff">
        <SimpleRowsSkeleton />
      </LoadState>
      <ul className="divide-y divide-line">{query.data?.map((person) => <Person key={`${person.id} ${person.role} ${person.status}`} person={person} isMe={person.email === me?.email} />)}</ul>
      <NewPerson />
    </div>
  );
}

function RoleSelect({ value, onChange, label = "Role" }: { value: string; onChange: (role: StaffMember["role"]) => void; label?: string }) {
  return (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value as StaffMember["role"])}>
      {STAFF_ROLES.map((role) => (
        <option key={role} value={role}>
          {ROLE_NAMES[role]}
        </option>
      ))}
    </Select>
  );
}

function Person({ person, isMe }: { person: StaffMember; isMe: boolean }) {
  const change = useChange(staffList, KEY);
  const [role, setRole] = useState(person.role);
  const [isResetting, setIsResetting] = useState(false);
  const save = (body: object) => change.mutate({ method: "PATCH", path: `/admin/staff/${person.id}`, body: { role: person.role, status: person.status, ...body } });
  const isSuspended = person.status === "SUSPENDED";
  return (
    <li className="space-y-4 py-5">
      <div>
        <h2 className="text-xl text-green">
          {person.name ?? person.email} {isMe && "(you)"}
        </h2>
        <p className="break-words">
          {person.email}, {ROLE_NAMES[person.role].toLowerCase()}
          {isSuspended && <strong className="font-semibold text-terracotta">, suspended</strong>}
        </p>
        <p className="text-muted">{person.lastSignIn ? `Last signed in ${dateTime(person.lastSignIn)}` : "Has not signed in yet"}</p>
      </div>
      {!isMe && (
        <div className="flex flex-wrap items-end gap-3">
          <RoleSelect label={`Role of ${person.name ?? person.email}`} value={role} onChange={setRole} />
          {role !== person.role && (
            <Button busy={change.isPending} onClick={() => save({ role })}>
              Save role
            </Button>
          )}
          <Button variant="secondary" busy={change.isPending} onClick={() => save({ status: isSuspended ? "ACTIVE" : "SUSPENDED" })}>
            {isSuspended ? "Let in again" : "Suspend"}
          </Button>
          {!isResetting && (
            <Button variant="secondary" onClick={() => setIsResetting(true)}>
              New password
            </Button>
          )}
          <DeleteButton name={person.name ?? person.email ?? "this account"} path={`/admin/staff/${person.id}`}>
            They are signed out at once and cannot come back in. What they did stays on record.
          </DeleteButton>
        </div>
      )}
      {isResetting && <ResetPassword person={person} onDone={() => setIsResetting(false)} />}
      <ErrorNotice error={change.error} />
    </li>
  );
}

function ResetPassword({ person, onDone }: { person: StaffMember; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const reset = useMutation({ mutationFn: () => send("POST", `/admin/staff/${person.id}/password`, { password }), onSuccess: () => setPassword("") });
  if (reset.isSuccess) {
    return (
      <p role="status" className="flex flex-wrap items-center gap-4 font-medium">
        The new password is set. Give it to them in person or by phone.
        <Button variant="secondary" onClick={onDone}>Close</Button>
      </p>
    );
  }
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        reset.mutate();
      }}
    >
      <TextField label={`New password for ${person.name ?? person.email}`} hint={`At least ${MIN_PASSWORD} characters. Signs them out everywhere.`} type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} />
      <Button type="submit" busy={reset.isPending}>
        Set password
      </Button>
      <Button variant="secondary" onClick={onDone}>
        Cancel
      </Button>
      <ErrorNotice error={reset.error} />
    </form>
  );
}

function NewPerson() {
  const add = useChange(staffList, KEY);
  const empty = { name: "", email: "", role: "STAFF", password: "" };
  const [draft, setDraft] = useState(empty);
  return (
    <form
      aria-label="Add a person"
      className="mt-12 grid gap-4 rounded-lg bg-sand p-6 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        add.mutate({ method: "POST", path: "/admin/staff", body: draft }, { onSuccess: () => setDraft(empty) });
      }}
    >
      <h2 className="text-2xl text-green sm:col-span-2">Add a person</h2>
      <TextField label="Name" required maxLength={100} autoComplete="off" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
      <TextField label="Email" type="email" required autoComplete="off" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
      <RoleSelect value={draft.role} onChange={(role) => setDraft({ ...draft, role })} />
      <TextField label="First password" hint={`At least ${MIN_PASSWORD} characters. Ask them to change it after signing in.`} type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={draft.password} onChange={(e) => setDraft({ ...draft, password: e.target.value })} />
      <Button type="submit" busy={add.isPending} className="sm:justify-self-start">
        Add person
      </Button>
      <div className="empty:hidden sm:col-span-2">
        <ErrorNotice error={add.error} />
      </div>
    </form>
  );
}

export function StaffProfilePage() {
  const user = useSession().data?.user;
  const empty = { current: "", password: "", again: "" };
  const [draft, setDraft] = useState(empty);
  const change = useMutation({ mutationFn: () => send("POST", "/auth/staff/password", { current: draft.current, password: draft.password }), onSuccess: () => setDraft(empty) });
  const isDifferent = draft.again !== "" && draft.again !== draft.password;
  return (
    <div className="max-w-md">
      <AdminTitle title="My profile">
        <p className="break-words">
          {user?.email}, {user && user.role !== "CUSTOMER" && ROLE_NAMES[user.role].toLowerCase()}
        </p>
      </AdminTitle>
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.password === draft.again) change.mutate();
        }}
      >
        <h2 className="text-2xl text-green">Change my password</h2>
        <TextField label="Current password" type="password" autoComplete="current-password" required value={draft.current} onChange={(e) => setDraft({ ...draft, current: e.target.value })} />
        <TextField label="New password" hint={`At least ${MIN_PASSWORD} characters. Several words are easy to remember and hard to guess.`} type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={draft.password} onChange={(e) => setDraft({ ...draft, password: e.target.value })} />
        <TextField label="New password again" type="password" autoComplete="new-password" required value={draft.again} error={isDifferent ? "This is not the same password." : undefined} onChange={(e) => setDraft({ ...draft, again: e.target.value })} />
        <Button type="submit" busy={change.isPending} disabled={isDifferent}>
          Change password
        </Button>
        <ErrorNotice error={change.error} />
        {change.isSuccess && <p role="status" className="font-medium">Your password is changed. Other devices are signed out.</p>}
      </form>
    </div>
  );
}
