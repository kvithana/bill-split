import { listBills, shareBill } from "@/lib/server/handlers"

export const dynamic = "force-dynamic"

export const GET = (request: Request) => listBills(request)
export const POST = (request: Request) => shareBill(request)
