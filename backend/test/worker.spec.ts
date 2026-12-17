// The worker has its own module list: this starts it, so a service that needs something only the API has is noticed here.
import { Test } from "@nestjs/testing";
import { expect, it } from "vitest";
import { BillingPayService } from "../src/modules/billing/pay.service.js";
import { PlatformBillingService } from "../src/modules/billing/platform-billing.service.js";
import { ShopJobs } from "../src/jobs/shop.jobs.js";
import { useTestEnv } from "./setup/helpers.js";

it("the worker starts with everything its jobs need, and they run", async () => {
  useTestEnv();
  const { WorkerModule } = await import("../src/worker.module.js");
  const worker = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
  await worker.init();
  const jobs = worker.get(ShopJobs, { strict: false });
  expect(await jobs.autoCancel()).toBeGreaterThanOrEqual(0);
  await jobs.pollCouriers();
  await jobs.sweepHooks();
  expect((await worker.get(PlatformBillingService, { strict: false }).runAll()).failed).toBe(0);
  expect(await worker.get(BillingPayService, { strict: false }).sweep()).toBe(0);
  await worker.close();
});
