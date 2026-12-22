import type { ReservationReceiptDto } from "@carebasket/contracts/pharmacy";
import type { QuoteSnapshot } from "./write-window-client.ts";

export interface DomElementLike {
  className: string; textContent: string | null; value?: string; disabled?: boolean;
  setAttribute: (name: string, value: string) => void;
  appendChild: (child: DomElementLike) => DomElementLike;
  addEventListener: (event: string, listener: (ev?: { preventDefault?: () => void }) => void) => void;
  replaceChildren?: (...nodes: DomElementLike[]) => void; firstChild?: DomElementLike | null; removeChild?: (child: DomElementLike) => void;
}
export interface DomDocumentLike { createElement: (tag: string) => DomElementLike; }
export interface WriteWindowViewCallbacks { onConfirm: (pin: string, initials: string | null) => void; onCancel: () => void; onCheckStatus: () => void; onDone: () => void; }
export function formatUsd(cents: number): string { return `$${(cents / 100).toFixed(2)}`; }

export class WriteWindowView {
  private readonly doc: DomDocumentLike; private readonly root: DomElementLike; private readonly cb: WriteWindowViewCallbacks;
  constructor(doc: DomDocumentLike, root: DomElementLike, cb: WriteWindowViewCallbacks) { this.doc = doc; this.root = root; this.cb = cb; }

  private el(tag: string, cls?: string, text?: string, attrs?: Record<string, string>): DomElementLike {
    const node = this.doc.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  }
  private mount(card: DomElementLike): void {
    if (this.root.replaceChildren) this.root.replaceChildren(card);
    else { while (this.root.firstChild && this.root.removeChild) this.root.removeChild(this.root.firstChild); this.root.appendChild(card); }
  }
  private btn(label: string, cls: string, disabled: boolean, onClick?: () => void, type = "button"): DomElementLike {
    const b = this.el("button", cls, label, { type }); b.disabled = disabled;
    if (onClick) b.addEventListener("click", onClick);
    return b;
  }
  private field(label: string, attrs: Record<string, string>): { wrap: DomElementLike; input: DomElementLike } {
    const wrap = this.el("label", "gl-field");
    wrap.appendChild(this.el("span", undefined, label));
    const input = this.el("input", undefined, undefined, attrs);
    wrap.appendChild(input);
    return { wrap, input };
  }

  renderLoading(message = "Loading GreenLeaf NADAC + $4.00 quote..."): void {
    const card = this.el("section", "gl-card");
    card.appendChild(this.el("h1", "gl-title", "GreenLeaf 24-Hour Pickup Hold"));
    card.appendChild(this.el("p", "gl-muted", message));
    this.mount(card);
  }
  renderQuoteForm(quote: QuoteSnapshot, opts: { submitting?: boolean; error?: string } = {}): void {
    const card = this.el("section", "gl-card");
    card.appendChild(this.el("h1", "gl-title", "Confirm 24-Hour Pickup Hold"));
    card.appendChild(this.el("p", "gl-muted", "Transparent cost-plus quote (NADAC + $4.00 dispensing fee per medication)."));
    const list = this.el("ul", "gl-list");
    for (const line of quote.lines) {
      const li = this.el("li");
      li.appendChild(this.el("span", undefined, `${line.displayName} (${line.quantity} ct)`));
      li.appendChild(this.el("strong", undefined, line.inStock ? formatUsd(line.lineTotalCents) : "Out of stock"));
      list.appendChild(li);
    }
    const tot = this.el("li");
    tot.appendChild(this.el("strong", undefined, "Locked Pickup Total")); tot.appendChild(this.el("strong", undefined, formatUsd(quote.totalCents)));
    list.appendChild(tot); card.appendChild(list);
    const form = this.el("form");
    const pin = this.field("Choose 4-Digit Pickup PIN (required)", { type: "password", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "4", pattern: "[0-9]{4}", required: "true", "data-field": "pin" });
    const init = this.field("Optional Counter Initials (2-3 letters)", { type: "text", autocomplete: "off", maxlength: "3", "data-field": "initials" });
    form.appendChild(pin.wrap); form.appendChild(init.wrap);
    if (opts.error) form.appendChild(this.el("p", "gl-error", opts.error, { role: "alert" }));
    const actions = this.el("div", "gl-actions");
    actions.appendChild(this.btn(opts.submitting ? "Reserving..." : "Confirm 24-Hour Hold", "gl-btn gl-btn-primary", Boolean(opts.submitting) || quote.lines.some((l) => !l.inStock), undefined, "submit"));
    actions.appendChild(this.btn("Cancel", "gl-btn", Boolean(opts.submitting), () => this.cb.onCancel()));
    form.appendChild(actions);
    form.addEventListener("submit", (ev) => { ev?.preventDefault?.(); this.cb.onConfirm((pin.input.value ?? "").trim(), (init.input.value ?? "").trim().toUpperCase() || null); });
    card.appendChild(form); this.mount(card);
  }
  renderUnknownOutcome(clientAttemptId: string, message: string, checking = false): void {
    const card = this.el("section", "gl-card");
    card.appendChild(this.el("h1", "gl-title", "Hold Status Needs Verification"));
    card.appendChild(this.el("p", "gl-muted", message)); card.appendChild(this.el("p", "gl-muted", `Attempt Reference: ${clientAttemptId}`));
    const actions = this.el("div", "gl-actions");
    actions.appendChild(this.btn(checking ? "Checking Hold Status..." : "Check Hold Status", "gl-btn gl-btn-primary", checking, () => this.cb.onCheckStatus()));
    actions.appendChild(this.btn("Close Window", "gl-btn", false, () => this.cb.onDone()));
    card.appendChild(actions); this.mount(card);
  }
  renderReceipt(receipt: ReservationReceiptDto): void {
    const card = this.el("section", "gl-card");
    card.appendChild(this.el("h1", "gl-title", "24-Hour Pickup Hold Confirmed"));
    card.appendChild(this.el("p", "gl-muted", `Full Claim Code: ${receipt.reservationCode}`));
    card.appendChild(this.el("p", "gl-muted", `Public Board Code: ${receipt.maskedCode}`));
    card.appendChild(this.el("p", "gl-muted", `Locked Total: ${formatUsd(receipt.lockedTotalCents)}`));
    card.appendChild(this.btn("Return to CareBasket", "gl-btn gl-btn-primary", false, () => this.cb.onDone()));
    this.mount(card);
  }
  renderError(title: string, message: string): void {
    const card = this.el("section", "gl-card");
    card.appendChild(this.el("h1", "gl-title", title)); card.appendChild(this.el("p", "gl-error", message, { role: "alert" }));
    this.mount(card);
  }
}
