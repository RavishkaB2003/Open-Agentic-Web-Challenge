// @ui-harness
import React, { useEffect, useState } from "react";
import { submitPickupHold } from "../api-adapter";
import { StatusBadge } from "../primitives";
import type { HarnessState } from "./CareBasketWorkspace";

export type GreenLeafModal = "none" | "confirm" | "receipt" | "stock-updated";

export function PickupHoldDialogs(props: {
  modal: GreenLeafModal; state?: HarnessState; offline?: boolean; simulateConflict?: boolean;
  onChangeModal: (next: GreenLeafModal) => void;
}) {
  const [pin, setPin] = useState("4829");
  const [showPin, setShowPin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [claimCode, setClaimCode] = useState("GL-7K4M9P2X");
  useEffect(() => {
    if (props.modal === "none") return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") props.onChangeModal("none"); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [props.modal, props.onChangeModal]);
  if (props.modal === "none") return null;
  if (props.state === "permission-denied") {
    return (
      <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="Security Protection Notice">
        <div className="cb-modal cb-card-danger cb-stack" style={{ maxWidth: 460 }}>
          <div><StatusBadge tone="danger" label="Window Blocked for Your Safety" /></div>
          <h2 className="cb-h2">Open Directly in GreenLeaf Pharmacy</h2>
          <p style={{ margin: 0 }}>For your protection, pickup confirmation can only open in GreenLeaf Pharmacy&apos;s own window.</p>
          <div><button type="button" className="cb-btn cb-btn-secondary" onClick={() => props.onChangeModal("none")}>Close Window</button></div>
        </div>
      </div>
    );
  }
  if (props.state === "empty") {
    return (
      <div className="cb-scrim" role="alertdialog" aria-modal="true" aria-label="No Medications Selected">
        <div className="cb-modal cb-stack" style={{ maxWidth: 460 }}>
          <h2 className="cb-h2">No Medications Selected</h2>
          <p className="cb-muted">No medications were included in this reservation request.</p>
          <div><button type="button" className="cb-btn cb-btn-secondary" onClick={() => props.onChangeModal("none")}>Close Window</button></div>
        </div>
      </div>
    );
