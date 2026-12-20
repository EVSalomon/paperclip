import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { expect, it } from "vitest";
import { authUsers, companies, companyMemberships } from "@paperclipai/db";
import { actorMiddleware } from "../middleware/auth.js";
import { errorHandler } from "../middleware/error-handler.js";
import { authRoutes } from "../routes/auth.js";
import { companyRoutes } from "../routes/companies.js";
import { describeEmbeddedPostgres, useEmbeddedPostgres } from "./helpers/route-test-harness.js";

describeEmbeddedPostgres("company agent task hierarchy depth routes", () => {
  const ctx = useEmbeddedPostgres("company-task-depth-route-");

  it("returns the saved depth from PATCH, company list, and session bootstrap", async () => {
    const companyId = randomUUID();
    await ctx.db.insert(companies).values({
      id: companyId,
      name: "Depth Co",
      issuePrefix: `D${companyId.replaceAll("-", "").slice(0, 7).toUpperCase()}`,
    });

    const app = express();
    app.use(express.json());
    app.use(actorMiddleware(ctx.db, {
      deploymentMode: "local_trusted",
      localAgentProcessBoundary: {
        classify: async () => "operator",
        grantsImplicitBoard: async () => true,
      },
    }));
    app.use("/api/auth", authRoutes(ctx.db));
    app.use("/api/companies", companyRoutes(ctx.db));
    app.use(errorHandler);

    const patched = await request(app)
      .patch(`/api/companies/${companyId}`)
      .send({ agentTaskHierarchyDepth: 6 })
      .expect(200);
    expect(patched.body.agentTaskHierarchyDepth).toBe(6);

    const listed = await request(app).get("/api/companies?scope=accessible").expect(200);
    expect(listed.body.find((company: { id: string }) => company.id === companyId)?.agentTaskHierarchyDepth).toBe(6);

    const sessionApp = express();
    sessionApp.use(express.json());
    sessionApp.use(actorMiddleware(ctx.db, {
      deploymentMode: "authenticated",
      resolveSession: async () => ({
        session: { id: "depth-session", userId: "depth-user" },
        user: { id: "depth-user", name: "Depth", email: "depth@example.test" },
      }),
    }));
    sessionApp.use("/api/auth", authRoutes(ctx.db));
    sessionApp.use(errorHandler);

    const now = new Date();
    await ctx.db.insert(authUsers).values({
      id: "depth-user",
      name: "Depth",
      email: "depth@example.test",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert(companyMemberships).values({
      companyId,
      principalType: "user",
      principalId: "depth-user",
      membershipRole: "owner",
      status: "active",
    });

    const session = await request(sessionApp).get("/api/auth/get-session").expect(200);
    expect(session.body.boardBootstrap.companies.find((company: { id: string }) => company.id === companyId)?.agentTaskHierarchyDepth).toBe(6);
  });
});
