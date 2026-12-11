import type { PipeTransform } from "@nestjs/common";
import type { z } from "zod";

/**
 * Validates a body, query or param with a schema from @devengine/contracts.
 * Usage: @Body(new ZodPipe(CreateThingInput)) body: CreateThingInput
 * A ZodError becomes `400 validation_failed` with field details (AllExceptionsFilter).
 */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.infer<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.infer<T> {
    return this.schema.parse(value);
  }
}
