"use client";

import { useEffect, useState } from "react";

const two = (n) => String(n).padStart(2, "0");

// The day a run happened where the reader is. LiveSplit stores UTC, which puts an
// evening run in America on the next day. The page is built ahead of time with no
// known time zone, so it starts from the UTC day and changes once in the browser.
export default function Day({ at }) {
  const [day, setDay] = useState(at.slice(0, 10));
  useEffect(() => {
    const d = new Date(at);
    setDay(Number.isNaN(d.getTime()) ? at.slice(0, 10) : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`);
  }, [at]);
  return day;
}
