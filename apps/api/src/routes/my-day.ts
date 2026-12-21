import { Router } from "express";
import { TICKET_OPEN, TASK_OPEN, isTicketPastSla, todayIST, type MyDay } from "@oohrena/shared";
import { istDay } from "../lib/names.js";
import { requirePermission } from "../middleware/auth.js";
import { allowCityRoutes } from "../middleware/city-guard.js";
import { Appointment, SalesLead } from "../models/crm.js";
import { SupportTicket, type SupportTicketDoc } from "../models/support.js";
import { DailyReport, Task, type TaskDoc } from "../models/task.js";
import { getSetting } from "../services/settings.js";
import { mySurveyCounts } from "../services/survey.js";
import { dailyFigures, taskViews } from "../services/tasks.js";

/** Only the person's own records, so the answer is the same whatever cities they work in. */
allowCityRoutes(["GET /my-day"]);

/** /api/v1/my-day — P3B-5, Mandate EMP-001 "My Dashboard": today's own work, read from the records. */
export function myDayRoutes() {
  const r = Router();
  r.get("/", requirePermission("tasks.work"), async (req, res) => {
    const me = req.user!.userId;
    const day = todayIST();
    const today = istDay(day);
    const now = new Date();
    const open = { assigneeId: me, status: { $in: [...TASK_OPEN] } };
    const [overdueRows, dueRows, blocked, toReview, openCount, visits, leads, stages, report, tickets, responseH, resolveH, figures, surveys] = await Promise.all([
      Task.find({ ...open, dueAt: { $lt: now } }).sort({ dueAt: 1 }).limit(100).lean<TaskDoc[]>(),
      Task.find({ ...open, dueAt: { $gte: now, $lt: today.$lt } }).sort({ dueAt: 1 }).limit(100).lean<TaskDoc[]>(),
      Task.countDocuments({ assigneeId: me, status: "pending_information" }),
      Task.countDocuments({ reviewerId: me, status: { $in: ["submitted", "under_review"] } }),
      Task.countDocuments(open),
      Appointment.find({ assigneeId: me, at: today }).sort({ at: 1 }).limit(100).lean(),
      SalesLead.find({ ownerId: me, status: "open", "followUps.status": "open", "followUps.dueAt": { $lt: today.$lt } }).select("businessName followUps").limit(500).lean(),
      SalesLead.aggregate<{ _id: string; n: number }>([{ $match: { ownerId: me, status: "open" } }, { $group: { _id: "$stage", n: { $sum: 1 } } }, { $sort: { n: -1 } }]),
      DailyReport.findOne({ userId: me, day }).select("submittedAt").lean(),
      SupportTicket.find({ assigneeId: me, status: { $in: [...TICKET_OPEN] } }).select("status createdAt firstResponseAt reopenedAt").limit(1000).lean<SupportTicketDoc[]>(),
      getSetting("support.first_response_h"),
      getSetting("support.resolve_h"),
      dailyFigures(me, day),
      mySurveyCounts(me),
    ]);
    const names = new Map(
      (await SalesLead.find({ _id: { $in: visits.map((v) => v.salesLeadId) } }).select("businessName").lean()).map((l) => [l._id, l.businessName]),
    );
    const followUps = leads.flatMap((l) =>
      l.followUps
        .filter((f) => f.status === "open" && f.dueAt < today.$lt)
        .map((f) => ({ salesLeadId: l._id, businessName: l.businessName, followUpId: f.followUpId, dueAt: f.dueAt.toISOString(), note: f.note ?? "" })),
    ).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    const [overdue, dueToday] = await Promise.all([taskViews(overdueRows), taskViews(dueRows)]);
    const data: MyDay = {
      day,
      tasks: { dueToday, overdue, blocked, toReview, open: openCount },
      visits: visits.map((v) => ({
        appointmentId: v._id, salesLeadId: v.salesLeadId, businessName: names.get(v.salesLeadId) ?? v.salesLeadId, at: v.at.toISOString(),
        place: v.place ?? "", purpose: v.purpose, status: v.status, visited: !!v.visit,
      })),
      followUps: { late: followUps.filter((f) => f.dueAt < now.toISOString()), today: followUps.filter((f) => f.dueAt >= now.toISOString()) },
      leads: { open: stages.reduce((s, x) => s + x.n, 0), byStage: stages.map((x) => ({ stage: x._id, n: x.n })) },
      surveys,
      dailyReport: { sent: !!report, at: report?.submittedAt ? report.submittedAt.toISOString() : null },
      tickets: { mine: tickets.length, pastSla: tickets.filter((t) => isTicketPastSla(t, Number(responseH), Number(resolveH))).length },
      figures,
    };
    res.json({ data });
  });
  return r;
}
