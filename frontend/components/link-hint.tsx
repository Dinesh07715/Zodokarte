"use client";

import { useLinkStatus } from "next/link";

/** For inside a link: a thin line along the bottom while the page it leads to is still on its way. Quick ones never show it. */
export const LinkHint = () => useLinkStatus().pending && <span aria-hidden data-link-hint className="skeleton appear-late pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-spice" />;
