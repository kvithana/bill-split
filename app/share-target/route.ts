import { NextResponse } from "next/server"

/**
 * A photo shared to the installed app is normally caught by the service worker. If it
 * isn't running yet, land on a new bill rather than an error.
 */
export function POST(request: Request) {
  return NextResponse.redirect(new URL("/create", request.url), 303)
}
