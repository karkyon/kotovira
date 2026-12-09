import { authed, ok } from "@/lib/api";
export const GET = authed(async (_req, { user }) => ok({ user }));
