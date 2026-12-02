"use client";

import { useEffect } from "react";

export function ScreenTitle({ title }: { title: string }) {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = title;
    return () => {
      if (document.title === title) document.title = previousTitle;
    };
  }, [title]);
  return null;
}
