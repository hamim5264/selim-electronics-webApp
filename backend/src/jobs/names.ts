/** Every queue, for the system page. */
export const QUEUE_NAMES = ["system", "shop", "nightly", "parcels", "stores", "billing", "platform"] as const;
export const PLATFORM_QUEUE = "platform";
/** Written every minute: by the worker process, and by the process that runs the platform jobs (in development that is the API). */
export const HEARTBEAT_KEYS = ["worker:heartbeat", "jobs:heartbeat"];
