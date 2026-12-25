"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { CircleCheck, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { Button, ErrorNotice, Select, TextArea, TextField } from "@/components/form";
import { useSession } from "@/features/auth/api";
import { request } from "@/lib/browser-api";
import { contactFields, optionalText } from "@/lib/fields";
import { dateTime, kitchenDay, phoneNumber } from "@/lib/format";
import { callback, REASON_NAMES, REASONS, type Reason } from "./api";
import { useContact } from "./contact-provider";
import { describeHours, hoursOn, plainTime } from "./hours";

const schema = z.object({
  name: contactFields.name,
  phone: contactFields.phone,
  reason: z.enum(REASONS),
  date: z.string().min(1, "Choose a day."),
  time: z.string().min(1, "Choose a time."),
  message: optionalText(1000),
  /** Hidden from people; bots fill it in. */
  website: z.string(),
});

/** Asks staff to phone the visitor. Nobody is called automatically. */
export function CallbackDialog({ initialReason, initialMessage = "", onClose }: { initialReason: Reason; initialMessage?: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { callbacks, hours } = useContact();
  const user = useSession().data?.user;
  useEffect(() => {
    // The browser keeps focus inside, closes on Escape and returns focus to the button.
    dialog.current?.showModal();
  }, []);

  const { register, handleSubmit, formState, control } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: user?.name ?? "", phone: user?.phone?.replace(/^\+91/, "") ?? "", reason: initialReason, date: "", time: "", message: initialMessage, website: "" },
  });
  const { errors } = formState;
  const attempt = useRef({ body: "", key: "" });
  const send = useMutation({
    mutationFn: (values: z.output<typeof schema>) => {
      const body = JSON.stringify(values);
      if (attempt.current.body !== body) attempt.current = { body, key: crypto.randomUUID() };
      return request(callback, "POST", "/callbacks", { ...values, idempotencyKey: attempt.current.key });
    },
  });
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (send.isSuccess) heading.current?.focus();
  }, [send.isSuccess]);

  const date = useWatch({ control, name: "date" });
  const day = hours && date ? hoursOn(hours, date) : undefined;
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-xl overflow-y-auto overscroll-contain rounded-lg bg-cream text-charcoal shadow-lg backdrop:bg-charcoal/60"
    >
      <div className="p-5 sm:p-8">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} ref={heading} tabIndex={-1} className="text-3xl text-green outline-none">
            {send.data ? "We have your request" : "Request a callback"}
          </h2>
          <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="-mt-1 -mr-2 grid size-12 shrink-0 place-items-center rounded-md hover:bg-sand">
            <X aria-hidden />
          </button>
        </div>
        {send.data ? (
          <div className="space-y-5 text-lg">
            <p className="flex gap-3">
              <CircleCheck aria-hidden className="mt-0.5 shrink-0 text-green" />
              <span>
                Thank you, {send.data.name}. One of us will try to call {phoneNumber(send.data.phone)} around <strong className="font-semibold">{dateTime(send.data.preferredAt)}</strong>.
              </span>
            </p>
            <Button onClick={() => dialog.current?.close()}>Done</Button>
          </div>
        ) : (
          <form noValidate className="grid gap-5 sm:grid-cols-2" onSubmit={(event) => void handleSubmit((values) => send.mutate(values))(event)}>
            <div className="sm:col-span-2">
              <p>Tell us when to ring you, and one of us will call.</p>
              {hours && <p className="mt-1 text-muted">We answer {describeHours(hours).join("; ")}.</p>}
            </div>
            <TextField label="Your name" autoComplete="name" error={errors.name?.message} {...register("name")} />
            <TextField label="Mobile number" type="tel" autoComplete="tel-national" error={errors.phone?.message} {...register("phone")} />
            <Select className="sm:col-span-2" label="What is it about?" error={errors.reason?.message} {...register("reason")}>
              {REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {REASON_NAMES[reason]}
                </option>
              ))}
            </Select>
            <TextField label="Day" type="date" min={kitchenDay()} max={kitchenDay(callbacks.daysAhead)} error={errors.date?.message} {...register("date")} />
            <TextField
              label="Time"
              type="time"
              hint={day === undefined ? undefined : day ? `${plainTime(day.start)} to ${plainTime(day.end)}` : "We are closed on this day."}
              error={errors.time?.message}
              {...register("time")}
            />
            <TextArea className="sm:col-span-2" label="Message (optional)" rows={3} error={errors.message?.message} {...register("message")} />
            <div aria-hidden className="absolute -left-[999rem]">
              <label>
                Leave this empty
                <input tabIndex={-1} autoComplete="off" {...register("website")} />
              </label>
            </div>
            <div className="empty:hidden sm:col-span-2">
              <ErrorNotice error={send.error} />
            </div>
            <Button type="submit" busy={send.isPending} className="sm:col-span-2">
              Request a callback
            </Button>
          </form>
        )}
      </div>
    </dialog>
  );
}
