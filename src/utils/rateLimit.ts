import { prisma } from "../database/client";

/**
 * Einfaches Fixed-Window-Rate-Limiting über die Datenbank (funktioniert auch bei mehreren
 * Bot-Instanzen). Verhindert Ticket-Spam, KI-Spam, Trainings-Spam, wiederholte
 * Ticket-Erstellung, zu viele gleichzeitige KI-Anfragen (Punkt 24).
 *
 * @returns true, wenn die Aktion erlaubt ist (und zählt sie), false wenn das Limit erreicht ist.
 */
export async function checkAndConsumeRateLimit(
  key: string,
  maxCount: number,
  windowMs: number
): Promise<boolean> {
  const now = new Date();

  const bucket = await prisma.rateLimitBucket.upsert({
    where: { key },
    update: {},
    create: { key, count: 0, windowFrom: now },
  });

  const windowExpired = now.getTime() - bucket.windowFrom.getTime() > windowMs;

  if (windowExpired) {
    await prisma.rateLimitBucket.update({
      where: { key },
      data: { count: 1, windowFrom: now },
    });
    return true;
  }

  if (bucket.count >= maxCount) {
    return false;
  }

  await prisma.rateLimitBucket.update({
    where: { key },
    data: { count: { increment: 1 } },
  });
  return true;
}
