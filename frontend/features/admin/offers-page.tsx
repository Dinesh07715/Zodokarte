"use client";

import Image from "next/image";
import { useState } from "react";
import { Button, Checkbox, ErrorNotice, Select, TextArea, TextField } from "@/components/form";
import { LoadState } from "@/components/loading";
import { SimpleRowsSkeleton } from "@/components/skeletons";
import { offers, type Offer } from "@/features/settings/schemas";
import { AdminTitle } from "./admin-shell";
import { PhotoField } from "./photo-field";
import { useDraft } from "./use-draft";
import { TOO_OLD, useSetting } from "./use-setting";

type Setting = ReturnType<typeof useSetting<typeof offers>>;

export function OffersPage() {
  const setting = useSetting("website.offers", offers);
  /** The offer being changed, or "new". */
  const place = useDraft<{ open: string | null }>("offers-open", { open: null });
  const { open } = place.draft;
  const setOpen = (id: string | null) => place.setDraft({ open: id });
  const list = setting.value;
  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-x-4 mb-8">
        <AdminTitle title="Offers">
          <p>Customers see them on the home page: moving at the top, and in a window when they open the website. An offer only tells them. It does not change your prices; change those under Menus or Products.</p>
        </AdminTitle>
        {list && open !== "new" && <Button onClick={() => setOpen("new")}>Add offer</Button>}
      </div>
      <LoadState query={setting.query} label="offers">
        <SimpleRowsSkeleton count={3} withButton />
      </LoadState>
      {setting.query.data && !list && <p className="text-lg">{TOO_OLD}</p>}
      {list && open === "new" && (
        <div className="mb-8 rounded-lg bg-sand p-6">
          <h2 className="mb-4 text-2xl text-green">New offer</h2>
          <OfferForm setting={setting} list={list} onClose={() => setOpen(null)} />
        </div>
      )}
      {list?.length === 0 && open !== "new" && <p className="text-lg">No offers yet.</p>}
      <ul className="divide-y divide-line">
        {list?.map((offer) => (
          <li key={offer.id} className="py-4">
            {open === offer.id ? (
              <OfferForm offer={offer} setting={setting} list={list} onClose={() => setOpen(null)} />
            ) : (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                {offer.imageUrl && <Image src={offer.imageUrl} alt="" width={96} height={72} className="h-18 w-24 rounded-md object-cover" />}
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-lg font-medium">{offer.title}</p>
                  {offer.text && <p>{offer.text}</p>}
                  <p className={offer.isActive ? "text-muted" : "font-semibold text-terracotta"}>{offer.isActive ? "On the website" : "Hidden"}</p>
                </div>
                <Button variant="secondary" aria-label={`Change ${offer.title}`} onClick={() => setOpen(offer.id)}>
                  Change
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function OfferForm({ offer, list, setting, onClose }: { offer?: Offer; list: Offer[]; setting: Setting; onClose: () => void }) {
  const { draft, setDraft, forget, notice } = useDraft(`offer-${offer?.id ?? "new"}`, { title: offer?.title ?? "", text: offer?.text ?? "", imageUrl: offer?.imageUrl ?? "", link: offer?.link ?? "", isActive: offer?.isActive ?? true });
  const [isSure, setIsSure] = useState(false);
  const close = () => {
    forget();
    onClose();
  };
  return (
    <form
      aria-label={offer ? `Change ${offer.title}` : "New offer"}
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        const saved: Offer = { ...draft, id: offer?.id ?? crypto.randomUUID(), imageUrl: draft.imageUrl || null, link: (draft.link || null) as Offer["link"] };
        setting.save(offer ? list.map((one) => (one.id === offer.id ? saved : one)) : [saved, ...list], { onSuccess: close });
      }}
    >
      {notice}
      <TextField label="Title" hint="Such as “Diwali offer: 10% off”" required maxLength={100} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
      <TextArea label="More about it (optional)" rows={3} maxLength={500} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
      <PhotoField label="Photograph or poster (optional)" folder="site" value={draft.imageUrl} onChange={(imageUrl) => setDraft((now) => ({ ...now, imageUrl }))} />
      <Select label="Button" value={draft.link} onChange={(e) => setDraft({ ...draft, link: e.target.value as typeof draft.link })}>
        <option value="">No button</option>
        <option value="/catering">Leads to catering</option>
        <option value="/snacks">Leads to snacks</option>
      </Select>
      <Checkbox label="Shown on the website" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={setting.isSaving}>
          {offer ? "Save offer" : "Add offer"}
        </Button>
        <Button variant="secondary" onClick={close}>
          Close
        </Button>
        {offer && (
          <Button variant="danger" busy={setting.isSaving} onClick={() => (isSure ? setting.save(list.filter(({ id }) => id !== offer.id), { onSuccess: close }) : setIsSure(true))}>
            {isSure ? "Yes, delete it" : "Delete"}
          </Button>
        )}
      </div>
      <ErrorNotice error={setting.error} />
    </form>
  );
}
