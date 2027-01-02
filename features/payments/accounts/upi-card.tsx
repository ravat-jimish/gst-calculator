"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { BrandMark } from "@/app/brand-mark";
import { brandName } from "@/lib/brand";
import { upiPaymentUri } from "./details";

export function UpiCard({
  businessName,
  upiId,
  onClose,
}: {
  businessName: string;
  upiId: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="workspace-dialog upi-print-dialog"
      onClose={onClose}
      aria-labelledby="upi-title"
    >
      <header className="workspace-dialog-heading">
        <h2 id="upi-title">UPI payment QR</h2>
        <button
          type="button"
          className="icon-button"
          aria-label="Close"
          onClick={onClose}
        >
          <X aria-hidden />
        </button>
      </header>
      <section className="upi-card">
        <div className="upi-brand">
          <BrandMark />
          {brandName}
        </div>
        <h3>{businessName}</h3>
        <p>Scan to pay with any UPI app</p>
        <QRCodeSVG
          value={upiPaymentUri(upiId, businessName)}
          size={300}
          marginSize={4}
          level="M"
          bgColor="#ffffff"
          fgColor="#000000"
          title={"Pay " + businessName + " via UPI"}
        />
        <p className="upi-address">{upiId}</p>
      </section>
      <button
        type="button"
        className="button-with-icon"
        onClick={() => window.print()}
      >
        <Printer aria-hidden /> Print / Save as PDF
      </button>
    </dialog>,
    document.body,
  );
}
