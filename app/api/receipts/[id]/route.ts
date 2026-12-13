import { deleteBill, getBill } from "@/lib/server/handlers"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ id: string }> }

export const GET = async (request: Request, { params }: Params) => getBill(request, (await params).id)
export const DELETE = async (request: Request, { params }: Params) => deleteBill(request, (await params).id)
