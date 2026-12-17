import { Prisma } from "../generated/prisma/client.js";

/** A piece of a parameterised query that other queries put together: values stay parameters, like in $queryRaw. */
export const sql = Prisma.sql;
export type Sql = Prisma.Sql;
