"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { z } from "zod";
import { Button, Checkbox, ErrorNotice, TextArea, TextField } from "@/components/form";
import { TextLink } from "@/components/section";
import { useSession } from "@/features/auth/api";
import { request } from "@/lib/browser-api";
import { dateTime } from "@/lib/format";
import { adminPath } from "@/lib/navigation";
import { AdminTitle } from "./admin-shell";
import { useChange } from "./api";
import { ListFilter, Pager, toQuery } from "./list-parts";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { RowsSkeleton } from "./skeletons";

const CHANNELS = ["WHATSAPP", "EMAIL", "SMS"] as const;
type Channel = (typeof CHANNELS)[number];
const CHANNEL_NAMES: Record<Channel, string> = { WHATSAPP: "WhatsApp", EMAIL: "Email", SMS: "SMS" };
const STATUSES = ["QUEUED", "SENT", "DELIVERED", "FAILED"] as const;
const STATUS_NAMES: Record<(typeof STATUSES)[number], string> = { QUEUED: "Waiting to be sent", SENT: "Sent, not yet confirmed", DELIVERED: "Delivered", FAILED: "Failed" };

const message = z.object({
  id: z.string(),
  title: z.string(),
  channel: z.enum(CHANNELS),
  recipient: z.string(),
  reference: z.string().nullable(),
  status: z.enum(STATUSES),
  isLogged: z.boolean(),
  attempts: z.number(),
  error: z.string().nullable(),
  text: z.string(),
  at: z.string(),
});
const list = z.object({ page: z.number(), pageSize: z.number(), total: z.number(), notifications: z.array(message) });

export function MessagesPage() {
  const [filter, setFilter] = useState({ status: "", search: "", page: "1" });
  const queryClient = useQueryClient();
  const session = useSession();
  const query = useQuery({ queryKey: ["admin", "messages", filter], queryFn: () => request(list, "GET", `/admin/notifications?${toQuery(filter)}`), refetchInterval: 30_000 });
  const retry = useMutation({ mutationFn: (id: string) => request(message, "POST", `/admin/notifications/${id}/retry`), onSettled: () => queryClient.invalidateQueries({ queryKey: ["admin", "messages"] }) });
  const isOwner = !!session.data?.user && session.data.user.role !== "STAFF";
  return (
    <>
      <AdminTitle title="Messages">
        <p>What the website has sent by itself, and what became of it.</p>
      </AdminTitle>
      {isOwner && (
        <p className="mb-8">
          <TextLink href="/admin/messages/wording">Change the wording, or turn messages on and off</TextLink>
        </p>
      )}
      <ListFilter filter={filter} statuses={STATUS_NAMES} searchLabel="Number, phone or email" onChange={setFilter} />
      <LoadState query={query} label="messages">
        <RowsSkeleton />
      </LoadState>
      <ErrorNotice error={retry.error} />
      {query.data?.notifications.length === 0 && <p className="text-lg">No messages match.</p>}
      <ul className="divide-y divide-line">
        {query.data?.notifications.map((n) => (
          <li key={n.id} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[1.4fr_1.4fr_1fr]">
            <div>
              <p className="text-lg font-semibold">{n.title}</p>
              {n.reference && (
                <Link href={adminPath(n.reference)} className="text-green hover:underline">
                  {n.reference}
                </Link>
              )}
            </div>
            <div>
              <p className="break-words">
                {CHANNEL_NAMES[n.channel]} to {n.recipient}
              </p>
              <details>
                <summary className="cursor-pointer text-muted">Read it</summary>
                <p className="mt-2 whitespace-pre-line break-words">{n.text}</p>
              </details>
            </div>
            <div>
              <p className="font-semibold text-terracotta">{n.isLogged ? "Development only: not sent to anyone" : STATUS_NAMES[n.status]}</p>
              <p className="text-muted">{dateTime(n.at)}</p>
              {n.error && <p className="break-words">{n.error}</p>}
              {isOwner && n.status === "FAILED" && (
                <Button variant="secondary" className="mt-2" aria-label={`Send again: ${n.title} to ${n.recipient}`} busy={retry.isPending && retry.variables === n.id} onClick={() => retry.mutate(n.id)}>
                  Send again
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {query.data && <Pager {...query.data} onChange={(page) => setFilter({ ...filter, page: String(page) })} />}
    </>
  );
}

const template = z.object({ channel: z.enum(CHANNELS), subject: z.string(), body: z.string(), providerTemplateId: z.string().nullable(), isActive: z.boolean(), isChanged: z.boolean() });
const event = z.object({ event: z.string(), title: z.string(), variables: z.array(z.string()), templates: z.array(template) });
const templates = z.object({ channels: z.array(z.object({ channel: z.enum(CHANNELS), mode: z.enum(["LIVE", "LOG", "OFF"]) })), events: z.array(event) });
type Template = z.output<typeof template>;
type Event = z.output<typeof event>;

const KEY = ["admin", "messages", "templates"];
const MODES = { LIVE: "connected", LOG: "development only, nothing is sent", OFF: "not connected, so nothing is sent" };

export function WordingPage() {
  const query = useQuery({ queryKey: KEY, queryFn: () => request(templates, "GET", "/admin/notifications/templates") });
  if (!query.data) {
    return (
      <>
        <TextLink href="/admin/messages">All messages</TextLink>
        <AdminTitle title="Wording of messages" />
        <LoadState query={query} label="the wording of messages">
          <SimpleRowsSkeleton />
        </LoadState>
      </>
    );
  }
  const { channels, events } = query.data;
  return (
    <>
      <TextLink href="/admin/messages">All messages</TextLink>
      <AdminTitle title="Wording of messages">
        <p>Words in double braces, such as {"{{name}}"}, are filled in for each customer. A line is left out when it has nothing to show.</p>
      </AdminTitle>
      <section className="mb-10 max-w-3xl space-y-3 rounded-lg bg-sand p-6">
        <h2 className="text-2xl text-green">Channels</h2>
        <ul className="space-y-1 text-lg">
          {channels.map(({ channel, mode }) => (
            <li key={channel}>
              {CHANNEL_NAMES[channel]}: <strong className="font-semibold">{MODES[mode]}</strong>
            </li>
          ))}
        </ul>
        <p>WhatsApp and SMS providers only send wording they have approved. Submit the same text there, then enter the name or id they give you. Until then that message is not sent.</p>
      </section>
      <ul className="max-w-3xl divide-y divide-line border-y border-line">
        {events.map((e) => (
          <li key={e.event}>
            <details className="py-4">
              <summary className="cursor-pointer text-xl text-green">{e.title}</summary>
              <div className="mt-4 space-y-8">
                <p className="text-muted">You can use: {e.variables.map((name) => `{{${name}}}`).join(" ")}</p>
                {e.templates.map((t) => (
                  <TemplateForm key={`${t.channel} ${JSON.stringify(t)}`} event={e} template={t} />
                ))}
              </div>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}

function TemplateForm({ event: { event, title }, template: saved }: { event: Event; template: Template }) {
  const [draft, setDraft] = useState(saved);
  const save = useChange(templates, KEY);
  const { channel } = saved;
  const path = `/admin/notifications/templates/${event}/${channel}` as const;
  return (
    <form
      aria-label={`${title}, ${CHANNEL_NAMES[channel]}`}
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const { subject, body, providerTemplateId, isActive } = draft;
        save.mutate({ method: "PUT", path, body: { body, isActive, ...(channel === "EMAIL" ? { subject } : { providerTemplateId: providerTemplateId ?? "" }) } });
      }}
    >
      <h3 className="text-lg font-semibold">{CHANNEL_NAMES[channel]}</h3>
      <Checkbox label="Send this message" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
      {channel === "EMAIL" ? (
        <TextField label="Subject" maxLength={200} value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} />
      ) : (
        <TextField
          label={channel === "WHATSAPP" ? "Name of the approved WhatsApp template" : "MSG91 flow id"}
          hint={channel === "WHATSAPP" ? "Number the variables there in the order they first appear here." : "Give the variables there the same names as here."}
          value={draft.providerTemplateId ?? ""}
          onChange={(e) => setDraft({ ...draft, providerTemplateId: e.target.value.trim() })}
        />
      )}
      <TextArea label="Text" rows={6} required maxLength={1000} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={JSON.stringify(draft) === JSON.stringify(saved) || !draft.body.trim()} busy={save.isPending}>
          Save
        </Button>
        {saved.isChanged && (
          <Button variant="secondary" busy={save.isPending} onClick={() => save.mutate({ method: "DELETE", path })}>
            Back to standard
          </Button>
        )}
      </div>
      <ErrorNotice error={save.error} />
    </form>
  );
}
