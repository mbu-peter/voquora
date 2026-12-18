"use client";

import { ComponentProps, useEffect, useRef } from "react";

import { FormBuilder } from "@/components/forms/form-builder";

export function Studio(props: ComponentProps<typeof FormBuilder>) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-label="Form studio"
      // Escape would silently lose work, so ask first. Events from the nested preview are ignored.
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (window.confirm("Close the studio and lose unsaved changes?")) props.onCancel();
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none p-0 transition duration-300 starting:open:scale-95 starting:open:opacity-0"
    >
      <FormBuilder {...props} onCancel={() => window.confirm("Close the studio and lose unsaved changes?") && props.onCancel()} />
    </dialog>
  );
}
