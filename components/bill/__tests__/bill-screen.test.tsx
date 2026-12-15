import { useState } from "react"
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest"
import { act, cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { Person, Receipt } from "@/lib/types"
import { applyOps, type Op, type Role } from "@/lib/split/ops"
import type { DispatchResult } from "@/lib/client/bill-sync"
import { BillScreen, type ReadyBill } from "../bill-screen"
import { adjustment, alex, bill, item, jo, sam } from "@/test/fixtures"

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

/** Holds a bill in state and applies ops with the real reducer, like a device-only bill. */
function Harness({ initial, role = "owner", me: initialMe = alex, isShared = false }: { initial: Receipt; role?: Role; me?: Person | null; isShared?: boolean }) {
  const [receipt, setReceipt] = useState(initial)
  const [me, setMe] = useState<Person | null>(initialMe)
  const dispatch = (...ops: Op[]): DispatchResult => {
    const result = applyOps(receipt, ops, { role, now: "2026-12-13T09:00:00.000Z" })
    if (!result.ok) return { ok: false, error: result.error.message, code: result.error.code }
    setReceipt(result.receipt)
    latest = result.receipt
    return { ok: true }
  }
  const ready: ReadyBill = {
    status: "ready",
    receipt,
    role,
    isShared,
    isLive: isShared,
    pendingCount: 0,
    dispatch,
    share: async () => "sharekey1234567890abcd",
    resetShareLink: async () => "newkey1234567890abcdef",
    refresh: async () => {},
  }
  return <BillScreen bill={ready} me={me} onSetMe={setMe} notify={(message, _tone, undo) => {
        notifications.push(message)
        lastUndo = undo
      }} />
}

let latest: Receipt
let notifications: string[] = []
let lastUndo: (() => void) | undefined

const dinner = () =>
  bill({
    people: [alex, sam, jo],
    lineItems: [
      item("pizza", 2400, { name: "Pizza" }),
      item("wine", 4000, { name: "Wine" }),
      item("beer", 2700, { name: "Beer", quantity: 3 }),
    ],
    adjustments: [adjustment("tip", 910, { method: "proportional" })],
  })

beforeEach(() => {
  notifications = []
  latest = dinner()
})
afterEach(cleanup)

const footerShare = () => screen.getByText("Your share").closest("button")!

describe("claiming items", () => {
  it("claims and unclaims with one tap, and the footer shows my share", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} />)

    await user.click(screen.getByRole("button", { name: "Claim Pizza" }))
    expect(screen.getByRole("button", { name: "Unclaim Pizza" }).getAttribute("aria-pressed")).toBe("true")
    expect(latest.lineItems[0].splitting?.portions).toEqual([{ personId: alex.id, portions: 1 }])
    // Pizza $24 + tip in proportion — but only Pizza is claimed, so Alex carries the tip for claimed items only.
    expect(footerShare().textContent).toContain("so far")

    await user.click(screen.getByRole("button", { name: "Unclaim Pizza" }))
    expect(latest.lineItems[0].splitting?.portions).toEqual([])
    expect(footerShare().textContent).toContain("$0.00")
  })

  it("without an identity, tapping an item opens the split editor instead", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} me={null} />)
    await user.click(screen.getByRole("button", { name: "Split Pizza" }))
    expect(await screen.findByRole("radiogroup", { name: "How to split" })).toBeTruthy()
  })

  it("splits a shared item evenly from the editor and shows everyone's amount", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} />)
    await user.click(screen.getByRole("button", { name: "Split options for Wine" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Everyone" }))
    expect(within(dialog).getByText("Split between 3 people")).toBeTruthy()
    // 4000 / 3 → 1334, 1333, 1333 with the cent going deterministically.
    expect(within(dialog).getAllByText(/\$13\.3[34]/)).toHaveLength(3)
    await user.click(within(dialog).getByRole("button", { name: "Save split" }))

    const wine = latest.lineItems.find((i) => i.id === "wine")!
    expect(wine.splitting?.method).toBe("shares")
    expect(wine.splitting?.portions).toHaveLength(3)
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("takes some of a multi-quantity item with the stepper", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} />)
    await user.click(screen.getByRole("button", { name: "Split options for Beer" }))
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByRole("radio", { name: "By count" }).getAttribute("aria-checked")).toBe("true")
    await user.click(within(dialog).getByRole("button", { name: "More Sam's quantity" }))
    await user.click(within(dialog).getByRole("button", { name: "More Sam's quantity" }))
    expect(within(dialog).getByText(/2 of 3 taken · \$9\.00 unclaimed/)).toBeTruthy()
    await user.click(within(dialog).getByRole("button", { name: "Save split" }))
    expect(latest.lineItems[2].splitting?.portions).toEqual([{ personId: sam.id, portions: 2 }])
    expect(screen.getByText("1 of 3 left")).toBeTruthy()
  })

  it("won't save exact amounts that add up to more than the item", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} />)
    await user.click(screen.getByRole("button", { name: "Split options for Pizza" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("radio", { name: "Amounts" }))
    await user.type(within(dialog).getByRole("textbox", { name: "Alex's amount" }), "20")
    await user.type(within(dialog).getByRole("textbox", { name: "Sam's amount" }), "10")
    expect(within(dialog).getByRole("alert").textContent).toMatch(/more than/i)
    expect(within(dialog).getByRole("button", { name: "Save split" }).hasAttribute("disabled")).toBe(true)
  })

  it("adds a person from the editor and they can be ticked straight away", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} />)
    await user.click(screen.getByRole("button", { name: "Split options for Pizza" }))
    const dialog = await screen.findByRole("dialog")
    await user.type(within(dialog).getByRole("textbox", { name: "New person's name" }), "Riley{Enter}")
    expect(latest.people.map((p) => p.name)).toContain("Riley")
    expect(within(dialog).getByRole("button", { name: /Riley/ })).toBeTruthy()
  })

  it("rejects a duplicate name, ignoring case", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} />)
    await user.click(screen.getByRole("button", { name: "Add person" }))
    await user.type(screen.getByRole("textbox", { name: "New person's name" }), "  sam {Enter}")
    expect(screen.getByRole("alert").textContent).toContain("Sam is already on this bill")
    expect(latest.people).toHaveLength(3)
  })
})

describe("roles", () => {
  it("guests get no Edit tab and can't choose who paid", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} role="guest" isShared />)
    expect(screen.queryByRole("tab", { name: "Edit" })).toBeNull()
    await user.click(screen.getByRole("tab", { name: /Summary/ }))
    expect(screen.queryByRole("radiogroup", { name: "Who paid the bill" })).toBeNull()
    expect(screen.getByText("not set yet")).toBeTruthy()
  })
})

describe("settling up", () => {
  const claimedDinner = () => {
    const result = applyOps(
      dinner(),
      [
        { type: "item.claim", itemId: "pizza", personId: alex.id, portions: 1 },
        { type: "item.claim", itemId: "wine", personId: sam.id, portions: 1 },
        { type: "item.claim", itemId: "beer", personId: jo.id, portions: 3 },
      ],
      { role: "owner", now: "" }
    )
    if (!result.ok) throw new Error(result.error.message)
    return result.receipt
  }

  it("records who paid, marks payments, and flags a share that grew after paying", async () => {
    const user = userEvent.setup()
    render(<Harness initial={claimedDinner()} />)
    expect(screen.getByText("All claimed")).toBeTruthy()
    await user.click(screen.getByRole("tab", { name: "Summary" }))

    await user.click(within(screen.getByRole("radiogroup", { name: "Who paid the bill" })).getByRole("radio", { name: /Alex/ }))
    expect(latest.metadata.paidBy).toBe(alex.id)
    expect(screen.getByText("paid the bill")).toBeTruthy()

    await user.click(screen.getByRole("button", { name: "Sam's breakdown" }))
    await user.click(screen.getByRole("button", { name: "Mark Sam as paid" }))
    expect(screen.getByText("paid")).toBeTruthy()
    const samPaid = latest.people.find((p) => p.id === sam.id)!.payment!.amountInCents

    // Sam now also shares the pizza: their share grows past what they paid.
    await user.click(screen.getByRole("tab", { name: "Items" }))
    await user.click(screen.getByRole("button", { name: "Split options for Pizza" }))
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: /Sam/ }))
    await user.click(within(dialog).getByRole("button", { name: "Save split" }))
    await user.click(screen.getByRole("tab", { name: "Summary" }))
    expect(screen.getByText(/\$\d+\.\d\d to go/)).toBeTruthy()
    expect(latest.people.find((p) => p.id === sam.id)!.payment!.amountInCents).toBe(samPaid)
  })

  it("asks who paid before offering to mark payments", async () => {
    const user = userEvent.setup()
    render(<Harness initial={claimedDinner()} />)
    await user.click(screen.getByRole("tab", { name: "Summary" }))
    expect(screen.getByText(/Pick who paid/)).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "Sam's breakdown" }))
    expect(screen.queryByRole("button", { name: "Mark Sam as paid" })).toBeNull()
  })

  it("finalising locks claims but still allows payments", async () => {
    const user = userEvent.setup()
    render(<Harness initial={claimedDinner()} />)
    await user.click(screen.getByRole("tab", { name: "Summary" }))
    await user.click(screen.getByRole("button", { name: /Finalise splits/ }))
    expect(latest.isSettled).toBe(true)
    expect(notifications.at(-1)).toMatch(/Splits are final/)

    // Who paid can still be set on a finalised bill.
    await user.click(within(screen.getByRole("radiogroup", { name: "Who paid the bill" })).getByRole("radio", { name: /Alex/ }))
    expect(latest.metadata.paidBy).toBe(alex.id)
    await user.click(screen.getByRole("button", { name: "Jo's breakdown" }))
    await user.click(screen.getByRole("button", { name: "Mark Jo as paid" }))
    expect(latest.people.find((p) => p.id === jo.id)!.payment).toBeTruthy()

    await user.click(screen.getByRole("tab", { name: "Items" }))
    expect(screen.getByText(/Splits are final/)).toBeTruthy()
    // The main tap now opens a read-only editor rather than unclaiming.
    await user.click(screen.getByRole("button", { name: "Split Pizza" }))
    const dialog = await screen.findByRole("dialog")
    expect(within(dialog).getByText(/finalised, so splits are read-only/)).toBeTruthy()
    expect(within(dialog).queryByRole("button", { name: "Save split" })).toBeNull()
  })

  it("finalising offers Undo instead of a confirm step", async () => {
    const user = userEvent.setup()
    render(<Harness initial={claimedDinner()} />)
    await user.click(screen.getByRole("tab", { name: "Summary" }))
    await user.click(screen.getByRole("button", { name: /Finalise splits/ }))
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(latest.isSettled).toBe(true)
    await act(async () => lastUndo?.())
    expect(latest.isSettled).toBe(false)
    expect(screen.getByRole("button", { name: /Finalise splits/ })).toBeTruthy()
  })

  it("copies a group-chat summary", async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    render(<Harness initial={claimedDinner()} />)
    await user.click(screen.getByRole("tab", { name: "Summary" }))
    await user.click(screen.getByRole("button", { name: /Copy summary/ }))
    expect(writeText).toHaveBeenCalledOnce()
    expect(writeText.mock.calls[0][0]).toContain("• Sam:")
    expect(notifications[0]).toMatch(/copied/i)
  })
})

describe("people", () => {
  it("owner removes someone and their claims go back to unclaimed", async () => {
    const user = userEvent.setup()
    const start = applyOps(dinner(), [{ type: "item.claim", itemId: "wine", personId: sam.id, portions: 1 }], { role: "owner", now: "" })
    if (!start.ok) throw new Error()
    render(<Harness initial={start.receipt} />)
    const sam_ = within(screen.getByLabelText("People on this bill")).getByRole("button", { name: /Sam/ })
    await user.click(sam_) // tick for Sam
    await user.click(sam_) // then Sam's details
    const dialog = await screen.findByRole("dialog")
    await user.click(within(dialog).getByRole("button", { name: "Remove from bill" }))
    expect(within(dialog).getByText(/goes back to unclaimed/)).toBeTruthy()
    await user.click(within(dialog).getByRole("button", { name: "Remove Sam" }))
    expect(latest.people.map((p) => p.id)).not.toContain(sam.id)
    expect(latest.lineItems[1].splitting?.portions).toEqual([])
  })

  it("'This is me' switches identity", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} me={null} />)
    const jo_ = within(screen.getByLabelText("People on this bill")).getByRole("button", { name: /Jo/ })
    await user.click(jo_)
    await user.click(jo_)
    await user.click(await screen.findByRole("button", { name: "This is me" }))
    expect(within(screen.getByLabelText("People on this bill")).getByRole("button", { name: /Jo.*\(you\)/ })).toBeTruthy()
    expect(screen.getByText("Your share")).toBeTruthy()
  })
})

describe("ticking for someone else", () => {
  it("works for a guest on a shared link too, and they can switch back", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} role="guest" me={jo} isShared />)
    await user.click(within(screen.getByLabelText("People on this bill")).getByRole("button", { name: /Sam/ }))
    await user.click(screen.getByRole("button", { name: "Claim Wine" }))
    expect(latest.lineItems[1].splitting?.portions).toEqual([{ personId: sam.id, portions: 1 }])
    await user.click(screen.getByRole("button", { name: "Back to me" }))
    await user.click(screen.getByRole("button", { name: "Claim Beer" }))
    expect(latest.lineItems[2].splitting?.portions).toEqual([{ personId: jo.id, portions: 1 }])
  })

  it("tap a name, then ticks go to them, until you tap yourself again", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} />)
    const guests = within(screen.getByLabelText("People on this bill"))

    await user.click(guests.getByRole("button", { name: /Sam/ }))
    expect(within(screen.getByRole("status")).getByText("Sam")).toBeTruthy()
    await user.click(screen.getByRole("button", { name: "Claim Pizza" }))
    await user.click(screen.getByRole("button", { name: "Claim Wine" }))
    expect(latest.lineItems[0].splitting?.portions).toEqual([{ personId: sam.id, portions: 1 }])
    expect(latest.lineItems[1].splitting?.portions).toEqual([{ personId: sam.id, portions: 1 }])
    expect(screen.queryByRole("dialog")).toBeNull()

    await user.click(screen.getByRole("button", { name: "Back to me" }))
    expect(screen.queryByText("Ticking for")).toBeNull()
    await user.click(screen.getByRole("button", { name: "Claim Pizza" }))
    expect(latest.lineItems[0].splitting?.portions.map((p) => p.personId).sort()).toEqual([alex.id, sam.id].sort())
  })
})

describe("editing items", () => {
  it("owner adds an item and fixes a price; claims on untouched items survive", async () => {
    const user = userEvent.setup()
    const start = applyOps(dinner(), [{ type: "item.claim", itemId: "wine", personId: sam.id, portions: 1 }], { role: "owner", now: "" })
    if (!start.ok) throw new Error()
    render(<Harness initial={start.receipt} />)
    await user.click(screen.getByRole("tab", { name: "Edit" }))

    const pizzaPrice = screen.getByRole("textbox", { name: "Item 1 price" })
    await user.clear(pizzaPrice)
    await user.type(pizzaPrice, "26.50")
    await user.click(screen.getByRole("button", { name: "Add item" }))
    await user.type(screen.getByRole("textbox", { name: "Item 4 name" }), "Garlic bread")
    await user.type(screen.getByRole("textbox", { name: "Item 4 price" }), "8")
    // An empty extra row is ignored, not an error.
    await user.click(screen.getByRole("button", { name: "Add item" }))
    await act(async () => {
      await user.click(screen.getByRole("button", { name: "Save changes" }))
    })

    expect(latest.lineItems.map((i) => [i.name, i.totalPriceInCents])).toEqual([
      ["Pizza", 2650],
      ["Wine", 4000],
      ["Beer", 2700],
      ["Garlic bread", 800],
    ])
    expect(latest.lineItems[1].splitting?.portions).toEqual([{ personId: sam.id, portions: 1 }])
    expect(screen.getByRole("tab", { name: "Items" }).getAttribute("aria-selected")).toBe("true")
  })

  it("blocks saving an item with no price and says why", async () => {
    const user = userEvent.setup()
    render(<Harness initial={dinner()} />)
    await user.click(screen.getByRole("tab", { name: "Edit" }))
    await user.click(screen.getByRole("button", { name: "Add item" }))
    await user.type(screen.getByRole("textbox", { name: "Item 4 name" }), "Dessert")
    await user.click(screen.getByRole("button", { name: "Save changes" }))
    expect(screen.getByRole("alert").textContent).toContain("Enter a price")
    expect(latest.lineItems).toHaveLength(3)
  })
})

describe("paying in another currency", () => {
  const trip = () =>
    bill({
      people: [alex, sam],
      metadata: { businessName: "Ichiran", totalInCents: 0 },
      lineItems: [
        item("ramen", 200000, { name: "Ramen", splitting: { method: "units", portions: [{ personId: alex.id, portions: 1 }] } }),
        item("gyoza", 100000, { name: "Gyoza", splitting: { method: "units", portions: [{ personId: sam.id, portions: 1 }] } }),
      ],
    })

  it("sets the receipt's currency, then shows shares in what it cost you", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} })
    const user = userEvent.setup()
    render(<Harness initial={trip()} />)

    await user.click(screen.getByRole("tab", { name: "Edit" }))
    await user.click(screen.getByRole("button", { name: "Receipt currency" }))
    await user.type(screen.getByLabelText("Search currencies"), "yen")
    await user.click(screen.getByRole("option", { name: /JPY/ }))
    expect(latest.metadata.currency).toBe("JPY")

    await user.click(screen.getByRole("button", { name: "Your currency" }))
    await user.type(screen.getByLabelText("Search currencies"), "aud")
    await user.click(screen.getByRole("option", { name: /AUD/ }))
    await user.type(screen.getByLabelText("Cost in AUD"), "30")
    await user.click(screen.getByRole("button", { name: "Convert shares" }))
    expect(latest.metadata.conversion).toEqual({ currency: "AUD", totalInCents: 3000 })

    await user.click(screen.getByRole("tab", { name: "Items" }))
    expect(screen.getAllByText("¥2,000").length).toBeGreaterThan(0)
    // Alex had two thirds of a A$30 bill
    expect(screen.getByText("A$20.00")).toBeTruthy()
    vi.unstubAllGlobals()
  })
})
