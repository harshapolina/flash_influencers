import { Router } from "express";
import { requireAdmin } from "../../admin/session.js";
import { rateLimit } from "../../middleware/security.js";
import { adminAuthRouter } from "./auth.js";
import { adminDashboardRouter } from "./dashboard.js";
import { adminUsersRouter } from "./users.js";
import { adminApplicationsRouter } from "./applications.js";
import { adminDocumentsRouter } from "./documents.js";
import { adminWaitlistRouter } from "./waitlist.js";
import { adminAdminsRouter } from "./admins.js";
import { adminMiscRouter } from "./misc.js";

export const adminRouter = Router();

adminRouter.use(rateLimit({ name: "admin-api", windowMs: 60_000, max: 600 }));
// Never cache admin responses.
adminRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});

adminRouter.use("/auth", adminAuthRouter);
// The file-stream route authenticates with a signed link, so it is mounted before requireAdmin.
adminRouter.use("/documents", adminDocumentsRouter);

adminRouter.use(requireAdmin);
adminRouter.use("/dashboard", adminDashboardRouter);
adminRouter.use("/users", adminUsersRouter);
adminRouter.use("/applications", adminApplicationsRouter);
adminRouter.use("/waitlist", adminWaitlistRouter);
adminRouter.use("/admins", adminAdminsRouter);
adminRouter.use("/", adminMiscRouter);

adminRouter.use((_req, res) => res.status(404).json({ error: "Not found" }));
