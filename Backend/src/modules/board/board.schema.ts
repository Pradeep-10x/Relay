import { z } from "zod";

export const strokeSchema = z.object({
  id: z.uuid(),
  color: z.union([z.literal("ERASER"), z.string().regex(/^#[a-f\d]{6}$/i)]),
  width: z.number().positive().max(32),
  points: z.array(z.object({
    x: z.number().min(0).max(2000),
    y: z.number().min(0).max(1200),
  })).min(1).max(2000),
});

export type Stroke = z.infer<typeof strokeSchema>;
