import type { Request } from "express";
import { forbidden } from "../lib/errors.js";

/** Mandate 3.5 (UAT-RR-02): nobody decides on something they submitted themselves, whatever their role. */
export function assertNotOwn(req: Request, submittedBy: string | null | undefined) {
  if (submittedBy && submittedBy === req.user!.userId) throw forbidden("You submitted this yourself; someone else must decide");
}
