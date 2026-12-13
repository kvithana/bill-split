import { outdatedClient } from "@/lib/server/handlers"

// Used by app versions from before the split-engine rewrite. Ask those tabs to reload.
export const POST = outdatedClient
export const PUT = outdatedClient
export const DELETE = outdatedClient
