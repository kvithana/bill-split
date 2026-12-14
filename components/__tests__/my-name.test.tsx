import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MyName } from "../my-name"
import { getMyName } from "@/lib/client/identity"

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  }
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage())
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe("MyName", () => {
  it("saves your name on this device", async () => {
    const user = userEvent.setup()
    render(<MyName />)
    await user.type(screen.getByLabelText("Your name"), "  Kalana {Enter}")
    expect(getMyName()).toBe("Kalana")
    expect(screen.getByText(/New bills start with you on them/)).toBeTruthy()
  })

  it("clearing it stops adding you", async () => {
    localStorage.setItem("split-my-name", "Kalana")
    const user = userEvent.setup()
    render(<MyName />)
    const input = screen.getByLabelText("Your name") as HTMLInputElement
    expect(input.value).toBe("Kalana")
    await user.clear(input)
    await user.tab()
    expect(getMyName()).toBe("")
  })
})
