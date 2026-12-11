import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC = "devengine:public";
export const IS_PLATFORM = "devengine:platform";

/** A route that needs no sign-in. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Super Admin routes (/platform/...): need a platform token, never a shop token. */
export const PlatformOnly = () => SetMetadata(IS_PLATFORM, true);
