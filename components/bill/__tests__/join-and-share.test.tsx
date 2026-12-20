import { describe, expect, it, vi, afterEach } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { computeSplit } from "@/lib/split/engine"
import { JoinScreen } from "../join-screen"
import { ShareSheet } from "../share-sheet"
import { alex, bill, item, sam } from "@/test/fixtures"

afterEach(cleanup)

const shared = () =>
  bill({
    people: [alex, sam],
    shareKey: "abcdefghijklmnopqrstuv",
    isShared: true,
    lineItems: [item("pizza", 2400, { name: "Pizza", splitting: { method: "units", portions: [{ personId: sam.id, portions: 1 }] } })],
  })

describe("JoinScreen", () => {
  const setup = (props: Partial<Parameters<typeof JoinScreen>[0]> = {}) => {
    const receipt = props.receipt ?? shared()
    const onPick = vi.fn()
    const onCreate = vi.fn().mockReturnValue({ ok: true })
    render(<JoinScreen receipt={receipt} split={computeSplit(receipt)} onPick={onPick} onCreate={onCreate} onSkip={() => {}} {...props} />)
    return { onPick, onCreate }
  }

  it("asks which one you are, with everyone as a name to tap and no amounts", () => {
    setup()
    expect(screen.getByRole("heading", { name: "Which one are you?" })).toBeTruthy()
    expect(screen.getByRole("button", { name: "Sam" }).textContent).not.toContain("$")
    // The name field waits until you say you're not on the list, so no keyboard on arrival.
    expect(screen.queryByLabelText("Your name")).toBeNull()
  })

  it("tapping a name picks that person", async () => {
    const { onPick } = setup()
    await userEvent.click(screen.getByRole("button", { name: /Alex/ }))
    expect(onPick).toHaveBeenCalledWith(alex)
  })

  it("typing an existing name continues as them instead of creating a duplicate", async () => {
    const { onPick, onCreate } = setup()
    await userEvent.click(screen.getByRole("button", { name: /Not on the list/ }))
    await userEvent.type(screen.getByLabelText("Your name"), "ALEX")
    expect(screen.getByRole("button", { name: "I'm Alex" })).toBeTruthy()
    await userEvent.click(screen.getByRole("button", { name: "I'm Alex" }))
    expect(onPick).toHaveBeenCalledWith(alex)
    expect(onCreate).not.toHaveBeenCalled()
  })

  it("creates a new person, prefilled from the last name used on this device", async () => {
    const { onCreate } = setup({ nameHint: "Riley" })
    await userEvent.click(screen.getByRole("button", { name: "Join" }))
    expect(onCreate).toHaveBeenCalledWith("Riley")
  })

  it("shows the server's error if joining fails", async () => {
    const receipt = shared()
    render(
      <JoinScreen receipt={receipt} split={computeSplit(receipt)} onPick={vi.fn()} onCreate={() => ({ ok: false, error: "This bill is finalised." })} />
    )
    await userEvent.click(screen.getByRole("button", { name: /Not on the list/ }))
    await userEvent.type(screen.getByLabelText("Your name"), "Kim{Enter}")
    expect(screen.getByRole("alert").textContent).toBe("This bill is finalised.")
  })

  it("a personal link offers 'Continue as' in one tap", async () => {
    const { onPick } = setup({ suggestedId: sam.id })
    await userEvent.click(screen.getByRole("button", { name: /Continue as Sam/ }))
    expect(onPick).toHaveBeenCalledWith(sam)
  })
})

describe("ShareSheet", () => {
  it("explains sharing first, then creates the link", async () => {
    const onShare = vi.fn().mockResolvedValue("abcdefghijklmnopqrstuv")
    render(<ShareSheet receipt={bill()} role="owner" isShared={false} meId={null} onShare={onShare} onReset={vi.fn()} onError={vi.fn()} />)
    expect(screen.getByText(/no app or sign-up needed/i)).toBeTruthy()
    await userEvent.click(screen.getByRole("button", { name: /Create share link/ }))
    expect(onShare).toHaveBeenCalledOnce()
  })

  it("reports a failure to create the link", async () => {
    const onError = vi.fn()
    render(<ShareSheet receipt={bill()} role="owner" isShared={false} meId={null} onShare={vi.fn().mockRejectedValue(new Error("You're offline."))} onReset={vi.fn()} onError={onError} />)
    await userEvent.click(screen.getByRole("button", { name: /Create share link/ }))
    expect(onError).toHaveBeenCalledWith("You're offline.")
  })

  it("shows the /s/ link and copies personal links for everyone but me", async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    render(<ShareSheet receipt={shared()} role="owner" isShared meId={alex.id} onShare={vi.fn()} onReset={vi.fn()} onError={vi.fn()} />)

    const link = screen.getByRole("textbox", { name: "Share link" }) as HTMLInputElement
    expect(link.value).toMatch(/\/s\/abcdefghijklmnopqrstuv$/)
    expect(screen.queryByRole("button", { name: "Copy Alex's link" })).toBeNull()

    await user.click(screen.getByRole("button", { name: "Copy Sam's link" }))
    expect(writeText.mock.calls[0][0]).toContain(`/s/abcdefghijklmnopqrstuv?as=${sam.id}`)
    expect(writeText.mock.calls[0][0]).toMatch(/^Sam, /)
  })

  it("resetting the link asks first", async () => {
    const onReset = vi.fn().mockResolvedValue("newnewnewnewnewnewnewn")
    render(<ShareSheet receipt={shared()} role="owner" isShared meId={null} onShare={vi.fn()} onReset={onReset} onError={vi.fn()} />)
    await userEvent.click(screen.getByRole("button", { name: /Reset link/ }))
    expect(onReset).not.toHaveBeenCalled()
    expect(screen.getByText(/stop working for everyone/)).toBeTruthy()
    await userEvent.click(screen.getByRole("button", { name: "Reset link" }))
    expect(onReset).toHaveBeenCalledOnce()
  })

  it("guests can copy the link but not reset it", () => {
    render(<ShareSheet receipt={shared()} role="guest" isShared meId={sam.id} onShare={vi.fn()} onReset={vi.fn()} onError={vi.fn()} />)
    expect(screen.getByRole("button", { name: /Copy link/ })).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Reset link/ })).toBeNull()
  })
})
