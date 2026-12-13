import { applyBillOps } from "@/lib/server/handlers"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ id: string }> }

export const POST = async (request: Request, { params }: Params) => applyBillOps(request, (await params).id)
