import { resetShareLink } from "@/lib/server/handlers"

export const dynamic = "force-dynamic"

type Params = { params: Promise<{ id: string }> }

export const POST = async (request: Request, { params }: Params) => resetShareLink(request, (await params).id)
