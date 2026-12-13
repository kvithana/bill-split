import { getSharedBill } from "@/lib/server/handlers"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ key: string }> }

export const GET = async (request: Request, { params }: Params) => getSharedBill(request, (await params).key)
