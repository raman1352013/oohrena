// The daily work of a city team besides the campaign (e2e-campaign.mjs), as part of the launch rehearsal: management and
// field logins, employees, a task with a phone photo and its review, the daily report, a sales lead from the first visit to
// a registered vendor, a site survey, a support ticket, training, an agreement and a vendor's own booking. Every step is
// done by the person whose work it is, and the next person finds the result.
import sharp from "sharp";

const PDF = new Blob([Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF")], { type: "application/pdf" });
const day = (n) => new Date(Date.now() + 5.5 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10); // as in India
const inDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString();

/** A 12 MP photo like a phone's, each `seed` of another place. */
async function phonePhoto(seed) {
  const box = (i) => `<rect x="${((seed * 7 + i * 5) % 17) * 220}" y="${((seed * 3 + i * 7) % 11) * 250}" width="${500 + ((seed + i) % 5) * 180}" height="900" fill="hsl(${(seed * 47 + i * 61) % 360} 60% ${30 + ((seed + i) % 5) * 10}%)"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="3000"><rect width="4000" height="3000" fill="hsl(${(seed * 83) % 360} 40% 75%)"/>${[0, 1, 2, 3, 4, 5].map(box).join("")}</svg>`;
  return new Blob([await sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer()], { type: "image/jpeg" });
}
const form = (fields, files = []) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.append(k, String(v));
  for (const [k, blob, name] of files) f.append(k, blob, name);
  return f;
};

/**
 * `as`: the tokens of the people, `users`: their login IDs, `vendorId`: the approved vendor whose site is on the marketplace,
 * `linkTo(email)`: the last password link sent to an address.
 */
export async function dailyWork({ base, call, check, as, users, vendorId, cityId, place, linkTo, password }) {
  const site = (o) => ({
    category: "hoarding", title: `${place.area} Hoarding`, city: place.city, locality: place.area, address: `${place.area}, ${place.city}`, pin: place.pin,
    lat: place.lat + 0.02, lng: place.lng + 0.02, rate: 30000, pricingUnit: "per_month", attributes: { widthFt: 20, heightFt: 10 }, ...o,
  });
  /** A page asks for a photo in the width it shows; the phone's 12 MP stay in the store. */
  const picture = async (label, token, url) => {
    const r = await fetch(`${base}${url}?w=640`, { headers: { authorization: `Bearer ${token}` } });
    const bytes = Buffer.from(await r.arrayBuffer());
    const m = r.ok ? await sharp(bytes).metadata().catch(() => ({})) : {};
    check(label, m.format === "jpeg" && m.width === 640, `${r.status}, ${m.width} × ${m.height}, ${Math.round(bytes.length / 1024)} KB`);
  };

  console.log("\n== Management, departments and employees");
  for (const who of ["founder", "director"]) await call(`The ${who} opens the command centre`, as[who], "GET", "/management/overview");
  await call("  a Director can't make a department", as.director, "POST", "/admin/departments", { name: "Legal" }, [403]);
  const field = (await call("Admin makes the department Field Sales", as.admin, "POST", "/admin/departments", { name: "Field Sales", designations: ["Field Executive"] })).data;
  const support = (await call("Admin makes the department Customer Support", as.admin, "POST", "/admin/departments", { name: "Customer Support", designations: ["Support Executive"], headId: users.ops })).data;
  const emp = (await call("Admin adds the field executive as an employee", as.admin, "POST", "/admin/employees", { userId: users.field, departmentId: field?.departmentId, designation: "Field Executive", managerId: users.citymanager, joinedOn: day(-30) })).data?.employee;
  await call("  and activates them", as.admin, "POST", `/admin/employees/${emp?.employeeId}/activate`, {});
  await call("  field staff can't see payments", as.field, "GET", "/finance/payments", undefined, [403]);

  console.log("\n== A task and the daily report");
  const task = (await call("City Manager gives a task that needs a photo", as.manager, "POST", "/tasks", { title: `Check the ${place.area} site`, type: "site_check", assigneeId: users.field, cityId, dueAt: inDays(2), evidenceNeeded: true })).data;
  const act = (label, who, action, o = {}, want) => call(label, who, "POST", `/tasks/${task?.taskId}/action`, { action, ...o }, want);
  await act("  the field executive accepts", as.field, "accept");
  await act("  starts", as.field, "start");
  await act("  can't hand it in without the photo", as.field, "submit", {}, [409]);
  const proof = (await call("  uploads a phone photo with the place", as.field, "POST", `/tasks/${task?.taskId}/evidence`, form({ note: "Board is fine", lat: place.lat, lng: place.lng, accuracyM: 9 }, [["files", await phonePhoto(1), "site.jpg"]]))).data?.evidence?.[0];
  await act("  hands it in", as.field, "submit", { note: "Visited today" });
  await picture("  the City Manager sees the photo", as.manager, `/tasks/${task?.taskId}/files/${proof?.fileId}`);
  await act("  reviews it", as.manager, "review");
  await act("  approves and closes the task", as.manager, "approve", { complete: true });
  await call("  a client can't open tasks", as.client, "GET", "/tasks", undefined, [403]);
  await call("The field executive writes the daily report", as.field, "PUT", "/daily-reports/mine", { summary: "Checked one site and met one media owner", plan: "Two more visits" });
  const reports = (await call("  the City Manager reads it", as.manager, "GET", `/daily-reports?day=${day(0)}`)).data?.items ?? [];
  const report = reports.find((r) => r.userId === users.field);
  check("  with the task counted by the system", report?.figures?.tasksCompleted === 1, JSON.stringify(report?.figures));

  console.log("\n== A sales lead becomes a vendor");
  const owner = "owner@test.oohrena.local";
  const lead = (await call("Field executive adds a media owner", as.field, "POST", "/crm/leads", { kind: "vendor", businessName: "Sharma Hoardings", contactName: "Ramesh Sharma", mobile: "+919000000401", cityId, area: place.area, categories: ["media_owner"], source: "field_visit", nextFollowUp: { dueAt: inDays(1), note: "Call again" } })).data;
  const leadUrl = `/crm/leads/${lead?.salesLeadId}`;
  const meeting = (await call("  books a meeting", as.field, "POST", `${leadUrl}/appointments`, { at: inDays(1), place: place.area, purpose: "Meet the owner" })).data?.appointments?.[0];
  await call("  records the visit with a photo", as.field, "POST", `/crm/appointments/${meeting?.appointmentId}/visit`, form({ outcome: "interested", notes: "Owns four sites", metWith: "Ramesh Sharma", lat: place.lat, lng: place.lng, accuracyM: 9 }, [["photos", await phonePhoto(2), "shop.jpg"]]));
  const visit = (await call("  the City Manager opens the lead", as.manager, "GET", leadUrl)).data?.appointments?.find((a) => a.appointmentId === meeting?.appointmentId)?.visit;
  await picture("  and sees the photo", as.manager, `/crm/appointments/${meeting?.appointmentId}/photos/${visit?.photos?.[0]}`);
  const vendor = { fullName: "Ramesh Sharma", email: owner, mobile: "+919000000401", legalName: "Sharma Hoardings", categories: ["media_owner"] };
  await call("  can't register them without their consent", as.field, "POST", `${leadUrl}/register-vendor`, vendor, [409]);
  await call("  records the consent", as.field, "POST", `${leadUrl}/consent`, { status: "given", name: "Ramesh Sharma", method: "written" });
  const made = (await call("  registers them as a vendor", as.field, "POST", `${leadUrl}/register-vendor`, vendor)).data;
  check("  the vendor gets a link for their own password", !!linkTo(owner), made?.vendorId);
  const link = linkTo(owner);
  const first = { token: link && new URL(link).searchParams.get("token"), password };
  await call("  must accept the policies with it", null, "POST", "/auth/reset-password", first, [409]);
  await call("  accepts them and sets the password", null, "POST", "/auth/reset-password", { ...first, acceptTerms: true });
  await call("  and signs in", null, "POST", "/auth/login", { email: owner, password });
  await call("  a client can't see sales leads", as.client, "GET", leadUrl, undefined, [403, 404]);

  console.log("\n== A site survey");
  const survey = (await call("Field executive surveys a new site of the vendor", as.field, "POST", "/surveys", { vendorId, site: site({ title: "Kalpi Road Hoarding" }), metWith: "Ravi Kumar" })).data;
  await call("  can't send it without place and photo", as.field, "POST", `/surveys/${survey?.surveyId}/submit`, {}, [409]);
  await call("  takes the place on the phone", as.field, "PUT", `/surveys/${survey?.surveyId}/gps`, { lat: place.lat + 0.0201, lng: place.lng + 0.0201, accuracyM: 8 });
  const shots = (await call("  uploads the photos together", as.field, "POST", `/surveys/${survey?.surveyId}/photos`, form({ kind: "day" }, [["photos", await phonePhoto(3), "1.jpg"], ["photos", await phonePhoto(4), "2.jpg"], ["photos", await phonePhoto(5), "3.jpg"]]))).data?.photos ?? [];
  await call("  sends it", as.field, "POST", `/surveys/${survey?.surveyId}/submit`, {});
  await picture("  the Verifier sees a photo", as.verifier, `/surveys/${survey?.surveyId}/photos/${shots[0]?.fileId}`);
  const accepted = (await call("  accepts it", as.verifier, "POST", `/surveys/${survey?.surveyId}/decision`, { decision: "accept" })).data;
  const mine = (await call("  the vendor finds it in their inventory", as.vendor, "GET", "/vendors/me/inventory")).data;
  check("  as a draft with its Site ID", !!accepted?.inventoryId && JSON.stringify(mine).includes(accepted.inventoryId), accepted?.inventoryId);

  console.log("\n== Support, training, agreement");
  const ticket = (await call("A client raises a ticket", as.client, "POST", "/support/tickets", { subject: "Invoice copy needed", description: "Please send the invoice of our last campaign again.", category: "payment" })).data;
  const ticketUrl = `/support/tickets/${ticket?.ticketId}`;
  await call("  adds a screenshot", as.client, "POST", `${ticketUrl}/messages`, form({ text: "This is the booking" }, [["files", await phonePhoto(6), "screen.jpg"]]));
  await call("  another client can't open it", as.client2, "GET", ticketUrl, undefined, [404]);
  await call("  Ops gives it to Customer Support", as.ops, "POST", `${ticketUrl}/assign`, { departmentId: support?.departmentId, note: "Finance has the copy" });
  await call("  resolves it", as.ops, "POST", `${ticketUrl}/action`, { action: "resolve", note: "Invoice sent again by email" });
  const closed = (await call("  the client confirms", as.client, "POST", `${ticketUrl}/action`, { action: "confirm" })).data;
  check("  the ticket is closed", closed?.status === "closed", closed?.status);
  const topic = (await call("Ops makes a training topic", as.ops, "POST", "/training/topics", { name: "Uploading installation proof", audience: "vendor", description: "Before and after photos, place, All Clear" })).data;
  const given = (await call("  the field executive records the training given to the vendor", as.field, "POST", "/training/records", { topicId: topic?.topicId, vendorId, attendees: ["Ravi Kumar"], day: day(0), mode: "in_person" })).data;
  await call("  with the attendance sheet", as.field, "POST", `/training/records/${given?.recordId}/files`, form({}, [["files", PDF, "attendance.pdf"]]));
  const seen = (await call("  the vendor sees it", as.vendor, "GET", "/training/records")).data;
  check("  in their list", JSON.stringify(seen).includes(given?.recordId), given?.recordId);
  const text = (await call("Admin writes the agreement text", as.admin, "POST", "/agreements/templates", { name: "Media owner agreement", body: "The media owner lists only sites they own or may rent out. ".repeat(6) })).data;
  const templateId = (Array.isArray(text) ? text[0] : text)?.templateId;
  await call("  and can't approve it alone", as.admin, "POST", `/agreements/templates/${templateId}/decision`, { decision: "approve" }, [403]);
  await call("  a second Admin approves", as.admin2, "POST", `/agreements/templates/${templateId}/decision`, { decision: "approve" });
  const agreement = (await call("  Admin issues it to the vendor", as.admin, "POST", "/agreements", { vendorId, templateId, effectiveFrom: day(0), expiresOn: day(364) })).data;
  await call("  another vendor can't read it", as.vendor2, "GET", `/agreements/${agreement?.agreementId}`, undefined, [404]);
  const signed = (await call("  the vendor accepts", as.vendor, "POST", `/agreements/${agreement?.agreementId}/accept`, { acceptedName: "Ravi Kumar", agree: true })).data;
  check("  it is in force", signed?.state === "active", signed?.state);
  await call("  Admin activates the vendor", as.admin, "POST", `/vendor-activation/${vendorId}`, { action: "activate" });

  console.log("\n== A vendor's own booking");
  const live = (await call("The vendor's site is on the marketplace", null, "GET", `/inventory/search?city=${place.city}`)).data?.items?.[0]?.inventoryId;
  const own = { inventoryId: live, clientName: "Sharma Sweets", campaignName: "Holi", from: day(60), to: day(74), amount: 45000 };
  await call("  the vendor books it for their own client", as.vendor, "POST", "/vendors/me/external-bookings", own);
  await call("  a second booking for the same days is refused", as.vendor, "POST", "/vendors/me/external-bookings", own, [409]);
  const days = (await call("  the marketplace knows", null, "GET", `/inventory/${live}/availability?from=${day(59)}&to=${day(75)}`)).data?.days ?? [];
  check("  only those days are taken", days.length === 17 && days.slice(1, 16).every((d) => d.free === 0) && days[0].free > 0 && days[16].free > 0, days.map((d) => d.free).join(""));
}
