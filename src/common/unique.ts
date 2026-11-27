import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

// A duplicate code is a user mistake, not a server fault: without this it
// surfaces as an HTTP 500 and the form shows nothing useful.
//
// MySQL reports the INDEX name rather than the field on a unique violation, so
// the caller's map is keyed by index name. Anything unmapped falls back to a
// tidied version of that name, which reads acceptably
// ("products_product_code_key" -> "that product code").
export async function unique<T>(
  what: string,
  messages: Record<string, string>,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      const target = e.meta?.target;
      const names = Array.isArray(target) ? target.map(String) : [String(target ?? '')];
      const label =
        messages[names[0]] ??
        `that ${names[0].replace(/_key$/, '').replace(/_/g, ' ')}`;
      throw new BadRequestException(`Another ${what} already uses ${label}.`);
    }
    throw e;
  }
}
