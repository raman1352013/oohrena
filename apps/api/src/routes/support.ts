import { Router, type Request } from "express";
import {
  MAX_TICKET_FILES, TICKET_OPEN, isTicketPastSla, ticketActionInput, ticketAssignInput, ticketCreateInput, ticketListQuery, ticketMessageInput, ticketSlaQuery,
  type TicketActionInput, type TicketAssignInput, type TicketCreateInput, type TicketList,
} from "@oohrena/shared";
import type { Config } from "../config.js";
import { audit } from "../lib/audit.js";
import { badRequest, forbidden, notFound } from "../lib/errors.js";
import { readUpload } from "../lib/storage.js";
import { requirePermission } from "../middleware/auth.js";
import { allowCityRoutes, assertBodyInCities } from "../middleware/city-guard.js";
import { upload } from "../middleware/upload.js";
import { parseQuery, validateBody } from "../middleware/validate.js";
import { StoredFile } from "../models/files.js";
import { SupportTicket, type SupportTicketDoc } from "../models/support.js";
import { allOf, cityScopeOf } from "../services/city-scope.js";
import {
  actOnTicket, addMessage, assignTicket, assignees, createTicket, departmentsOf, loadTicket, slaReport, staffViewOf, ticketDetail, ticketFile, ticketScope, ticketViews,
} from "../services/support.js";
import { getSetting } from "../services/settings.js";

allowCityRoutes(["GET /support/tickets", "POST /support/tickets", "GET /support/assignees", "GET /support/sla"]);

const isStaff = (req: Request) => !["vendor", "client", "growth_partner"].includes(req.user!.role);

/**
 * /api/v1/support — P3B-3 (Mandate 5.11, UAT-SP-01…03). Vendors, advertisers and employees raise tickets; OOHRENA gives
 * them to a department, escalates, resolves; the raiser confirms or reopens. Who sees what is decided in services/support.ts.
 */
export function supportRoutes(cfg: Config) {
  const r = Router();
  r.use(requirePermission("support.raise"));
  const detail = async (req: Request, id: string) => {
    const { t, depts } = await loadTicket(req, id);
    return ticketDetail(t, req.user!, depts);
  };

  r.get("/tickets", async (req, res) => {
    const q = parseQuery(ticketListQuery, req);
    const u = req.user!;
    const depts = isStaff(req) ? await departmentsOf(u.userId) : [];
    const scope = ticketScope(u, cityScopeOf(req), depts);
    const views: Record<string, Record<string, unknown>> = {
      mine: { assigneeId: u.userId },
      department: depts.length ? { departmentId: { $in: depts } } : { _id: null },
      raised: { raisedBy: u.userId },
      all: {},
    };
    const states: Record<string, Record<string, unknown>> = {
      open: { status: { $in: [...TICKET_OPEN] } },
      past_sla: { status: { $in: [...TICKET_OPEN] } },
      resolved: { status: "resolved" },
      closed: { status: "closed" },
      any: {},
    };
    const view = isStaff(req) ? q.view : "all";
    const rows = await SupportTicket.find(allOf(scope, views[view]!, states[q.state]!, q.departmentId ? { departmentId: q.departmentId } : {}))
      .sort(q.state === "open" || q.state === "past_sla" ? { createdAt: 1 } : { updatedAt: -1 })
      .limit(1000)
      .lean<SupportTicketDoc[]>();
    const staffView = isStaff(req);
    let items = await ticketViews(rows, staffView);
    if (q.state === "past_sla") items = items.filter((t) => t.pastSla);
    const [responseH, resolveH] = await Promise.all([getSetting("support.first_response_h"), getSetting("support.resolve_h")]);
    const open = await SupportTicket.find(allOf(scope, states.open!)).select("status createdAt firstResponseAt reopenedAt assigneeId departmentId").limit(10_000).lean<SupportTicketDoc[]>();
    const data: TicketList = {
      items,
      counts: {
        open: open.length,
        pastSla: open.filter((t) => isTicketPastSla(t, Number(responseH), Number(resolveH))).length,
        mine: open.filter((t) => t.assigneeId === u.userId).length,
        department: open.filter((t) => !!t.departmentId && depts.includes(t.departmentId)).length,
      },
    };
    res.json({ data });
  });

  r.post("/tickets", validateBody(ticketCreateInput), async (req, res) => {
    const id = await createTicket(req, req.body as TicketCreateInput);
    res.status(201).json({ data: await detail(req, id) });
  });

  /** Departments and their people, for the assign form. */
  r.get("/assignees", async (req, res) => {
    if (!isStaff(req)) throw forbidden();
    res.json({ data: await assignees(cityScopeOf(req)) });
  });

  r.get("/sla", requirePermission("support.read"), async (req, res) => {
    const q = parseQuery(ticketSlaQuery, req);
    const scope = ticketScope(req.user!, cityScopeOf(req), []);
    res.json({ data: await slaReport(scope, q.from, q.to) });
  });

  r.get("/tickets/:id", async (req, res) => {
    res.json({ data: await detail(req, String(req.params.id)) });
  });

  r.post("/tickets/:id/assign", validateBody(ticketAssignInput), async (req, res) => {
    const { t, depts } = await loadTicket(req, String(req.params.id));
    await assignTicket(req, t, depts, req.body as TicketAssignInput);
    res.json({ data: await detail(req, t._id) });
  });

  r.post("/tickets/:id/action", validateBody(ticketActionInput), async (req, res) => {
    const { t, depts } = await loadTicket(req, String(req.params.id));
    await actOnTicket(req, t, depts, req.body as TicketActionInput);
    res.json({ data: await detail(req, t._id) });
  });

  r.post("/tickets/:id/messages", upload.array("files", MAX_TICKET_FILES), async (req, res) => {
    await assertBodyInCities(req);
    const body = ticketMessageInput.safeParse({ text: req.body?.text, ...(req.body?.internal !== undefined ? { internal: String(req.body.internal) } : {}) });
    if (!body.success) throw badRequest("Write something first", body.error.flatten());
    const { t, depts } = await loadTicket(req, String(req.params.id));
    await addMessage(req, cfg, t, depts, body.data.text, body.data.internal, (req.files as Express.Multer.File[] | undefined) ?? []);
    res.status(201).json({ data: await detail(req, t._id) });
  });

  r.get("/tickets/:id/files/:fileId", async (req, res) => {
    const { t, depts } = await loadTicket(req, String(req.params.id));
    const f = await ticketFile(t, staffViewOf(t, req.user!, depts), String(req.params.fileId));
    const stored = await StoredFile.findById(f.fileId).lean();
    if (!stored) throw notFound("File not found");
    await audit(req, { action: "support.ticket.file.view", entity: "support_ticket", entityId: t._id, after: { fileId: f.fileId } });
    res.setHeader("Content-Type", stored.mime);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `inline; filename="${stored._id}.${stored.mime.split("/")[1]}"`);
    res.send(await readUpload(cfg, stored));
  });

  return r;
}
