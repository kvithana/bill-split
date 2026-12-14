"use client"

import { createContext, useContext, type ReactNode } from "react"
import { makeMoney, type Money } from "@/lib/currency"

const plain = makeMoney({ metadata: { totalInCents: 0 } })
const MoneyContext = createContext<Money>(plain)

/** How this bill's amounts are written: the receipt's currency, and home currency for what people owe. */
export function MoneyProvider({ money, children }: { money: Money; children: ReactNode }) {
  return <MoneyContext.Provider value={money}>{children}</MoneyContext.Provider>
}

export const useMoney = () => useContext(MoneyContext)
